import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ModelRef, Session, Settings } from '../../shared/types'
import { Markdown } from './Markdown'
import {
  IconCheck,
  IconClose,
  IconCopy,
  IconGear,
  IconPin,
  IconRetry,
  IconSend,
  IconSnip,
  IconStop
} from './icons'
import mascot from './assets/mascot.svg'

const FOLLOW_UPS = [
  { label: 'Simpler', prompt: "Explain it more simply, as if I'm new to this topic." },
  { label: 'Example', prompt: 'Give me a concrete, real-world example.' },
  { label: 'Go deeper', prompt: 'Go deeper: explain the details and the reasoning behind it.' },
  { label: 'Key terms', prompt: 'List and briefly define the key terms in it.' },
  { label: 'Quiz me', prompt: "Quiz me with 3 short questions to check my understanding. Don't reveal the answers until I reply." }
]
const STARTERS = [
  { label: 'Explain', prompt: 'Explain this.' },
  { label: 'Summarize', prompt: 'Summarize this in a few bullet points.' },
  { label: 'Define terms', prompt: 'Define the key terms in this.' },
  { label: 'Solve step by step', prompt: 'Solve this step by step.' }
]

const key = (r: ModelRef | null) => (r ? `${r.providerId}::${r.model}` : '')

export function Chat({ id }: { id: string }) {
  const [session, setSession] = useState<Session | null>(null)
  const [image, setImage] = useState<string | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [streaming, setStreaming] = useState(false)
  const [partial, setPartial] = useState('')
  const [status, setStatus] = useState('thinking')
  const [input, setInput] = useState('')
  const [pinned, setPinned] = useState(true)
  const [bigImage, setBigImage] = useState(false)
  const [copied, setCopied] = useState<number | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const reload = async () => {
    const r = await window.wini.chat.get(id)
    if (!r) return
    setSession(r.session)
    setImage(r.image)
    setStreaming(r.streaming)
    setPartial(r.partial)
    document.title = r.session.title
  }

  useEffect(() => {
    const off = window.wini.chat.onEvent((ev) => {
      if (ev.sessionId !== id) return
      if (ev.type === 'delta') {
        setStreaming(true)
        setPartial(ev.text ?? '')
      } else if (ev.type === 'status') {
        setStreaming(true)
        setStatus(ev.text ?? 'thinking')
      } else if (ev.type === 'done') {
        void reload().then(() => {
          setStreaming(false)
          setPartial('')
          setStatus('thinking')
          inputRef.current?.focus()
        })
      }
    })
    const offS = window.wini.settings.onChanged(setSettings)
    void reload()
    void window.wini.settings.get().then(setSettings)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') window.wini.win.close()
    }
    window.addEventListener('keydown', onKey)
    inputRef.current?.focus()
    return () => {
      off()
      offS()
      window.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [session, partial, streaming])

  const send = (text: string) => {
    const t = text.trim()
    if (!t || streaming || !session) return
    const isFirst = !session.messages.some((m) => m.role === 'user')
    setSession({
      ...session,
      messages: [...session.messages, { role: 'user', text: t, hasImage: isFirst && !!image, at: Date.now() }]
    })
    setInput('')
    setStreaming(true)
    setStatus('thinking')
    setPartial('')
    stick.current = true
    void window.wini.chat.send(id, t)
  }

  const modelOptions = useMemo(() => {
    if (!settings) return []
    const current = session?.model ?? settings.defaultModel
    return settings.providers
      .filter((p) => p.enabled && (p.hasKey || !p.keyRequired))
      .map((p) => {
        const models = [...p.favorites]
        if (current?.providerId === p.id && !models.includes(current.model)) models.unshift(current.model)
        return { provider: p, models }
      })
      .filter((g) => g.models.length)
  }, [settings, session])

  if (!session) return <div className="chat" />

  const current = session.model ?? settings?.defaultModel ?? null
  const msgs = session.messages
  const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant')
  const lastIsAssistant = msgs.length > 0 && msgs[msgs.length - 1].role === 'assistant'

  return (
    <div className="chat">
      <div className="titlebar">
        <img className="logo" src={mascot} alt="Wini" draggable={false} />
        <div className="title" title={session.title}>{session.title}</div>
        {modelOptions.length > 0 && (
          <select
            className="select model-pick"
            value={key(current)}
            title="Model for this chat"
            onChange={(e) => {
              const [providerId, ...rest] = e.target.value.split('::')
              const ref = { providerId, model: rest.join('::') }
              setSession({ ...session, model: ref })
              void window.wini.chat.setModel(id, ref)
            }}
          >
            {modelOptions.map((g) => (
              <optgroup key={g.provider.id} label={g.provider.name}>
                {g.models.map((m) => (
                  <option key={m} value={`${g.provider.id}::${m}`}>{m}</option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
        <button className="icon-btn" title="New snip" onClick={() => window.wini.app.snip()}><IconSnip /></button>
        <button
          className={'icon-btn' + (pinned ? ' on' : '')}
          title={pinned ? 'Unpin from top' : 'Keep on top'}
          onClick={async () => setPinned(await window.wini.win.pin(!pinned))}
        >
          <IconPin />
        </button>
        <button className="icon-btn" title="Settings" onClick={() => window.wini.app.openSettings('providers')}><IconGear /></button>
        <button className="icon-btn close" title="Close (Esc)" onClick={() => window.wini.win.close()}><IconClose /></button>
      </div>

      <div
        className="scroll"
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
      >
        {(image || session.selectedText) && (
          <div className="context">
            {image ? (
              <img src={image} className={bigImage ? 'big' : ''} onClick={() => setBigImage(!bigImage)} alt="Your selection" />
            ) : (
              <div className="quote">{session.selectedText}</div>
            )}
          </div>
        )}

        {msgs.length === 0 && !streaming && (
          <>
            <div className="empty-hint">What do you want to know about this?</div>
            <div className="chips" style={{ justifyContent: 'center' }}>
              {STARTERS.map((s) => (
                <button key={s.label} className="chip" onClick={() => send(s.prompt)}>{s.label}</button>
              ))}
            </div>
          </>
        )}

        {msgs.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className={'msg user' + (i === 0 && m.text === 'Explain this.' ? ' auto' : '')}>
              <div className="bubble">{m.text}</div>
            </div>
          ) : (
            <div key={i} className={'msg' + (m.error ? ' error' : '') + (m === lastAssistant && !streaming ? ' last' : '')}>
              <Markdown text={m.text} />
              <div className="meta">
                {!m.error && (
                  <button
                    className="icon-btn"
                    title="Copy"
                    onClick={() => {
                      void navigator.clipboard.writeText(m.text)
                      setCopied(i)
                      setTimeout(() => setCopied(null), 1200)
                    }}
                  >
                    {copied === i ? <IconCheck size={14} /> : <IconCopy size={14} />}
                  </button>
                )}
                {m === lastAssistant && !streaming && (
                  <button className="icon-btn" title="Try again" onClick={() => {
                    setStreaming(true)
                    setStatus('thinking')
                    setSession({ ...session, messages: msgs.slice(0, i) })
                    void window.wini.chat.retry(id)
                  }}>
                    <IconRetry size={14} />
                  </button>
                )}
                {m.model && <span className="muted">{m.model}</span>}
                {m.error && (
                  <button className="btn sm ghost" onClick={() => window.wini.app.openSettings('providers')}>Open settings</button>
                )}
              </div>
            </div>
          )
        )}

        {streaming &&
          (partial ? (
            <div className="msg">
              <Markdown text={partial} streaming />
            </div>
          ) : (
            <div className="thinking">
              <img className="thinking-face" src={mascot} alt="" draggable={false} />
              <span className="dots"><i /><i /><i /></span>
              {status === 'ocr' ? 'This model can’t see images, reading the text instead…' : 'Thinking…'}
            </div>
          ))}

        {!streaming && lastIsAssistant && !lastAssistant?.error && (
          <div className="chips">
            {FOLLOW_UPS.map((f) => (
              <button key={f.label} className="chip" onClick={() => send(f.prompt)}>{f.label}</button>
            ))}
          </div>
        )}
      </div>

      <div className="composer">
        <div className="box">
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            placeholder={msgs.length ? 'Ask a follow-up…' : 'Ask about this…'}
            onChange={(e) => {
              setInput(e.target.value)
              e.target.style.height = 'auto'
              e.target.style.height = e.target.scrollHeight + 'px'
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send(input)
              }
            }}
          />
          {streaming ? (
            <button className="send stop" title="Stop" onClick={() => void window.wini.chat.stop(id)}><IconStop /></button>
          ) : (
            <button className="send" title="Send (Enter)" disabled={!input.trim()} onClick={() => send(input)}><IconSend /></button>
          )}
        </div>
      </div>
    </div>
  )
}
