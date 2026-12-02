import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import type { Provider, SessionSummary, Settings as S } from '../../shared/types'
import {
  IconCheck,
  IconExternal,
  IconEye,
  IconHistory,
  IconHome,
  IconPlug,
  IconPlus,
  IconRetry,
  IconSliders,
  IconSnip,
  IconStar,
  IconText,
  IconTrash
} from './icons'
import mascot from './assets/mascot.svg'
import { StudyPalDetail } from './StudyPalDetail'
import { Home } from './Home'

type Tab = 'home' | 'providers' | 'general' | 'history'

export function Settings({ initialTab }: { initialTab: string }) {
  const [tab, setTab] = useState<Tab>((initialTab as Tab) || 'home')
  const [settings, setSettings] = useState<S | null>(null)
  const [errors, setErrors] = useState<string[]>([])

  useEffect(() => {
    void window.wini.settings.get().then(setSettings)
    const a = window.wini.settings.onChanged(setSettings)
    const b = window.wini.settings.onTab((t) => setTab(t as Tab))
    return () => {
      a()
      b()
    }
  }, [])

  const save = async (next: S) => {
    setSettings(next)
    const r = await window.wini.settings.save(next)
    setErrors(r.errors)
  }

  if (!settings) return null
  const connected = settings.providers.filter((p) => p.hasKey || (!p.keyRequired && p.models.length)).length

  return (
    <div className="settings">
      <aside className="side">
        <div className="brand">
          <img className="logo" src={mascot} alt="Wini" draggable={false} />
          <div>
            <b>Wini</b>
            <span>Your screen tutor</span>
          </div>
        </div>
        <button className={'nav' + (tab === 'home' ? ' on' : '')} onClick={() => setTab('home')}><IconHome /> Home</button>
        <button className={'nav' + (tab === 'providers' ? ' on' : '')} onClick={() => setTab('providers')}><IconPlug /> Providers</button>
        <button className={'nav' + (tab === 'general' ? ' on' : '')} onClick={() => setTab('general')}><IconSliders /> General</button>
        <button className={'nav' + (tab === 'history' ? ' on' : '')} onClick={() => setTab('history')}><IconHistory /> History</button>
        <div className="foot">
          <div>Snip <span className="kbd">{settings.hotkeySnip}</span></div>
          <div>Text <span className="kbd">{settings.hotkeyText}</span></div>
          <div style={{ marginTop: 6 }}>{connected} provider{connected === 1 ? '' : 's'} connected</div>
          <a className="maker" href="https://watulab.com/wini/" target="_blank" rel="noreferrer">A WatuLab Digital product</a>
        </div>
      </aside>
      {tab === 'home' && <Home settings={settings} save={save} openProviders={() => setTab('providers')} />}
      {tab === 'providers' && <Providers settings={settings} save={save} />}
      {tab === 'general' && <General settings={settings} save={save} errors={errors} />}
      {tab === 'history' && <History />}
    </div>
  )
}

// ---------------- Providers ----------------

function Providers({ settings, save }: { settings: S; save: (s: S) => Promise<void> }) {
  const [selected, setSelected] = useState(settings.defaultModel?.providerId ?? settings.providers[0].id)
  const provider = settings.providers.find((p) => p.id === selected) ?? settings.providers[0]

  const favorites = settings.providers.flatMap((p) =>
    p.enabled ? p.favorites.map((m) => ({ p, m, key: `${p.id}::${m}` })) : []
  )
  const defKey = settings.defaultModel ? `${settings.defaultModel.providerId}::${settings.defaultModel.model}` : ''
  const defProvider = settings.providers.find((p) => p.id === settings.defaultModel?.providerId)

  const addCustom = () => {
    const id = 'custom-' + Date.now().toString(36)
    const p: Provider = {
      id, name: 'Custom provider', kind: 'openai', baseUrl: 'https://', keyRequired: true,
      enabled: true, hasKey: false, models: [], favorites: [], preset: false
    }
    void save({ ...settings, providers: [...settings.providers, p] })
    setSelected(id)
  }

  return (
    <main className="page">
      <h1>Providers</h1>
      <p className="lead">Sign in with StudyPal for the easiest start, or add your own API key and Wini fetches that provider’s models for you.</p>

      <div className="card default-card">
        <div className="label">
          <b>Default model</b>
          <div className="muted" style={{ fontSize: 12.5 }}>
            {settings.defaultModel ? `Used for every new snip. ${defProvider?.name ?? ''}` : 'Add a key below to pick one.'}
          </div>
        </div>
        <select
          className="select"
          style={{ width: 300 }}
          value={defKey}
          disabled={!favorites.length && !defKey}
          onChange={(e) => {
            const [providerId, ...rest] = e.target.value.split('::')
            void save({ ...settings, defaultModel: { providerId, model: rest.join('::') } })
          }}
        >
          {!defKey && <option value="">No model yet</option>}
          {defKey && !favorites.some((f) => f.key === defKey) && (
            <option value={defKey}>{settings.defaultModel!.model}</option>
          )}
          {settings.providers.map((p) =>
            p.enabled && p.favorites.length ? (
              <optgroup key={p.id} label={p.name}>
                {p.favorites.map((m) => <option key={m} value={`${p.id}::${m}`}>{m}</option>)}
              </optgroup>
            ) : null
          )}
        </select>
      </div>

      <div className="providers">
        <div className="card plist">
          {settings.providers.map((p) => (
            <button key={p.id} className={'pitem' + (p.id === provider.id ? ' on' : '')} onClick={() => setSelected(p.id)}>
              <span className={'dot' + (p.hasKey || (!p.keyRequired && p.models.length) ? ' ok' : '')} />
              <span className="name">{p.name}</span>
              {p.models.length > 0 && p.kind !== 'studypal' && <span className="count">{p.models.length}</span>}
            </button>
          ))}
          <button className="pitem" onClick={addCustom} style={{ color: 'var(--accent-text)' }}>
            <IconPlus size={14} /> <span className="name">Add custom</span>
          </button>
        </div>
        {provider.kind === 'studypal' ? (
          <StudyPalDetail settings={settings} save={save} />
        ) : (
          <ProviderDetail key={provider.id} provider={provider} settings={settings} save={save} onDeleted={() => setSelected(settings.providers[0].id)} />
        )}
      </div>
    </main>
  )
}

function ago(t?: number) {
  if (!t) return ''
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(t).toLocaleDateString()
}

function ProviderDetail({ provider: p, settings, save, onDeleted }: {
  provider: Provider; settings: S; save: (s: S) => Promise<void>; onDeleted: () => void
}) {
  const [key, setKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('')
  const [baseUrl, setBaseUrl] = useState(p.baseUrl)
  const [name, setName] = useState(p.name)
  const editableUrl = !p.preset || !p.keyRequired

  const patch = (changes: Partial<Provider>) =>
    save({ ...settings, providers: settings.providers.map((x) => (x.id === p.id ? { ...x, ...changes } : x)) })

  const run = async (fn: () => Promise<{ error?: string }>) => {
    setBusy(true)
    setError('')
    const r = await fn()
    setBusy(false)
    if (r.error) setError(r.error)
  }

  const saveKey = () =>
    run(async () => {
      const r = await window.wini.settings.setKey(p.id, key)
      if (!r.error) setKey('')
      return r
    })

  const toggleFav = (m: string) =>
    patch({ favorites: p.favorites.includes(m) ? p.favorites.filter((x) => x !== m) : [...p.favorites, m] })

  const isDefault = (m: string) => settings.defaultModel?.providerId === p.id && settings.defaultModel.model === m

  const models = useMemo(() => {
    const f = filter.toLowerCase()
    const list = p.models.filter((m) => m.toLowerCase().includes(f))
    return [...list.filter((m) => p.favorites.includes(m)), ...list.filter((m) => !p.favorites.includes(m))].slice(0, 500)
  }, [p.models, p.favorites, filter])

  const ready = p.hasKey || !p.keyRequired

  return (
    <div className="card pdetail">
      <div className="inline" style={{ justifyContent: 'space-between' }}>
        {p.preset ? <h2>{p.name}</h2> : (
          <input className="input" style={{ maxWidth: 280, fontWeight: 600 }} value={name}
            onChange={(e) => setName(e.target.value)} onBlur={() => name !== p.name && patch({ name })} />
        )}
        <div className="inline">
          <span className="muted" style={{ fontSize: 12.5 }}>Show in chat</span>
          <button className={'toggle' + (p.enabled ? ' on' : '')} onClick={() => patch({ enabled: !p.enabled })} />
        </div>
      </div>

      {editableUrl ? (
        <div className="field">
          <label>Base URL</label>
          <input className="input" value={baseUrl} placeholder="https://api.example.com/v1"
            onChange={(e) => setBaseUrl(e.target.value)} onBlur={() => baseUrl !== p.baseUrl && patch({ baseUrl: baseUrl.trim() })} />
          <div className="hint">{p.preset ? 'Local server: no key needed. Start it, then fetch models.' : 'Any OpenAI-compatible endpoint (the URL that ends before /chat/completions).'}</div>
        </div>
      ) : (
        <div className="muted" style={{ fontSize: 12.5, marginTop: 4, fontFamily: 'var(--mono)' }}>{p.baseUrl}</div>
      )}

      {(p.keyRequired || !p.preset) && (
        <div className="field">
          <label>API key</label>
          <div className="inline">
            <div style={{ position: 'relative', flex: 1 }}>
              <input
                className="input"
                type={showKey ? 'text' : 'password'}
                value={key}
                placeholder={p.hasKey ? '••••••••••••  saved (paste to replace)' : 'Paste your API key'}
                onChange={(e) => setKey(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && key.trim() && saveKey()}
                style={{ paddingRight: 36 }}
              />
              <button className="icon-btn" style={{ position: 'absolute', right: 2, top: 2 }} title="Show" onClick={() => setShowKey(!showKey)}><IconEye size={15} /></button>
            </div>
            <button className="btn primary" disabled={!key.trim() || busy} onClick={saveKey}>
              {busy ? <IconRetry size={14} /> : <IconCheck size={14} />} Save
            </button>
            {p.hasKey && (
              <button className="btn danger" disabled={busy} onClick={() => run(() => window.wini.settings.setKey(p.id, ''))}>Remove</button>
            )}
          </div>
          <div className="hint">
            Stored encrypted on this PC with Windows DPAPI. Never leaves your machine except to call {p.name}.
            {p.keyUrl && (
              <> <a href="#" onClick={(e) => { e.preventDefault(); window.wini.app.openExternal(p.keyUrl!) }} style={{ color: 'var(--accent-text)' }}>
                Get a key <IconExternal size={11} />
              </a></>
            )}
          </div>
        </div>
      )}

      <div className="field">
        <div className="inline" style={{ justifyContent: 'space-between' }}>
          <label style={{ margin: 0 }}>Models</label>
          <div className="inline">
            {p.models.length > 6 && (
              <input className="input" style={{ width: 200, height: 30 }} placeholder="Search models" value={filter} onChange={(e) => setFilter(e.target.value)} />
            )}
            <button className="btn sm" disabled={!ready || busy} onClick={() => run(() => window.wini.settings.fetchModels(p.id))}>
              <span className={busy ? 'spin' : ''} style={{ display: 'inline-flex' }}><IconRetry size={13} /></span> Refresh
            </button>
          </div>
        </div>
        {error ? (
          <div className="status err">{error}</div>
        ) : p.models.length ? (
          <div className="status"><span className="dot ok" /> {p.models.length} models · updated {ago(p.modelsFetchedAt)}</div>
        ) : null}
        <div className="models">
          {models.length === 0 ? (
            <div className="none">
              {!ready ? 'Add an API key to load models.' : busy ? 'Loading models…' : filter ? 'No matches.' : 'No models yet. Press Refresh.'}
            </div>
          ) : (
            models.map((m) => (
              <div key={m} className="model">
                <button className={'icon-btn star' + (p.favorites.includes(m) ? ' on' : '')} style={{ width: 26, height: 26 }}
                  title={p.favorites.includes(m) ? 'Remove from chat picker' : 'Show in chat picker'} onClick={() => toggleFav(m)}>
                  <IconStar size={14} filled={p.favorites.includes(m)} />
                </button>
                <span className="id">{m}</span>
                {isDefault(m) ? <span className="tag">Default</span> : (
                  <button className="btn sm ghost use" onClick={() => {
                    const favorites = p.favorites.includes(m) ? p.favorites : [...p.favorites, m]
                    void save({
                      ...settings,
                      defaultModel: { providerId: p.id, model: m },
                      providers: settings.providers.map((x) => (x.id === p.id ? { ...x, favorites } : x))
                    })
                  }}>Use as default</button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {!p.preset && (
        <div style={{ marginTop: 18 }}>
          <button className="btn danger" onClick={async () => {
            await window.wini.settings.setKey(p.id, '')
            const next = { ...settings, providers: settings.providers.filter((x) => x.id !== p.id) }
            if (next.defaultModel?.providerId === p.id) next.defaultModel = null
            await save(next)
            onDeleted()
          }}><IconTrash size={14} /> Delete provider</button>
        </div>
      )}
    </div>
  )
}

// ---------------- General ----------------

function toAccelerator(e: KeyboardEvent): string | null {
  const mods: string[] = []
  if (e.ctrlKey) mods.push('Ctrl')
  if (e.altKey) mods.push('Alt')
  if (e.shiftKey) mods.push('Shift')
  if (e.metaKey) mods.push('Super')
  const c = e.code
  let k: string | null = null
  if (/^Key[A-Z]$/.test(c)) k = c.slice(3)
  else if (/^Digit\d$/.test(c)) k = c.slice(5)
  else if (/^F\d{1,2}$/.test(c)) k = c
  else if (c === 'Space') k = 'Space'
  else if (/^Arrow/.test(c)) k = c.slice(5)
  else if (['Backquote', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash', 'Backslash'].includes(c))
    k = { Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\' }[c]!
  if (!k) return null
  if (!mods.length && !/^F\d/.test(k)) return null
  return [...mods, k].join('+')
}

function HotkeyInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [rec, setRec] = useState(false)
  return (
    <button
      className={'hotkey' + (rec ? ' rec' : '')}
      onClick={() => setRec(true)}
      onBlur={() => setRec(false)}
      onKeyDown={(e) => {
        if (!rec) return
        e.preventDefault()
        if (e.key === 'Escape') return setRec(false)
        if (e.key === 'Backspace' || e.key === 'Delete') {
          onChange('')
          return setRec(false)
        }
        const a = toAccelerator(e)
        if (a) {
          onChange(a)
          setRec(false)
        }
      }}
    >
      {rec ? 'Press keys…' : value || 'Not set'}
    </button>
  )
}

// Answer languages. The value is the English name, which is what the model is told.
// English and Swahili also switch the chat window (its EN/SW button).
const LANGUAGES: [string, string][] = [
  ['English', 'English'], ['Swahili', 'Kiswahili'], ['French', 'Français'], ['Arabic', 'العربية'],
  ['Portuguese', 'Português'], ['Spanish', 'Español'], ['Amharic', 'አማርኛ'], ['Somali', 'Soomaali'],
  ['Kinyarwanda', 'Ikinyarwanda'], ['Kirundi', 'Ikirundi'], ['Luganda', 'Luganda'], ['Hausa', 'Hausa'],
  ['Yoruba', 'Yorùbá'], ['Igbo', 'Igbo'], ['Zulu', 'isiZulu'], ['Xhosa', 'isiXhosa'], ['Afrikaans', 'Afrikaans'],
  ['Shona', 'chiShona'], ['Chichewa', 'Chichewa'], ['Malagasy', 'Malagasy'], ['Oromo', 'Afaan Oromoo'],
  ['Tigrinya', 'ትግርኛ'], ['Lingala', 'Lingála'], ['Wolof', 'Wolof'],
  ['German', 'Deutsch'], ['Italian', 'Italiano'], ['Dutch', 'Nederlands'], ['Polish', 'Polski'],
  ['Russian', 'Русский'], ['Ukrainian', 'Українська'], ['Turkish', 'Türkçe'], ['Greek', 'Ελληνικά'],
  ['Swedish', 'Svenska'], ['Norwegian', 'Norsk'], ['Danish', 'Dansk'], ['Finnish', 'Suomi'],
  ['Czech', 'Čeština'], ['Romanian', 'Română'], ['Hungarian', 'Magyar'],
  ['Hindi', 'हिन्दी'], ['Bengali', 'বাংলা'], ['Urdu', 'اردو'], ['Punjabi', 'ਪੰਜਾਬੀ'], ['Tamil', 'தமிழ்'],
  ['Telugu', 'తెలుగు'], ['Marathi', 'मराठी'], ['Gujarati', 'ગુજરાતી'], ['Persian', 'فارسی'], ['Hebrew', 'עברית'],
  ['Chinese (Simplified)', '简体中文'], ['Chinese (Traditional)', '繁體中文'], ['Japanese', '日本語'], ['Korean', '한국어'],
  ['Vietnamese', 'Tiếng Việt'], ['Thai', 'ไทย'], ['Indonesian', 'Bahasa Indonesia'], ['Malay', 'Bahasa Melayu'],
  ['Filipino', 'Filipino']
]
const OTHER = '__other'

function LanguagePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const known = LANGUAGES.some(([v]) => v.toLowerCase() === value.trim().toLowerCase())
  const [custom, setCustom] = useState(!known)
  const [text, setText] = useState(known ? '' : value)
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <select
        className="select"
        style={{ width: 190 }}
        value={custom ? OTHER : (LANGUAGES.find(([v]) => v.toLowerCase() === value.trim().toLowerCase())?.[0] ?? OTHER)}
        onChange={(e) => {
          if (e.target.value === OTHER) return setCustom(true)
          setCustom(false)
          onChange(e.target.value)
        }}
      >
        {LANGUAGES.map(([v, native]) => (
          <option key={v} value={v}>{v === native ? v : `${v} · ${native}`}</option>
        ))}
        <option value={OTHER}>Other…</option>
      </select>
      {custom && (
        <input
          className="input"
          style={{ width: 150 }}
          placeholder="Type a language"
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text.trim() && text.trim() !== value && onChange(text.trim())}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      )}
    </div>
  )
}

function General({ settings, save, errors }: { settings: S; save: (s: S) => Promise<void>; errors: string[] }) {
  const set = <K extends keyof S>(k: K, v: S[K]) => void save({ ...settings, [k]: v })
  const [extra, setExtra] = useState(settings.extraInstructions)

  return (
    <main className="page">
      <h1>General</h1>
      <p className="lead">Shortcuts, behavior, and how Wini teaches.</p>
      {errors.map((e) => <div key={e} className="banner">{e}</div>)}

      <div className="section-title">Shortcuts</div>
      <div className="card">
        <div className="row">
          <div className="label"><b>Snip and explain</b><span>Drag a box over anything on screen: text, images, equations, diagrams.</span></div>
          <HotkeyInput value={settings.hotkeySnip} onChange={(v) => set('hotkeySnip', v)} />
        </div>
        <div className="row">
          <div className="label"><b>Explain highlighted text</b><span>Highlight text in any app, then press this. Falls back to snipping if nothing is highlighted.</span></div>
          <HotkeyInput value={settings.hotkeyText} onChange={(v) => set('hotkeyText', v)} />
        </div>
      </div>

      <div className="section-title">Behavior</div>
      <div className="card">
        <div className="row">
          <div className="label"><b>Explain right away</b><span>Start explaining as soon as you snip. Turn off to type your own question first.</span></div>
          <button className={'toggle' + (settings.autoExplain ? ' on' : '')} onClick={() => set('autoExplain', !settings.autoExplain)} />
        </div>
        <div className="row">
          <div className="label"><b>Start with Windows</b><span>Runs quietly in the tray so your shortcuts always work.</span></div>
          <button className={'toggle' + (settings.launchAtStartup ? ' on' : '')} onClick={() => set('launchAtStartup', !settings.launchAtStartup)} />
        </div>
        <div className="row">
          <div className="label"><b>Theme</b></div>
          <div className="seg">
            {(['system', 'light', 'dark'] as const).map((t) => (
              <button key={t} className={settings.theme === t ? 'on' : ''} onClick={() => set('theme', t)}>{t[0].toUpperCase() + t.slice(1)}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="section-title">Tutor</div>
      <div className="card">
        <div className="row">
          <div className="label"><b>Your level</b><span>How technical the explanations should be.</span></div>
          <select className="select" style={{ width: 190 }} value={settings.level} onChange={(e) => set('level', e.target.value as S['level'])}>
            <option value="auto">Match the material</option>
            <option value="high school">High school</option>
            <option value="university">University</option>
            <option value="expert">Expert</option>
          </select>
        </div>
        <div className="row">
          <div className="label"><b>Answer language</b><span>Wini answers in this language, whatever the snip is in. English and Swahili also switch the chat window.</span></div>
          <LanguagePicker key={settings.language} value={settings.language} onChange={(v) => set('language', v)} />
        </div>
        <div className="row" style={{ display: 'block' }}>
          <div className="label" style={{ marginBottom: 8 }}><b>Extra instructions</b><span>Optional. For example: “I'm studying for a biology exam, relate things to exam questions.”</span></div>
          <textarea className="textarea" value={extra} onChange={(e) => setExtra(e.target.value)} onBlur={() => extra !== settings.extraInstructions && set('extraInstructions', extra)} />
        </div>
      </div>
    </main>
  )
}

// ---------------- History ----------------

function History() {
  const [items, setItems] = useState<SessionSummary[]>([])
  const [q, setQ] = useState('')
  const refresh = () => void window.wini.sessions.list().then(setItems)
  useEffect(() => {
    refresh()
    const t = setInterval(refresh, 3000)
    return () => clearInterval(t)
  }, [])
  const shown = items.filter((i) => i.title.toLowerCase().includes(q.toLowerCase()))

  return (
    <main className="page">
      <div className="inline" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1>History</h1>
          <p className="lead">Every chat window is saved. Open one to pick up where you left off.</p>
        </div>
        {items.length > 0 && (
          <button className="btn danger" onClick={async () => {
            if (!confirm('Delete all chats? This cannot be undone.')) return
            await window.wini.sessions.clear()
            refresh()
          }}><IconTrash size={14} /> Clear all</button>
        )}
      </div>
      {items.length > 5 && <input className="input" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12 }} />}
      <div className="card">
        {shown.length === 0 ? (
          <div className="row"><div className="label muted">{items.length ? 'No matches.' : 'No chats yet. Snip something to start.'}</div></div>
        ) : (
          shown.map((s) => (
            <div key={s.id} className="history-item" onClick={() => window.wini.sessions.open(s.id)}>
              <div className="ico">{s.source === 'snip' ? <IconSnip size={15} /> : <IconText size={15} />}</div>
              <div className="label">
                <b>{s.title}</b>
                <span>{ago(s.updatedAt)} · {s.messageCount} message{s.messageCount === 1 ? '' : 's'}</span>
              </div>
              <button className="icon-btn" title="Delete" onClick={async (e) => {
                e.stopPropagation()
                await window.wini.sessions.remove(s.id)
                refresh()
              }}><IconTrash size={15} /></button>
            </div>
          ))
        )}
      </div>
    </main>
  )
}
