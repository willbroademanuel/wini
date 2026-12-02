import { useEffect, useState, type KeyboardEvent } from 'react'
import type { SessionSummary, Settings as S } from '../../shared/types'
import { IconHistory, IconHome, IconPlug, IconSliders, IconSnip, IconText, IconTrash } from './icons'
import mascot from './assets/mascot.svg'
import { StudyPalDetail } from './StudyPalDetail'
import { Home } from './Home'
import { ProviderLogo, ProviderModal, providerStatus, shortName } from './ProviderModal'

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
  // Local servers: looked for when this page opens and whenever the window is
  // focused again (e.g. after starting LM Studio's server).
  const [local, setLocal] = useState<Record<string, string | null>>({})
  const detect = () => window.wini.settings.detectLocal().then(setLocal)
  useEffect(() => {
    const onFocus = () => void detect()
    onFocus()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])

  const [modal, setModal] = useState<{ startAt?: string } | null>(null)
  const def = settings.defaultModel
  const provider = settings.providers.find((p) => p.id === def?.providerId)
  const st = provider ? providerStatus(provider, local[provider.id]) : null
  const otherModels = provider && provider.kind !== 'studypal' ? provider.models : []

  return (
    <main className="page">
      <h1>Providers</h1>
      <p className="lead">Who answers your snips. StudyPal needs no key; or bring your own from any provider.</p>

      {provider && def ? (
        <div className="card current-card">
          <ProviderLogo p={provider} size={52} />
          <div className="cc-text">
            <span className="cc-kicker">Answering your snips</span>
            <b>{shortName(provider)}</b>
            {provider.kind === 'studypal' ? (
              <span className="muted">The model your StudyPal plan includes</span>
            ) : otherModels.length > 1 ? (
              <select className="select cc-model" value={def.model} aria-label="Model"
                onChange={(e) => void save({ ...settings, defaultModel: { providerId: provider.id, model: e.target.value } })}>
                {!otherModels.includes(def.model) && <option value={def.model}>{def.model}</option>}
                {otherModels.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            ) : (
              <span className="muted mono">{def.model}</span>
            )}
          </div>
          {st && <span className={'chip ' + st.tone}>{st.text}</span>}
          <div className="cc-actions">
            <button className="btn primary" onClick={() => setModal({})}>Change provider</button>
            {provider.kind !== 'studypal' && (
              <button className="btn ghost sm" onClick={() => setModal({ startAt: provider.id })}>Manage {shortName(provider)}</button>
            )}
          </div>
        </div>
      ) : (
        <div className="card current-card empty">
          <div className="cc-text">
            <span className="cc-kicker">Answering your snips</span>
            <b>No provider yet</b>
            <span className="muted">Pick one and Wini is ready to explain anything on your screen.</span>
          </div>
          <div className="cc-actions">
            <button className="btn primary" onClick={() => setModal({})}>Choose a provider</button>
          </div>
        </div>
      )}

      {provider?.kind === 'studypal' && <StudyPalDetail settings={settings} save={save} />}

      {modal && (
        <ProviderModal
          settings={settings}
          save={save}
          local={local}
          recheckLocal={async () => void (await detect())}
          startAt={modal.startAt}
          onClose={() => setModal(null)}
        />
      )}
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
