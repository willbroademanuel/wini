import { app, nativeImage, shell } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import type { ChatMessage, Session, Settings, StudyPalStatus, WiniLimit } from '../shared/types'
import { getKey, messageImagePath, setKey } from './store'

// "Sign in with StudyPal": Wini uses a StudyPal account instead of an API key.
// StudyPal handles Wini like its AI tutor (a message cap per plan, replies paid
// from the student's AI credits) and keeps no Wini chats. Server side: StudyPal
// ADR-0022.
//
// Sign-in is the standard desktop flow (OAuth-style code + PKCE, RFC 8252): a
// one-shot listener on 127.0.0.1, the browser for the actual sign-in, and a
// code that is useless without the verifier only this process holds.

export const STUDYPAL_ID = 'studypal'
export const STUDYPAL_MODEL = 'StudyPal'
const BASE = (process.env.WINI_STUDYPAL_URL || 'https://studypal.watulab.com').replace(/\/$/, '')
const CONNECT_TIMEOUT_MS = 5 * 60 * 1000

type Tokens = { accessToken: string; refreshToken: string; expiresAt: number | null }

export class StudyPalError extends Error {
  constructor(
    public code: string,
    message: string,
    public meta: { resetAt?: string; limit?: number } = {}
  ) {
    super(message)
  }
}

const b64url = (b: Buffer) => b.toString('base64url')

function readTokens(): Tokens | null {
  try {
    const t = JSON.parse(getKey(STUDYPAL_ID) || 'null') as Tokens | null
    return t?.accessToken && t.refreshToken ? t : null
  } catch {
    return null
  }
}
const writeTokens = (t: Tokens | null) => setKey(STUDYPAL_ID, t ? JSON.stringify(t) : '')
export const isConnected = () => !!readTokens()

async function post<T>(path: string, body: unknown, accessToken?: string): Promise<{ status: number; json: Envelope<T> }> {
  return request<T>(path, { method: 'POST', body: JSON.stringify(body) }, accessToken)
}

type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string; resetAt?: string; limit?: number } }

async function request<T>(
  path: string,
  init: { method: string; body?: string; signal?: AbortSignal },
  accessToken?: string
): Promise<{ status: number; json: Envelope<T> }> {
  let res: Response
  try {
    res = await fetch(BASE + path, {
      method: init.method,
      body: init.body,
      signal: init.signal,
      headers: {
        'content-type': 'application/json',
        'x-client': `wini/${app.getVersion()}`,
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {})
      }
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new StudyPalError('OFFLINE', "Couldn't reach StudyPal. Check your internet connection.")
  }
  const json = (await res.json().catch(() => null)) as Envelope<T> | null
  return {
    status: res.status,
    json: json ?? { ok: false, error: { code: 'INTERNAL_ERROR', message: `StudyPal answered ${res.status}.` } }
  }
}

let refreshing: Promise<Tokens | null> | null = null

/** A fresh access token: refreshed shortly before it expires, or once after a 401. */
async function refresh(): Promise<Tokens | null> {
  refreshing ??= (async () => {
    const t = readTokens()
    if (!t) return null
    const { json } = await post<Tokens>('/api/v1/auth/refresh', { refreshToken: t.refreshToken })
    if (!json.ok) {
      if (json.error.code === 'NOT_AUTHENTICATED') writeTokens(null) // the session is gone
      return null
    }
    const next = { accessToken: json.data.accessToken, refreshToken: json.data.refreshToken, expiresAt: json.data.expiresAt }
    writeTokens(next)
    return next
  })().finally(() => (refreshing = null))
  return refreshing
}

/** A signed-in call: refreshes before expiry and retries once on 401. */
async function authed<T>(path: string, init: { method: string; body?: string; signal?: AbortSignal }): Promise<T> {
  let t = readTokens()
  if (!t) throw new StudyPalError('NOT_CONNECTED', 'Sign in to StudyPal in Settings.')
  if (t.expiresAt && t.expiresAt * 1000 - Date.now() < 60_000) t = (await refresh()) ?? t
  let r = await request<T>(path, init, t.accessToken)
  if (r.status === 401) {
    const next = await refresh()
    if (!next) throw new StudyPalError('NOT_CONNECTED', 'Your StudyPal sign-in ended. Sign in again in Settings.')
    r = await request<T>(path, init, next.accessToken)
  }
  if (!r.json.ok) {
    const e = r.json.error
    if (r.status === 401) writeTokens(null)
    throw new StudyPalError(e.code, e.message, { resetAt: e.resetAt, limit: e.limit })
  }
  return r.json.data
}

// ---------------- Connect ----------------

let pending: { cancel: () => void } | null = null

const page = (title: string, body: string) => `<!doctype html><meta charset="utf-8"><title>Wini</title>
<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;color:#2a1d3d;background:#f6f4ff">
<div style="text-align:center;max-width:420px"><h1 style="font-size:22px">${title}</h1><p style="color:#5b5470">${body}</p></div>`

/** Opens StudyPal in the browser and waits for the student to press Allow. */
export async function connect(): Promise<StudyPalStatus> {
  pending?.cancel()
  const verifier = b64url(crypto.randomBytes(32))
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest())
  const state = b64url(crypto.randomBytes(16))

  const code = await new Promise<string>((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (url.pathname !== '/callback') return void res.writeHead(404).end()
      const ok = url.searchParams.get('state') === state && url.searchParams.get('code')
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(
        ok
          ? page('Wini is connected', 'You can close this tab and go back to Wini. / Unaweza kufunga ukurasa huu na kurudi kwenye Wini.')
          : page('Not connected', 'You can close this tab. / Unaweza kufunga ukurasa huu.')
      )
      finish()
      if (ok) resolve(url.searchParams.get('code')!)
      else reject(new StudyPalError(url.searchParams.get('error') === 'access_denied' ? 'CANCELLED' : 'CONNECT_FAILED', 'Sign-in was cancelled.'))
    })
    const timer = setTimeout(() => {
      finish()
      reject(new StudyPalError('CANCELLED', 'Sign-in timed out.'))
    }, CONNECT_TIMEOUT_MS)
    const finish = () => {
      clearTimeout(timer)
      pending = null
      server.close()
    }
    pending = {
      cancel: () => {
        finish()
        reject(new StudyPalError('CANCELLED', 'Sign-in was cancelled.'))
      }
    }
    server.on('error', (e) => {
      finish()
      reject(e)
    })
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as AddressInfo).port
      const url = `${BASE}/connect/wini?challenge=${challenge}&state=${state}&port=${port}`
      void shell.openExternal(url)
    })
  })

  const { json } = await post<Tokens & { userId: string }>('/api/v1/wini/token', { code, verifier })
  if (!json.ok) throw new StudyPalError(json.error.code, json.error.message)
  writeTokens({ accessToken: json.data.accessToken, refreshToken: json.data.refreshToken, expiresAt: json.data.expiresAt })
  return status(true)
}

export function cancelConnect() {
  pending?.cancel()
}

export async function disconnect() {
  const t = readTokens()
  writeTokens(null)
  lastStatus = null
  lastLimit = null
  if (t) await request('/api/v1/auth/sign-out', { method: 'POST', body: '{}' }, t.accessToken).catch(() => {})
}

// ---------------- Status (plan, messages left, credits) ----------------

let lastStatus: { at: number; value: StudyPalStatus } | null = null
let lastLimit: WiniLimit | null = null

export async function status(force = false): Promise<StudyPalStatus> {
  if (!force && lastStatus && Date.now() - lastStatus.at < 60_000) return lastStatus.value
  const value = await authed<StudyPalStatus>('/api/v1/wini/status', { method: 'GET' })
  lastStatus = { at: Date.now(), value }
  rememberLimit(value.limit)
  return value
}

/** The last known limit, updated after every answer; null when unknown or uncapped. */
export const cachedLimit = (): WiniLimit | null => lastLimit

function rememberLimit(limit: StudyPalStatus['limit']) {
  lastLimit = limit.capped ? limit : null
  if (lastStatus) lastStatus = { at: lastStatus.at, value: { ...lastStatus.value, limit } }
}

// ---------------- Explain ----------------

const MAX_HISTORY = 16
const MAX_IMAGES = 3
const KEEP_PNG_BELOW = 1_400_000

function snipPayload(file: string): { mimeType: 'image/png' | 'image/jpeg'; data: string } | null {
  if (!fs.existsSync(file)) return null
  const png = fs.readFileSync(file)
  if (png.length <= KEEP_PNG_BELOW) return { mimeType: 'image/png', data: png.toString('base64') }
  // Large snips go as JPEG: still sharp for text, and inside StudyPal's 2 MB per image.
  return { mimeType: 'image/jpeg', data: nativeImage.createFromBuffer(png).toJPEG(88).toString('base64') }
}

/** One chat turn through StudyPal. Returns the whole answer (no streaming yet). */
export async function explain(session: Session, settings: Settings, signal: AbortSignal): Promise<string> {
  const history = session.messages.filter((m) => !m.error && m.text.trim() !== '')
  let recent = history.slice(-MAX_HISTORY)
  while (recent.length > 1 && recent[0].role === 'assistant') recent = recent.slice(1)

  // The newest snips go as images; older ones are mentioned in words.
  const withImage = recent.filter((m) => m.role === 'user' && messageImagePath(session, m)).slice(-MAX_IMAGES)
  const messages = recent.map((m: ChatMessage) => {
    if (m.role === 'assistant') return { role: 'assistant', text: m.text.slice(0, 20_000) }
    const quote = m.quote ?? (m === session.messages[0] ? session.selectedText : undefined)
    const file = withImage.includes(m) ? messageImagePath(session, m) : null
    const image = file ? snipPayload(file) : null
    const older = !image && messageImagePath(session, m) ? ' (about an earlier snip)' : ''
    return { role: 'user', text: (m.text + older).slice(0, 4000), ...(quote ? { quote: quote.slice(0, 20_000) } : {}), ...(image ? { image } : {}) }
  })

  const data = await authed<{ reply: string; limit: StudyPalStatus['limit'] }>('/api/v1/wini/explain', {
    method: 'POST',
    body: JSON.stringify({ lang: settings.chatLang, level: settings.level, messages }),
    signal
  })
  rememberLimit(data.limit)
  return data.reply
}

export const upgradeUrl = () => lastStatus?.value.upgradeUrl ?? `${BASE}/pricing`
