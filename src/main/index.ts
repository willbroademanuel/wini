import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  desktopCapturer,
  globalShortcut,
  ipcMain,
  Menu,
  nativeTheme,
  Notification,
  screen,
  shell,
  Tray,
  type NativeImage,
  type Rectangle
} from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { Attachment, ChatEvent, ChatLang, ModelRef, Provider, Session, Settings } from '../shared/types'
import {
  clearSessions,
  deleteSession,
  getChatBounds,
  getSettings,
  listSessions,
  loadSession,
  messageImagePath,
  newSessionId,
  saveChatBounds,
  saveSession,
  saveSettings,
  sessionsDir,
  setKey,
  updateProvider
} from './store'
import { listModels, NoVisionError, streamChat } from './providers'
import { ocrImage, pressCopy, startHelper, stopHelper, watchEsc } from './helper'
import * as studypal from './studypal'

if (!app.requestSingleInstanceLock()) app.quit()
// Must match electron-builder's appId so taskbar buttons use the installed shortcut's icon.
// Dev runs (electron.exe) get their own ID, or Windows caches the atom icon for the real one.
app.setAppUserModelId(app.isPackaged ? 'com.watulab.wini' : 'com.watulab.wini.dev')

const isDev = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL
const resource = (f: string) =>
  app.isPackaged ? path.join(process.resourcesPath, f) : path.join(app.getAppPath(), 'resources', f)

let tray: Tray | null = null
let overlay: BrowserWindow | null = null
let settingsWin: BrowserWindow | null = null
const chatWins = new Map<string, BrowserWindow>()
let quitting = false

// ---------------- Windows ----------------

function load(win: BrowserWindow, route: string) {
  if (isDev) win.loadURL(`${process.env.ELECTRON_RENDERER_URL}#${route}`)
  else win.loadFile(path.join(__dirname, '../renderer/index.html'), { hash: route })
}

const webPrefs = () => ({
  preload: path.join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  sandbox: true,
  spellcheck: true
})

const bg = () => (nativeTheme.shouldUseDarkColors ? '#16171d' : '#ffffff')

function createOverlay() {
  overlay = new BrowserWindow({
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    enableLargerThanScreen: true,
    backgroundColor: '#000000',
    // Keep the hidden overlay fully alive so it paints instantly on the first snip.
    webPreferences: { ...webPrefs(), backgroundThrottling: false }
  })
  overlay.setAlwaysOnTop(true, 'screen-saver')
  overlay.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      overlay?.hide()
    }
  })
  overlay.on('blur', () => cancelSnip())
  if (process.env.WINI_DEBUG)
    overlay.webContents.on('console-message', (e) => console.log('[overlay-console]', (e as unknown as { message: string }).message))
  load(overlay, '/overlay')
}

function openSettings(tab = 'home') {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.webContents.send('settings:tab', tab)
    settingsWin.show()
    settingsWin.focus()
    return
  }
  settingsWin = new BrowserWindow({
    width: 980,
    height: 700,
    minWidth: 760,
    minHeight: 520,
    title: 'Wini',
    icon: resource('icon.ico'),
    backgroundColor: bg(),
    autoHideMenuBar: true,
    show: false,
    webPreferences: webPrefs()
  })
  settingsWin.setMenu(null)
  settingsWin.once('ready-to-show', () => settingsWin?.show())
  settingsWin.on('closed', () => (settingsWin = null))
  load(settingsWin, `/settings?tab=${tab}`)
}

const CHAT_W = 460
const CHAT_H = 620

/** Places the chat window beside the selection without covering it. */
function placeNear(anchor: Rectangle): Rectangle {
  const wa = screen.getDisplayMatching(anchor).workArea
  const h = Math.min(CHAT_H, wa.height - 24)
  const gap = 14
  let x: number
  if (anchor.x + anchor.width + gap + CHAT_W <= wa.x + wa.width) x = anchor.x + anchor.width + gap
  else if (anchor.x - gap - CHAT_W >= wa.x) x = anchor.x - gap - CHAT_W
  else x = wa.x + wa.width - CHAT_W - 12
  let y = Math.max(wa.y + 12, Math.min(anchor.y, wa.y + wa.height - h - 12))
  return { x: Math.round(x), y: Math.round(y), width: CHAT_W, height: h }
}

/** The last chat window's size and place, if it still fits on a connected screen. */
function rememberedBounds(): Rectangle | null {
  const b = getChatBounds()
  if (!b || b.width < 340 || b.height < 320) return null
  const wa = screen.getDisplayMatching(b).workArea
  const visible =
    Math.min(b.x + b.width, wa.x + wa.width) - Math.max(b.x, wa.x) >= 120 &&
    b.y >= wa.y - 8 && b.y <= wa.y + wa.height - 60
  if (!visible) return null
  return { ...b, width: Math.min(b.width, wa.width), height: Math.min(b.height, wa.height) }
}

function openChat(id: string, anchor?: Rectangle) {
  const existing = chatWins.get(id)
  if (existing && !existing.isDestroyed()) {
    existing.show()
    existing.focus()
    return
  }
  const cursor = screen.getCursorScreenPoint()
  const bounds = rememberedBounds() ?? placeNear(anchor ?? { x: cursor.x, y: cursor.y, width: 1, height: 1 })
  const win = new BrowserWindow({
    ...bounds,
    minWidth: 340,
    minHeight: 320,
    frame: false,
    show: false,
    skipTaskbar: false,
    alwaysOnTop: true,
    title: 'Wini',
    icon: resource('icon.ico'),
    backgroundColor: bg(),
    webPreferences: webPrefs()
  })
  chatWins.set(id, win)
  lastChat = id
  if (chatWins.size === 1) watchEsc(true, onGlobalEsc)
  win.once('ready-to-show', () => {
    win.show()
    win.focus()
  })
  win.on('focus', () => (lastChat = id))
  // Remember where the user put the window and how big they made it.
  const remember = () => {
    if (!win.isDestroyed() && !win.isMinimized() && !win.isMaximized()) saveChatBounds(win.getBounds())
  }
  win.on('moved', remember)
  win.on('resized', remember)
  win.on('closed', () => {
    chatWins.delete(id)
    aborts.get(id)?.abort()
    if (lastChat === id) lastChat = [...chatWins.keys()].pop() ?? null
    if (chatWins.size === 0) watchEsc(false)
  })
  load(win, `/chat?id=${id}`)
}

/** The chat window used last, if one is still open. New snips go into it. */
let lastChat: string | null = null
function activeChat(): string | null {
  const w = lastChat ? chatWins.get(lastChat) : undefined
  return w && !w.isDestroyed() ? lastChat : null
}

// Esc in any app closes the chat window, like Esc inside it does.
let snipEndedAt = 0
function onGlobalEsc() {
  // That Esc was for the snip overlay, or for a Wini window that handles Esc itself.
  if (snipping || Date.now() - snipEndedAt < 500) return
  const focused = BrowserWindow.getFocusedWindow()
  if (focused && (focused === settingsWin || [...chatWins.values()].includes(focused))) return
  const id = activeChat()
  if (id) chatWins.get(id)?.close()
}

function broadcast(channel: string, ...args: unknown[]) {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, ...args)
}

// ---------------- Snipping ----------------

let snip: { image: NativeImage; display: Electron.Display } | null = null
let snipping = false

async function startSnip() {
  if (snipping || !overlay) return
  snipping = true
  try {
    const cursor = screen.getCursorScreenPoint()
    const display = screen.getDisplayNearestPoint(cursor)
    const sf = display.scaleFactor
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: Math.round(display.size.width * sf), height: Math.round(display.size.height * sf) }
    })
    const src = sources.find((s) => s.display_id === String(display.id)) ?? sources[0]
    if (!src) throw new Error('Could not capture the screen.')
    snip = { image: src.thumbnail, display }
    overlay.setBounds(display.bounds)
    overlay.setBounds(display.bounds) // twice: works around mixed-DPI resizing
    if (process.env.WINI_DEBUG) console.log('[snip] display', JSON.stringify(display.bounds), 'sf', sf, 'overlay', JSON.stringify(overlay.getBounds()), 'shot', JSON.stringify(src.thumbnail.getSize()))
    const jpg = src.thumbnail.toJPEG(88).toString('base64')
    overlay.webContents.send('overlay:show', `data:image/jpeg;base64,${jpg}`)
    // The overlay shows itself (overlay:ready) once the screenshot has painted.
  } catch (e) {
    snipping = false
    notify('Screen capture failed', (e as Error).message)
  }
}

function cancelSnip() {
  if (!snipping) return
  snipping = false
  snipEndedAt = Date.now()
  snip = null
  overlay?.hide()
  overlay?.webContents.send('overlay:reset')
}

function finishSnip(rect: Rectangle) {
  if (!snip || !overlay) return
  const { image, display } = snip
  snipping = false
  snipEndedAt = Date.now()
  snip = null
  overlay.hide()
  overlay.webContents.send('overlay:reset')

  const scale = image.getSize().width / display.bounds.width
  const crop = {
    x: Math.max(0, Math.round(rect.x * scale)),
    y: Math.max(0, Math.round(rect.y * scale)),
    width: Math.max(1, Math.round(rect.width * scale)),
    height: Math.max(1, Math.round(rect.height * scale))
  }
  let cropped = image.crop(crop)
  // Keep images a sensible size: fast to upload, still sharp for text.
  const { width, height } = cropped.getSize()
  const max = 1800
  if (Math.max(width, height) > max)
    cropped = cropped.resize(width >= height ? { width: max, quality: 'best' } : { height: max, quality: 'best' })

  // A chat is open: the snip goes into it. Otherwise it starts a new chat.
  const into = activeChat()
  const id = newSessionId()
  fs.mkdirSync(sessionsDir(), { recursive: true })
  const file = into ? `${into}-${Date.now().toString(36)}.png` : id + '.png'
  fs.writeFileSync(path.join(sessionsDir(), file), cropped.toPNG())

  if (into) return void addToChat(into, { image: file })
  const anchor = {
    x: display.bounds.x + rect.x,
    y: display.bounds.y + rect.y,
    width: rect.width,
    height: rect.height
  }
  createSession({ id, source: 'snip', image: file }, anchor)
}

// ---------------- Highlighted text ----------------

async function explainSelectedText() {
  // Copy the highlight with Ctrl+C, read it, then put the user's clipboard back.
  // Clipboard items are read lazily, so copy their data out before Ctrl+C replaces it.
  const savedText = await clipboard.readText().catch(() => '')
  const saved: ClipboardItem[] = []
  for (const item of await clipboard.read().catch(() => [])) {
    const data: Record<string, Blob | Electron.ClipboardBookmark> = {}
    for (const type of item.types) {
      try {
        data[type] = await item.getType(type)
      } catch {
        /* format not readable */
      }
    }
    if (Object.keys(data).length) saved.push(new ClipboardItem(data))
  }
  clipboard.clear()
  let text = ''
  try {
    await pressCopy()
    for (let i = 0; i < 30 && !text; i++) {
      await new Promise((r) => setTimeout(r, 20))
      text = await clipboard.readText().catch(() => '')
    }
  } catch (e) {
    console.error(e)
  } finally {
    const restored = saved.length && (await clipboard.write(saved).then(() => true, () => false))
    if (!restored) {
      if (savedText) await clipboard.writeText(savedText).catch(() => {})
      else clipboard.clear()
    }
  }
  text = text.trim()
  if (!text) {
    // Nothing selectable (e.g. scanned PDF) - fall back to snipping.
    return startSnip()
  }
  const quote = text.slice(0, 20000)
  const into = activeChat()
  if (into) return addToChat(into, { quote })
  createSession({ id: newSessionId(), source: 'text', image: null, selectedText: quote })
}

// ---------------- Sessions & streaming ----------------

const aborts = new Map<string, AbortController>()
const live = new Map<string, string>()

function emit(ev: ChatEvent) {
  const w = chatWins.get(ev.sessionId)
  if (w && !w.isDestroyed()) w.webContents.send('chat:event', ev)
}

function createSession(
  init: Pick<Session, 'id' | 'source' | 'image' | 'selectedText'>,
  anchor?: Rectangle
) {
  const s = getSettings()
  const now = Date.now()
  const session: Session = {
    ...init,
    title: init.selectedText ? init.selectedText.replace(/\s+/g, ' ').slice(0, 60) : 'Screen snip',
    createdAt: now,
    updatedAt: now,
    model: s.defaultModel,
    messages: []
  }
  if (s.autoExplain)
    session.messages.push({ role: 'user', text: explainPrompt(s), auto: true, hasImage: !!init.image, at: now })
  saveSession(session)
  openChat(session.id, anchor)
  if (s.autoExplain) void run(session)
}

const explainPrompt = (s: Settings) => (s.chatLang === 'sw' ? 'Nieleze hiki.' : 'Explain this.')

/** Sends a new snip or highlight into an open chat instead of opening another window. */
async function addToChat(id: string, att: Attachment) {
  // Finish (stop) an answer that is still streaming first, so it is saved before we add to the chat.
  if (runs.has(id)) {
    aborts.get(id)?.abort()
    await runs.get(id)
  }
  const s = loadSession(id)
  if (!s) return
  const settings = getSettings()
  if (settings.autoExplain) {
    s.messages.push({ role: 'user', text: explainPrompt(settings), auto: true, ...att, at: Date.now() })
    delete s.pending
  } else {
    s.pending = att // shown above the input; sent with the next question
  }
  s.updatedAt = Date.now()
  saveSession(s)
  emit({ sessionId: id, type: 'reload' })
  const win = chatWins.get(id)
  if (win && !win.isDestroyed()) {
    win.show()
    win.focus()
  }
  if (settings.autoExplain) void run(s)
}

function findProvider(ref: ModelRef | null): Provider | undefined {
  return ref ? getSettings().providers.find((p) => p.id === ref.providerId) : undefined
}

const runs = new Map<string, Promise<void>>()

function run(session: Session): Promise<void> {
  const p = answer(session).finally(() => {
    if (runs.get(session.id) === p) runs.delete(session.id)
  })
  runs.set(session.id, p)
  return p
}

async function answer(session: Session) {
  const settings = getSettings()
  // There's no per-chat model picker: chats always use the default model from Settings.
  const ref = settings.defaultModel ?? session.model
  session.model = ref
  const provider = findProvider(ref)
  if (!ref || !provider) {
    session.messages.push({
      role: 'assistant',
      text: 'No model selected yet. Open **Settings → Providers**, add an API key, then pick a default model.',
      error: true,
      at: Date.now()
    })
    saveSession(session)
    emit({ sessionId: session.id, type: 'done' })
    return
  }

  aborts.get(session.id)?.abort()
  const ac = new AbortController()
  aborts.set(session.id, ac)
  let acc = ''
  let lastSent = 0
  let timer: NodeJS.Timeout | null = null
  const flush = () => {
    timer = null
    lastSent = Date.now()
    emit({ sessionId: session.id, type: 'delta', text: acc })
  }
  live.set(session.id, '')
  emit({ sessionId: session.id, type: 'status', text: 'thinking' })

  const attempt = (useOcr: boolean) =>
    streamChat({
      settings,
      provider,
      model: ref.model,
      session,
      useOcr,
      signal: ac.signal,
      onDelta: (t) => {
        acc += t
        live.set(session.id, acc)
        if (!timer) timer = setTimeout(flush, Math.max(0, 40 - (Date.now() - lastSent)))
      }
    })

  try {
    try {
      await attempt(!!session.useOcr)
    } catch (e) {
      if (!(e instanceof NoVisionError)) throw e
      // Model can't read images: read the text with Windows OCR and retry.
      emit({ sessionId: session.id, type: 'status', text: 'ocr' })
      let found = false
      for (const m of session.messages) {
        const img = m.role === 'user' ? messageImagePath(session, m) : null
        if (!img || !fs.existsSync(img)) continue
        if (m.ocrText == null) m.ocrText = await ocrImage(img)
        if (m.ocrText.trim()) found = true
      }
      if (!found) throw new Error('This model cannot read images and no text was found in the snip.')
      session.useOcr = true
      await attempt(true)
    }
    if (timer) clearTimeout(timer)
    session.messages.push({ role: 'assistant', text: acc, model: ref.model, at: Date.now() })
    if (session.title === 'Screen snip' && acc) session.title = makeTitle(acc)
  } catch (e) {
    if (timer) clearTimeout(timer)
    if (ac.signal.aborted) {
      if (acc) session.messages.push({ role: 'assistant', text: acc + ' …', model: ref.model, at: Date.now() })
    } else {
      session.messages.push({ role: 'assistant', text: friendlyError(e, provider), error: true, at: Date.now() })
    }
  } finally {
    if (aborts.get(session.id) === ac) aborts.delete(session.id)
    live.delete(session.id)
    session.updatedAt = Date.now()
    saveSession(session)
    if (provider.kind === 'studypal') emit({ sessionId: session.id, type: 'limit', limit: studypal.cachedLimit() })
    emit({ sessionId: session.id, type: 'done' })
  }
}

function makeTitle(answer: string) {
  const line = answer
    .replace(/[#*_`>$\\[\]]/g, '')
    .split(/\n|(?<=[.!?])\s/)
    .map((l) => l.trim())
    .find((l) => l.length > 3)
  return (line ?? 'Screen snip').slice(0, 70)
}

/** StudyPal refusals, in the chat window's language, with the way forward. */
function studyPalError(e: studypal.StudyPalError, sw: boolean) {
  const time = e.meta.resetAt
    ? new Date(e.meta.resetAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : ''
  const upgrade = studypal.upgradeUrl()
  switch (e.code) {
    case 'RATE_LIMITED':
      return sw
        ? `**Umetumia jumbe zako zote za Wini kwa sasa.** Zitarudi saa ${time}.\n\nUnataka zaidi? [Panda daraja kwenye StudyPal](${upgrade})`
        : `**You've used your Wini messages for now.** They come back at ${time}.\n\nNeed more? [Upgrade on StudyPal](${upgrade})`
    case 'INSUFFICIENT_CREDITS':
      return sw
        ? `**AI credits zako za StudyPal zimekwisha.** Zinaongezeka tena kesho, au [ongeza kwenye StudyPal](${upgrade}).`
        : `**Your StudyPal AI credits are used up.** They refill tomorrow, or [top up on StudyPal](${upgrade}).`
    case 'NOT_CONNECTED':
      return sw
        ? '**Ingia kwenye StudyPal tena.** Fungua **Settings → Providers → StudyPal**.'
        : '**Sign in to StudyPal again.** Open **Settings → Providers → StudyPal**.'
    case 'OFFLINE':
      return sw ? '**Imeshindwa kufika StudyPal.** Angalia intaneti yako.' : "**Couldn't reach StudyPal.** Check your internet connection."
    case 'FEATURE_BUSY':
      return sw
        ? '**Wini ana shughuli nyingi sasa hivi.** Hukutozwa. Jaribu tena baada ya dakika moja.'
        : '**Wini is very busy right now.** You were not charged. Please try again in a minute.'
    case 'FEATURE_PAUSED':
    case 'FEATURE_UNAVAILABLE':
      return sw ? '**Wini hapatikani kwa muda kupitia StudyPal.** Hukutozwa. Jaribu tena baadaye.' : `**${e.message}**`
    case 'ACCOUNT_SUSPENDED':
      return sw ? '**Akaunti yako ya StudyPal imesimamishwa.**' : '**Your StudyPal account is suspended.**'
    default:
      return sw ? '**Kuna tatizo limetokea.** Jaribu tena.' : `**Something went wrong.**\n\n\`${e.message}\``
  }
}

function friendlyError(e: unknown, p: Provider) {
  if (e instanceof studypal.StudyPalError) return studyPalError(e, getSettings().chatLang === 'sw')
  const err = e as { status?: number; message?: string; cause?: { code?: string } }
  const msg = err.message ?? String(e)
  if (err.status === 401 || err.status === 403) return `**${p.name} rejected the API key.** Check it in Settings → Providers.\n\n\`${msg}\``
  if (err.status === 429) return `**${p.name} rate limit or quota reached.** Wait a moment or check your billing.\n\n\`${msg}\``
  if (err.status === 404) return `**Model not found on ${p.name}.** Pick another model.\n\n\`${msg}\``
  if (/ECONNREFUSED|fetch failed|ENOTFOUND|Connection error/i.test(msg + (err.cause?.code ?? '')))
    return p.keyRequired
      ? `**Couldn't reach ${p.name}.** Check your internet connection.`
      : `**Couldn't reach ${p.name}.** Make sure it is running at \`${p.baseUrl}\`.`
  return `**Something went wrong.**\n\n\`${msg}\``
}

// ---------------- Hotkeys, tray, notifications ----------------

function notify(title: string, body: string) {
  if (Notification.isSupported()) new Notification({ title, body, icon: resource('icon.png') }).show()
}

function registerHotkeys(s: Settings): string[] {
  globalShortcut.unregisterAll()
  const errors: string[] = []
  const reg = (accel: string, fn: () => void, label: string) => {
    if (!accel) return
    try {
      if (!globalShortcut.register(accel, fn)) errors.push(`${label} hotkey ${accel} is already used by another app.`)
    } catch {
      errors.push(`${label} hotkey "${accel}" is not valid.`)
    }
  }
  reg(s.hotkeySnip, () => void startSnip(), 'Snip')
  reg(s.hotkeyText, () => void explainSelectedText(), 'Text')
  return errors
}

function applySettings(s: Settings) {
  nativeTheme.themeSource = s.theme
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: s.launchAtStartup, args: ['--hidden'] })
  buildTray(s)
  return registerHotkeys(s)
}

function buildTray(s: Settings) {
  if (!tray) {
    tray = new Tray(resource('icon.ico')) // .ico: Windows picks the exact tray size for the display scale
    tray.setToolTip('Wini, your screen tutor')
    tray.on('click', () => void startSnip())
  }
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Snip and explain', accelerator: s.hotkeySnip, click: () => void startSnip() },
      { label: 'Explain highlighted text', accelerator: s.hotkeyText, click: () => void explainSelectedText() },
      { type: 'separator' },
      { label: 'History', click: () => openSettings('history') },
      { label: 'Settings', click: () => openSettings('home') },
      { type: 'separator' },
      { label: 'Quit Wini', click: () => app.quit() }
    ])
  )
}

// ---------------- IPC ----------------

function pickDefaultModel(p: Provider): string | undefined {
  const prefer: Record<string, RegExp[]> = {
    anthropic: [/^claude-opus-5-5$/, /^claude-sonnet/, /^claude/],
    openai: [/^gpt-5(\.\d)?$/, /^gpt-5/, /^gpt-4o$/, /^gpt/],
    gemini: [/^gemini-.*flash$/, /^gemini/],
    openrouter: [/^openrouter\/auto$/]
  }
  for (const re of prefer[p.id] ?? []) {
    const m = p.models.find((x) => re.test(x))
    if (m) return m
  }
  return p.models[0]
}

async function refreshModels(id: string): Promise<Settings> {
  const p = getSettings().providers.find((x) => x.id === id)
  if (!p) throw new Error('Unknown provider')
  const models = await listModels(p)
  let s = updateProvider(id, { models, modelsFetchedAt: Date.now() })
  const fresh = s.providers.find((x) => x.id === id)!
  if (!s.defaultModel || !findProvider(s.defaultModel)) {
    const m = pickDefaultModel(fresh)
    if (m) {
      s.defaultModel = { providerId: id, model: m }
      if (!fresh.favorites.includes(m)) fresh.favorites = [m, ...fresh.favorites]
      s = saveSettings(s)
    }
  }
  return s
}

function registerIpc() {
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:save', (_e, next: Settings) => {
    const s = saveSettings(next)
    const errors = applySettings(s)
    broadcast('settings:changed', s)
    return { settings: s, errors }
  })
  ipcMain.handle('provider:setKey', async (_e, id: string, key: string) => {
    setKey(id, key.trim())
    if (!key.trim()) {
      const s = updateProvider(id, { models: [] })
      broadcast('settings:changed', s)
      return { settings: s }
    }
    try {
      const s = await refreshModels(id)
      broadcast('settings:changed', s)
      return { settings: s }
    } catch (e) {
      broadcast('settings:changed', getSettings())
      return { settings: getSettings(), error: (e as Error).message }
    }
  })
  // Local servers (Ollama, LM Studio): looked for quietly, so a running one
  // shows up without pressing anything. Returns, per provider, null when it
  // answered or what to do to start it.
  ipcMain.handle('provider:detectLocal', async () => {
    const local = getSettings().providers.filter((p) => p.preset && !p.keyRequired)
    const results = await Promise.all(
      local.map(async (p): Promise<[string, string | null]> => {
        try {
          broadcast('settings:changed', await refreshModels(p.id))
          return [p.id, null]
        } catch (e) {
          return [p.id, (e as Error).message]
        }
      })
    )
    return Object.fromEntries(results)
  })
  ipcMain.handle('provider:fetchModels', async (_e, id: string) => {
    try {
      const s = await refreshModels(id)
      broadcast('settings:changed', s)
      return { settings: s }
    } catch (e) {
      return { settings: getSettings(), error: (e as Error).message }
    }
  })

  ipcMain.handle('sessions:list', () => listSessions())
  ipcMain.handle('sessions:open', (_e, id: string) => openChat(id))
  ipcMain.handle('sessions:delete', (_e, id: string) => {
    chatWins.get(id)?.close()
    deleteSession(id)
  })
  ipcMain.handle('sessions:clear', () => {
    for (const w of chatWins.values()) w.close()
    clearSessions()
  })

  ipcMain.handle('chat:get', (_e, id: string) => {
    const s = loadSession(id)
    if (!s) return null
    const dataUrl = (file: string | null) =>
      file && fs.existsSync(file) ? 'data:image/png;base64,' + fs.readFileSync(file).toString('base64') : null
    const image = dataUrl(s.image ? path.join(sessionsDir(), s.image) : null)
    // Later snips, keyed by file name.
    const images: Record<string, string> = {}
    for (const f of [s.pending?.image, ...s.messages.map((m) => m.image)]) {
      const url = f ? dataUrl(path.join(sessionsDir(), f)) : null
      if (f && url) images[f] = url
    }
    return { session: s, image, images, streaming: aborts.has(id), partial: live.get(id) ?? '' }
  })
  ipcMain.handle('chat:send', (_e, id: string, text: string) => {
    const s = loadSession(id)
    if (!s || aborts.has(id) || !text.trim()) return
    const isFirst = !s.messages.some((m) => m.role === 'user')
    s.messages.push({ role: 'user', text: text.trim(), hasImage: isFirst && !!s.image, ...s.pending, at: Date.now() })
    delete s.pending
    saveSession(s)
    void run(s)
  })
  ipcMain.handle('chat:setLang', (_e, lang: ChatLang) => {
    // Same setting as "Answer language" in Settings.
    const s = saveSettings({ ...getSettings(), language: lang === 'sw' ? 'Swahili' : 'English' })
    broadcast('settings:changed', s)
    return s.chatLang
  })
  ipcMain.handle('chat:retry', (_e, id: string) => {
    const s = loadSession(id)
    if (!s || aborts.has(id)) return
    while (s.messages.length && s.messages[s.messages.length - 1].role === 'assistant') s.messages.pop()
    if (!s.messages.length) return
    saveSession(s)
    void run(s)
  })
  ipcMain.handle('chat:stop', (_e, id: string) => aborts.get(id)?.abort())

  // ---- StudyPal sign-in ----
  const studyPalResult = async <T,>(fn: () => Promise<T>) => {
    try {
      return { status: await fn() }
    } catch (e) {
      const code = e instanceof studypal.StudyPalError ? e.code : 'ERROR'
      return { error: code, message: (e as Error).message }
    }
  }
  ipcMain.handle('studypal:connect', () =>
    studyPalResult(async () => {
      const status = await studypal.connect()
      let s = updateProvider(studypal.STUDYPAL_ID, {
        models: [studypal.STUDYPAL_MODEL],
        favorites: [studypal.STUDYPAL_MODEL],
        enabled: true
      })
      // Signing in is a clear choice: StudyPal answers from now on.
      s = saveSettings({ ...s, defaultModel: { providerId: studypal.STUDYPAL_ID, model: studypal.STUDYPAL_MODEL } })
      broadcast('settings:changed', s)
      return status
    })
  )
  ipcMain.handle('studypal:cancel', () => studypal.cancelConnect())
  ipcMain.handle('studypal:disconnect', async () => {
    await studypal.disconnect()
    let s = updateProvider(studypal.STUDYPAL_ID, { models: [], favorites: [] })
    if (s.defaultModel?.providerId === studypal.STUDYPAL_ID) s = saveSettings({ ...s, defaultModel: null })
    broadcast('settings:changed', s)
  })
  ipcMain.handle('studypal:status', (_e, force?: boolean) => studyPalResult(() => studypal.status(!!force)))
  // The chat window's "messages left" line, only when StudyPal answers.
  ipcMain.handle('studypal:limit', async () => {
    if (getSettings().defaultModel?.providerId !== studypal.STUDYPAL_ID || !studypal.isConnected()) return null
    const r = await studyPalResult(() => studypal.status())
    return r.status ? studypal.cachedLimit() : null
  })

  ipcMain.on('win:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close())
  ipcMain.on('win:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize())
  ipcMain.on('app:openSettings', (_e, tab?: string) => openSettings(tab))
  ipcMain.on('app:snip', () => void startSnip())
  ipcMain.on('app:openExternal', (_e, url: string) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
  })

  ipcMain.on('overlay:ready', () => {
    if (!snipping || !overlay) return
    overlay.show()
    overlay.focus()
  })
  ipcMain.on('overlay:select', (_e, rect: Rectangle) => {
    if (process.env.WINI_DEBUG) console.log('[snip] select', JSON.stringify(rect), 'overlay', JSON.stringify(overlay?.getBounds()))
    finishSnip(rect)
  })
  ipcMain.on('overlay:cancel', () => cancelSnip())
}

// ---------------- Lifecycle ----------------

app.on('web-contents-created', (_e, wc) => {
  // Links never open inside Wini; they go to the default browser.
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  wc.on('will-navigate', (e, url) => {
    if (!(isDev && url.startsWith(process.env.ELECTRON_RENDERER_URL!))) e.preventDefault()
  })
})
app.on('second-instance', () => openSettings('home'))
app.on('window-all-closed', () => {
  /* keep running in the tray */
})
app.on('before-quit', () => {
  quitting = true
  globalShortcut.unregisterAll()
  stopHelper()
})

app.whenReady().then(() => {
  registerIpc()
  createOverlay()
  const s = getSettings()
  const errors = applySettings(s)
  void startHelper().catch(() => {})
  const hidden = process.argv.includes('--hidden')
  if (!s.defaultModel || errors.length) openSettings(errors.length ? 'general' : 'home')
  else if (!hidden) notify('Wini is ready', `Press ${s.hotkeySnip} to snip, or highlight text and press ${s.hotkeyText}.`)
})
