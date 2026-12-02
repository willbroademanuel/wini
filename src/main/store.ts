import { app, safeStorage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { Provider, Session, SessionSummary, Settings } from '../shared/types'
import { PRESET_PROVIDERS } from './presets'

const dir = () => app.getPath('userData')
const settingsFile = () => path.join(dir(), 'settings.json')
const keysFile = () => path.join(dir(), 'keys.json')
export const sessionsDir = () => path.join(dir(), 'sessions')

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')) as T
  } catch {
    return fallback
  }
}

function writeJson(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2))
  fs.renameSync(tmp, file)
}

const DEFAULTS: Omit<Settings, 'providers'> = {
  hotkeySnip: 'Alt+Shift+S',
  hotkeyText: 'Alt+Shift+A',
  launchAtStartup: false,
  autoExplain: true,
  theme: 'system',
  level: 'auto',
  language: 'English',
  extraInstructions: '',
  defaultModel: null
}

let cache: Settings | null = null

export function getSettings(): Settings {
  if (cache) return cache
  const saved = readJson<Partial<Settings>>(settingsFile(), {})
  const keys = readKeys()
  const savedProviders = saved.providers ?? []
  // Merge presets with saved state so new presets appear after updates.
  const providers: Provider[] = PRESET_PROVIDERS.map((p) => {
    const s = savedProviders.find((x) => x.id === p.id)
    return {
      ...p,
      ...(s ?? {}),
      name: p.name,
      kind: p.kind,
      preset: true,
      keyUrl: p.keyUrl,
      keyRequired: p.keyRequired,
      // Cloud endpoints always come from the preset; local ones can be changed.
      baseUrl: p.keyRequired ? p.baseUrl : (s?.baseUrl ?? p.baseUrl)
    }
  })
  for (const s of savedProviders)
    if (!s.preset && !PRESET_PROVIDERS.some((p) => p.id === s.id))
      providers.push({ ...s, name: s.name || 'Custom provider', kind: s.kind || 'openai', favorites: s.favorites ?? [], models: s.models ?? [] })
  for (const p of providers) p.hasKey = !!keys[p.id]
  cache = { ...DEFAULTS, ...saved, providers }
  return cache
}

export function saveSettings(next: Settings): Settings {
  const keys = readKeys()
  for (const p of next.providers) p.hasKey = !!keys[p.id]
  cache = next
  writeJson(settingsFile(), next)
  return next
}

export function updateProvider(id: string, patch: Partial<Provider>): Settings {
  const s = getSettings()
  s.providers = s.providers.map((p) => (p.id === id ? { ...p, ...patch } : p))
  return saveSettings(s)
}

// ---- API keys: encrypted with Windows DPAPI via Electron safeStorage ----

function readKeys(): Record<string, string> {
  return readJson<Record<string, string>>(keysFile(), {})
}

export function setKey(providerId: string, key: string) {
  const keys = readKeys()
  if (!key) delete keys[providerId]
  else if (safeStorage.isEncryptionAvailable())
    keys[providerId] = 'enc:' + safeStorage.encryptString(key).toString('base64')
  else keys[providerId] = 'raw:' + Buffer.from(key).toString('base64')
  writeJson(keysFile(), keys)
  const s = getSettings()
  for (const p of s.providers) p.hasKey = !!keys[p.id]
}

export function getKey(providerId: string): string {
  const v = readKeys()[providerId]
  if (!v) return ''
  try {
    if (v.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(v.slice(4), 'base64'))
    if (v.startsWith('raw:')) return Buffer.from(v.slice(4), 'base64').toString()
  } catch {
    /* key unreadable (e.g. copied from another PC) */
  }
  return ''
}

// ---- Sessions (one per chat window) ----

export function newSessionId() {
  return Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex')
}

export function saveSession(s: Session) {
  writeJson(path.join(sessionsDir(), s.id + '.json'), s)
}

export function loadSession(id: string): Session | null {
  if (!/^[\w-]+$/.test(id)) return null
  return readJson<Session | null>(path.join(sessionsDir(), id + '.json'), null)
}

export function sessionImagePath(s: Session) {
  return s.image ? path.join(sessionsDir(), s.image) : null
}

export function listSessions(): SessionSummary[] {
  let files: string[] = []
  try {
    files = fs.readdirSync(sessionsDir()).filter((f) => f.endsWith('.json'))
  } catch {
    return []
  }
  const out: SessionSummary[] = []
  for (const f of files) {
    const s = readJson<Session | null>(path.join(sessionsDir(), f), null)
    if (!s) continue
    out.push({
      id: s.id,
      title: s.title,
      updatedAt: s.updatedAt,
      source: s.source,
      messageCount: s.messages.length
    })
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt)
}

export function deleteSession(id: string) {
  const s = loadSession(id)
  if (!s) return
  fs.rmSync(path.join(sessionsDir(), id + '.json'), { force: true })
  const img = sessionImagePath(s)
  if (img) fs.rmSync(img, { force: true })
}

export function clearSessions() {
  fs.rmSync(sessionsDir(), { recursive: true, force: true })
}
