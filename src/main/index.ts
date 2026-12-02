import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  desktopCapturer,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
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
import type { ChatEvent, ModelRef, Provider, Session, Settings } from '../shared/types'
import {
  clearSessions,
  deleteSession,
  getSettings,
  listSessions,
  loadSession,
  newSessionId,
  saveSession,
  saveSettings,
  sessionImagePath,
  sessionsDir,
  setKey,
  updateProvider
} from './store'
import { listModels, NoVisionError, streamChat } from './providers'
import { ocrImage, pressCopy, startHelper, stopHelper } from './helper'

if (!app.requestSingleInstanceLock()) app.quit()
app.setAppUserModelId('com.wini.app')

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

function openSettings(tab = 'providers') {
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
    icon: resource('icon.png'),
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

function openChat(id: string, anchor?: Rectangle) {
  const existing = chatWins.get(id)
  if (existing && !existing.isDestroyed()) {
    existing.show()
    existing.focus()
    return
  }
  const cursor = screen.getCursorScreenPoint()
  const bounds = placeNear(anchor ?? { x: cursor.x, y: cursor.y, width: 1, height: 1 })
  const win = new BrowserWindow({
    ...bounds,
    minWidth: 340,
    minHeight: 320,
    frame: false,
    show: false,
    skipTaskbar: false,
    alwaysOnTop: true,
    title: 'Wini',
    icon: resource('icon.png'),
    backgroundColor: bg(),
    webPreferences: webPrefs()
  })
  chatWins.set(id, win)
  win.once('ready-to-show', () => {
    win.show()
    win.focus()
  })
  win.on('closed', () => {
    chatWins.delete(id)
    aborts.get(id)?.abort()
  })
  load(win, `/chat?id=${id}`)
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
  snip = null
  overlay?.hide()
  overlay?.webContents.send('overlay:reset')
}

function finishSnip(rect: Rectangle) {
  if (!snip || !overlay) return
  const { image, display } = snip
  snipping = false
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

  const id = newSessionId()
  fs.mkdirSync(sessionsDir(), { recursive: true })
  const file = id + '.png'
  fs.writeFileSync(path.join(sessionsDir(), file), cropped.toPNG())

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
  createSession({ id: newSessionId(), source: 'text', image: null, selectedText: text.slice(0, 20000) })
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
    session.messages.push({ role: 'user', text: 'Explain this.', hasImage: !!init.image, at: now })
  saveSession(session)
  openChat(session.id, anchor)
  if (s.autoExplain) void run(session)
}

function findProvider(ref: ModelRef | null): Provider | undefined {
  return ref ? getSettings().providers.find((p) => p.id === ref.providerId) : undefined
}

async function run(session: Session) {
  const settings = getSettings()
  const ref = session.model ?? settings.defaultModel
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
      const first = session.messages.find((m) => m.hasImage)
      const img = sessionImagePath(session)
      if (!first || !img) throw e
      first.ocrText = await ocrImage(img)
      if (!first.ocrText.trim()) throw new Error('This model cannot read images and no text was found in the snip.')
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
    // Keep a model change the user made while this answer was streaming.
    session.model = loadSession(session.id)?.model ?? session.model
    session.updatedAt = Date.now()
    saveSession(session)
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

function friendlyError(e: unknown, p: Provider) {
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
    tray = new Tray(nativeImage.createFromPath(resource('tray.png')))
    tray.setToolTip('Wini, your screen tutor')
    tray.on('click', () => void startSnip())
  }
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Snip and explain', accelerator: s.hotkeySnip, click: () => void startSnip() },
      { label: 'Explain highlighted text', accelerator: s.hotkeyText, click: () => void explainSelectedText() },
      { type: 'separator' },
      { label: 'History', click: () => openSettings('history') },
      { label: 'Settings', click: () => openSettings('providers') },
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
    const img = sessionImagePath(s)
    const image = img && fs.existsSync(img) ? 'data:image/png;base64,' + fs.readFileSync(img).toString('base64') : null
    return { session: s, image, streaming: aborts.has(id), partial: live.get(id) ?? '' }
  })
  ipcMain.handle('chat:send', (_e, id: string, text: string) => {
    const s = loadSession(id)
    if (!s || aborts.has(id) || !text.trim()) return
    const isFirst = !s.messages.some((m) => m.role === 'user')
    s.messages.push({ role: 'user', text: text.trim(), hasImage: isFirst && !!s.image, at: Date.now() })
    saveSession(s)
    void run(s)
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
  ipcMain.handle('chat:setModel', (_e, id: string, ref: ModelRef) => {
    const s = loadSession(id)
    if (!s) return
    s.model = ref
    s.useOcr = false
    saveSession(s)
  })

  ipcMain.on('win:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close())
  ipcMain.on('win:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize())
  ipcMain.handle('win:pin', (e, on: boolean) => {
    BrowserWindow.fromWebContents(e.sender)?.setAlwaysOnTop(on)
    return on
  })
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
app.on('second-instance', () => openSettings('providers'))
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
  if (!s.defaultModel || errors.length) openSettings(errors.length ? 'general' : 'providers')
  else if (!hidden) notify('Wini is ready', `Press ${s.hotkeySnip} to snip, or highlight text and press ${s.hotkeyText}.`)
})
