import { useEffect, useMemo, useRef, useState } from 'react'
import type { Provider, Settings as S } from '../../shared/types'
import mascot from './assets/mascot.svg'
import studyPalMark from './assets/studypal-mark.svg'
import { IconCheck, IconClose, IconExternal, IconEye, IconPlus, IconRetry, IconTrash } from './icons'
import { ERRORS } from './StudyPalDetail'

// "Change provider": pick who answers your snips, set it up, choose a model.
// Nothing switches until "Use …" is pressed; leaving with something unsaved
// asks first.

const TAGLINES: Record<string, string> = {
  studypal: 'No API key. Uses your StudyPal account and AI credits.',
  openai: 'GPT models',
  anthropic: 'Claude models',
  gemini: 'Gemini models, with a free tier',
  openrouter: 'Hundreds of models with one key',
  groq: 'Very fast open models',
  mistral: 'Mistral models',
  xai: 'Grok models',
  deepseek: 'DeepSeek models, low cost',
  together: 'Open models in the cloud',
  ollama: 'Free models running on this PC',
  lmstudio: 'Free models running on this PC'
}
const COLORS: Record<string, string> = {
  openai: '#10a37f', anthropic: '#d97757', gemini: '#4c8df6', openrouter: '#6467f2', groq: '#f55036',
  mistral: '#fa520f', xai: '#1f1f1f', deepseek: '#4d6bfe', together: '#0f6fff', ollama: '#3b3b3b', lmstudio: '#6e56cf'
}
// Provider logos from @lobehub/icons-static-svg (MIT), see assets/providers/README.md.
const LOGOS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob('./assets/providers/*.svg', { eager: true, import: 'default' }) as Record<string, string>).map(
    ([file, url]) => [file.replace(/^.*\/(.+)\.svg$/, '$1'), url]
  )
)

export const tagline =(p: Provider) => TAGLINES[p.id] ?? 'Any OpenAI-compatible endpoint'
export const shortName = (p: Provider) => p.name.replace(' (local)', '')
const isLocal = (p: Provider) => p.preset && !p.keyRequired

export function ProviderLogo({ p, size = 40 }: { p: Provider; size?: number }) {
  if (p.kind === 'studypal')
    return (
      <span className="plogo sp" style={{ width: size, height: size }}>
        <img src={studyPalMark} alt="" draggable={false} />
      </span>
    )
  const logo = LOGOS[p.id]
  if (logo)
    return (
      <span className="plogo has-logo" style={{ width: size, height: size }}>
        <img src={logo} alt="" draggable={false} style={{ width: Math.round(size * 0.58), height: Math.round(size * 0.58) }} />
      </span>
    )
  const initials = shortName(p).replace(/[^A-Za-z0-9 ]/g, '').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <span className="plogo" style={{ width: size, height: size, background: COLORS[p.id] ?? 'var(--accent)', fontSize: size * 0.36 }}>
      {initials || '?'}
    </span>
  )
}

type Status = { tone: 'ok' | 'warn' | 'mute'; text: string }
export function providerStatus(p: Provider, localProblem?: string | null): Status {
  if (p.kind === 'studypal') return p.hasKey ? { tone: 'ok', text: 'Signed in' } : { tone: 'mute', text: 'Sign in' }
  if (isLocal(p)) {
    if (p.models.length && !localProblem) return { tone: 'ok', text: `Running · ${p.models.length} model${p.models.length === 1 ? '' : 's'}` }
    if (localProblem?.includes('isn’t installed')) return { tone: 'mute', text: 'Not installed' }
    return { tone: 'warn', text: localProblem === undefined ? 'Checking…' : 'Not running' }
  }
  return p.hasKey ? { tone: 'ok', text: 'Key saved' } : { tone: 'mute', text: 'Needs a key' }
}

export function ProviderModal({ settings, save, local, recheckLocal, startAt, onClose }: {
  settings: S
  save: (s: S) => Promise<void>
  /** Per local provider: null when found, else what to do (absent while checking). */
  local: Record<string, string | null>
  recheckLocal: () => Promise<void>
  /** Open straight on this provider's setup (e.g. "Manage"). */
  startAt?: string
  onClose: () => void
}) {
  const current = settings.defaultModel
  const [pickedId, setPickedId] = useState<string | null>(startAt ?? null)
  const [model, setModel] = useState<string | null>(null)
  const [keyDraft, setKeyDraft] = useState('')
  const [created, setCreated] = useState<string | null>(null) // custom provider added in this visit
  const [confirming, setConfirming] = useState(false)
  const [query, setQuery] = useState('')

  const picked = settings.providers.find((p) => p.id === pickedId) ?? null

  // Unsaved: a different provider or model chosen but not applied, or a key typed but not saved.
  const dirty =
    keyDraft.trim() !== '' ||
    (!!picked && !!model && (picked.id !== current?.providerId || model !== current?.model)) ||
    (!!picked && picked.kind === 'studypal' && picked.hasKey && current?.providerId !== 'studypal' && !!model)

  const discard = async () => {
    if (created) {
      await window.wini.settings.setKey(created, '')
      await save({ ...settings, providers: settings.providers.filter((x) => x.id !== created) })
    }
    onClose()
  }
  const requestClose = () => (dirty ? setConfirming(true) : void discard())

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      if (confirming) setConfirming(false)
      else requestClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const apply = async () => {
    if (!picked || !model) return
    const favorites = picked.favorites.includes(model) ? picked.favorites : [...picked.favorites, model]
    await save({
      ...settings,
      defaultModel: { providerId: picked.id, model },
      providers: settings.providers.map((x) => (x.id === picked.id ? { ...x, favorites, enabled: true } : x))
    })
    onClose()
  }

  const addCustom = async () => {
    const id = 'custom-' + Date.now().toString(36)
    const p: Provider = {
      id, name: 'Custom provider', kind: 'openai', baseUrl: 'https://', keyRequired: true,
      enabled: true, hasKey: false, models: [], favorites: [], preset: false
    }
    await save({ ...settings, providers: [...settings.providers, p] })
    setCreated(id)
    setPickedId(id)
    setModel(null)
  }

  const open = (id: string) => {
    setPickedId(id)
    setModel(null)
    setKeyDraft('')
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Change provider">
        <header className="modal-head">
          {picked ? (
            <button className="btn ghost sm back" onClick={() => (keyDraft.trim() ? setConfirming(true) : open(''))}>
              ← All providers
            </button>
          ) : (
            <div>
              <h2>Change provider</h2>
              <p>Choose who answers your snips.</p>
            </div>
          )}
          <button className="icon-btn" title="Close (Esc)" onClick={requestClose}><IconClose size={16} /></button>
        </header>

        <div className="modal-body">
          {picked ? (
            <Setup
              key={picked.id}
              p={picked}
              settings={settings}
              save={save}
              localProblem={local[picked.id]}
              recheckLocal={recheckLocal}
              model={model}
              setModel={setModel}
              keyDraft={keyDraft}
              setKeyDraft={setKeyDraft}
              onDeleted={() => { setCreated(null); open('') }}
            />
          ) : (
            <Picker
              settings={settings}
              local={local}
              query={query}
              setQuery={setQuery}
              onPick={open}
              onAddCustom={() => void addCustom()}
            />
          )}
        </div>

        {picked && (
          <footer className="modal-foot">
            <span className="muted foot-note">
              {model
                ? picked.id === current?.providerId && model === current?.model
                  ? 'This is what answers your snips now.'
                  : `New snips will use ${picked.kind === 'studypal' ? 'StudyPal' : model}.`
                : picked.kind === 'studypal' ? 'Sign in to use StudyPal.' : 'Choose a model to continue.'}
            </span>
            <button className="btn" onClick={requestClose}>Cancel</button>
            <button className="btn primary" disabled={!model} onClick={() => void apply()}>
              {picked.kind === 'studypal' ? 'Use StudyPal' : model ? `Use ${model.length > 28 ? model.slice(0, 26) + '…' : model}` : 'Use model'}
            </button>
          </footer>
        )}

        {confirming && (
          <div className="confirm-layer" onMouseDown={(e) => e.target === e.currentTarget && setConfirming(false)}>
            <div className="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
              <h3 id="confirm-title">Leave without saving?</h3>
              <p>
                {keyDraft.trim()
                  ? 'The API key you typed has not been saved.'
                  : `You chose ${picked?.kind === 'studypal' ? 'StudyPal' : model ?? 'a new model'} but haven’t switched to it yet.`}
              </p>
              <div className="confirm-actions">
                <button className="btn" autoFocus onClick={() => setConfirming(false)}>Keep editing</button>
                <button className="btn danger-solid" onClick={() => {
                  setConfirming(false)
                  if (picked && keyDraft.trim() && !(!!model && (picked.id !== current?.providerId || model !== current?.model))) {
                    // "← All providers" with an unsaved key: drop the key, stay in the modal.
                    setKeyDraft('')
                    open('')
                  } else void discard()
                }}>Discard</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------- Step 1: pick ----------------

function Picker({ settings, local, query, setQuery, onPick, onAddCustom }: {
  settings: S
  local: Record<string, string | null>
  query: string
  setQuery: (q: string) => void
  onPick: (id: string) => void
  onAddCustom: () => void
}) {
  const q = query.trim().toLowerCase()
  const match = (p: Provider) => !q || `${p.name} ${tagline(p)}`.toLowerCase().includes(q)
  const currentId = settings.defaultModel?.providerId
  const sp = settings.providers.find((p) => p.kind === 'studypal')
  const cloud = settings.providers.filter((p) => p.preset && p.keyRequired && p.kind !== 'studypal' && match(p))
  const onPc = settings.providers.filter((p) => isLocal(p) && match(p))
  const custom = settings.providers.filter((p) => !p.preset && match(p))

  const Card = ({ p }: { p: Provider }) => {
    const st = providerStatus(p, local[p.id])
    return (
      <button className={'pcard' + (p.id === currentId ? ' current' : '')} onClick={() => onPick(p.id)}>
        <ProviderLogo p={p} size={36} />
        <span className="pcard-text">
          <b>{shortName(p)}</b>
          <small>{tagline(p)}</small>
        </span>
        {p.id === currentId ? <span className="chip current">Current</span> : <span className={'chip ' + st.tone}>{st.text}</span>}
      </button>
    )
  }

  return (
    <>
      <input className="input search" autoFocus placeholder="Search providers" value={query} onChange={(e) => setQuery(e.target.value)} />

      {sp && match(sp) && (
        <button className={'sp-feature' + (sp.id === currentId ? ' current' : '')} onClick={() => onPick(sp.id)}>
          <span className="pair">
            <img src={mascot} alt="" />
            <img src={studyPalMark} alt="" className="spm" />
          </span>
          <span className="pcard-text">
            <span className="kicker">Recommended</span>
            <b>StudyPal</b>
            <small>{tagline(sp)} Free Lite plan included.</small>
          </span>
          {sp.id === currentId ? <span className="chip current">Current</span> : <span className={'chip ' + providerStatus(sp).tone}>{providerStatus(sp).text}</span>}
        </button>
      )}

      {cloud.length > 0 && (
        <section>
          <h4>Your own API key</h4>
          <div className="pgrid">{cloud.map((p) => <Card key={p.id} p={p} />)}</div>
        </section>
      )}
      {onPc.length > 0 && (
        <section>
          <h4>On this PC <span className="muted">· free, private, no key</span></h4>
          <div className="pgrid">{onPc.map((p) => <Card key={p.id} p={p} />)}</div>
        </section>
      )}
      <section>
        <h4>Custom</h4>
        <div className="pgrid">
          {custom.map((p) => <Card key={p.id} p={p} />)}
          {!q && (
            <button className="pcard add" onClick={onAddCustom}>
              <span className="plogo add"><IconPlus size={16} /></span>
              <span className="pcard-text"><b>Add an endpoint</b><small>Any OpenAI-compatible URL</small></span>
            </button>
          )}
        </div>
      </section>
      {q && !cloud.length && !onPc.length && !custom.length && !(sp && match(sp)) && (
        <p className="muted empty">No provider matches “{query}”.</p>
      )}
    </>
  )
}

// ---------------- Step 2: set up and choose a model ----------------

function Setup({ p, settings, save, localProblem, recheckLocal, model, setModel, keyDraft, setKeyDraft, onDeleted }: {
  p: Provider
  settings: S
  save: (s: S) => Promise<void>
  localProblem: string | null | undefined
  recheckLocal: () => Promise<void>
  model: string | null
  setModel: (m: string | null) => void
  keyDraft: string
  setKeyDraft: (k: string) => void
  onDeleted: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [filter, setFilter] = useState('')
  const [baseUrl, setBaseUrl] = useState(p.baseUrl)
  const [name, setName] = useState(p.name)
  const [waiting, setWaiting] = useState(false)
  const current = settings.defaultModel
  const ready = p.kind === 'studypal' ? p.hasKey : p.hasKey || !p.keyRequired

  const patch = (changes: Partial<Provider>) =>
    save({ ...settings, providers: settings.providers.map((x) => (x.id === p.id ? { ...x, ...changes } : x)) })

  // Preselect: the current model if this is the current provider, else the first one.
  const preselected = useRef(false)
  useEffect(() => {
    if (preselected.current || !ready) return
    if (p.kind === 'studypal') {
      setModel('StudyPal')
      preselected.current = true
    } else if (p.models.length) {
      setModel(current?.providerId === p.id && p.models.includes(current.model) ? current.model : p.models[0])
      preselected.current = true
    }
  }, [ready, p.models, p.kind, p.id, current, setModel])

  const run = async (fn: () => Promise<{ error?: string } | void>) => {
    setBusy(true)
    setError('')
    const r = await fn()
    setBusy(false)
    if (r && r.error) setError(r.error)
  }

  const saveKey = () =>
    run(async () => {
      const r = await window.wini.settings.setKey(p.id, keyDraft.trim())
      if (!r.error) setKeyDraft('')
      return r
    })

  const signIn = async () => {
    setError('')
    setWaiting(true)
    const r = await window.wini.studypal.connect()
    setWaiting(false)
    if (r.error) setError(ERRORS[r.error] ?? r.message ?? 'Sign-in failed. Please try again.')
  }

  const models = useMemo(() => {
    const f = filter.toLowerCase()
    return p.models.filter((m) => m.toLowerCase().includes(f)).slice(0, 500)
  }, [p.models, filter])

  const st = providerStatus(p, localProblem)

  return (
    <div className="setup">
      <div className="setup-head">
        <ProviderLogo p={p} size={48} />
        <div>
          {p.preset ? <h3>{shortName(p)}</h3> : (
            <input className="input name-input" value={name} onChange={(e) => setName(e.target.value)}
              onBlur={() => name.trim() && name !== p.name && patch({ name: name.trim() })} />
          )}
          <p className="muted">{tagline(p)}</p>
        </div>
        <span className={'chip ' + st.tone}>{st.text}</span>
      </div>

      {/* --- Connect --- */}
      {p.kind === 'studypal' ? (
        <div className="step-box">
          <div className="step-title"><span className={'num' + (p.hasKey ? ' done' : '')}>{p.hasKey ? <IconCheck size={12} /> : 1}</span> Sign in</div>
          {p.hasKey ? (
            <p className="muted">You’re signed in. StudyPal picks the right model for your plan and counts replies against your AI credits.</p>
          ) : waiting ? (
            <div className="inline">
              <button className="btn primary" disabled>Waiting for you in the browser…</button>
              <button className="btn ghost" onClick={() => void window.wini.studypal.cancel()}>Cancel</button>
            </div>
          ) : (
            <>
              <button className="btn primary" onClick={() => void signIn()}>
                <img src={studyPalMark} alt="" className="btn-mark" /> Continue with StudyPal
              </button>
              <p className="hint">Your browser opens StudyPal. Sign in or create a free account, then press Allow.</p>
            </>
          )}
        </div>
      ) : isLocal(p) ? (
        <div className="step-box">
          <div className="step-title"><span className={'num' + (p.models.length && !localProblem ? ' done' : '')}>{p.models.length && !localProblem ? <IconCheck size={12} /> : 1}</span> Start {shortName(p)}</div>
          {localProblem ? <div className="banner info">{localProblem}</div> : p.models.length ? (
            <p className="muted">Found {shortName(p)} running at {p.baseUrl}.</p>
          ) : <p className="muted">Checking…</p>}
          <div className="inline">
            <button className="btn sm" disabled={busy} onClick={() => run(recheckLocal)}>
              <span className={busy ? 'spin' : ''} style={{ display: 'inline-flex' }}><IconRetry size={13} /></span> Check again
            </button>
            {p.keyUrl && localProblem?.includes('isn’t installed') && (
              <button className="btn sm ghost" onClick={() => window.wini.app.openExternal(p.keyUrl!)}>Download <IconExternal size={11} /></button>
            )}
          </div>
          <details className="adv">
            <summary>Address</summary>
            <input className="input" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)}
              onBlur={() => baseUrl.trim() !== p.baseUrl && void patch({ baseUrl: baseUrl.trim() }).then(recheckLocal)} />
          </details>
        </div>
      ) : (
        <div className="step-box">
          <div className="step-title"><span className={'num' + (p.hasKey ? ' done' : '')}>{p.hasKey ? <IconCheck size={12} /> : 1}</span> API key</div>
          {!p.preset && (
            <div className="field tight">
              <label>Base URL</label>
              <input className="input" value={baseUrl} placeholder="https://api.example.com/v1"
                onChange={(e) => setBaseUrl(e.target.value)} onBlur={() => baseUrl.trim() !== p.baseUrl && patch({ baseUrl: baseUrl.trim() })} />
              <div className="hint">The URL that ends before /chat/completions.</div>
            </div>
          )}
          <div className="inline">
            <div className="key-wrap">
              <input
                className="input"
                type={showKey ? 'text' : 'password'}
                value={keyDraft}
                placeholder={p.hasKey ? 'Saved. Paste a new key to replace it' : 'Paste your API key'}
                onChange={(e) => setKeyDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && keyDraft.trim() && void saveKey()}
              />
              <button className="icon-btn" title={showKey ? 'Hide' : 'Show'} onClick={() => setShowKey(!showKey)}><IconEye size={15} /></button>
            </div>
            <button className="btn primary" disabled={!keyDraft.trim() || busy} onClick={() => void saveKey()}>
              {busy ? <span className="spin" style={{ display: 'inline-flex' }}><IconRetry size={14} /></span> : <IconCheck size={14} />} Save and check
            </button>
          </div>
          <div className="hint">
            Encrypted on this PC and only sent to {shortName(p)}.
            {p.keyUrl && (
              <> <a href="#" onClick={(e) => { e.preventDefault(); window.wini.app.openExternal(p.keyUrl!) }}>Get a key <IconExternal size={11} /></a></>
            )}
            {p.hasKey && (
              <> · <a href="#" className="danger-link" onClick={(e) => { e.preventDefault(); void run(() => window.wini.settings.setKey(p.id, '')) }}>Remove key</a></>
            )}
          </div>
        </div>
      )}
      {error && <div className="banner">{error}</div>}

      {/* --- Model --- */}
      {p.kind !== 'studypal' && (
        <div className={'step-box' + (ready && p.models.length ? '' : ' locked')}>
          <div className="step-title">
            <span className={'num' + (model ? ' done' : '')}>{model ? <IconCheck size={12} /> : 2}</span> Choose a model
            {ready && p.models.length > 0 && (
              <button className="btn sm ghost refresh" disabled={busy} onClick={() => run(() => window.wini.settings.fetchModels(p.id))}>
                <span className={busy ? 'spin' : ''} style={{ display: 'inline-flex' }}><IconRetry size={13} /></span> Refresh
              </button>
            )}
          </div>
          {!ready || !p.models.length ? (
            <p className="muted">{isLocal(p) ? `Models appear here once ${shortName(p)} is running.` : 'Models appear here once your key is saved.'}</p>
          ) : (
            <>
              {p.models.length > 8 && (
                <input className="input search" placeholder={`Search ${p.models.length} models`} value={filter} onChange={(e) => setFilter(e.target.value)} />
              )}
              <div className="mlist" role="radiogroup" aria-label="Model">
                {models.map((m) => (
                  <button key={m} role="radio" aria-checked={model === m} className={'mrow' + (model === m ? ' on' : '')} onClick={() => setModel(m)}>
                    <span className="radio" />
                    <span className="id">{m}</span>
                    {current?.providerId === p.id && current.model === m && <span className="chip current">Current</span>}
                  </button>
                ))}
                {!models.length && <div className="none">No model matches “{filter}”.</div>}
              </div>
            </>
          )}
        </div>
      )}

      {!p.preset && (
        <button className="btn ghost danger del" onClick={async () => {
          await window.wini.settings.setKey(p.id, '')
          const next = { ...settings, providers: settings.providers.filter((x) => x.id !== p.id) }
          if (next.defaultModel?.providerId === p.id) next.defaultModel = null
          await save(next)
          onDeleted()
        }}><IconTrash size={14} /> Delete this endpoint</button>
      )}
    </div>
  )
}
