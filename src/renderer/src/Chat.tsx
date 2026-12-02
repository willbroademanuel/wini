import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChatLang, ChatMessage, Session, WiniLimit } from '../../shared/types'
import { Markdown } from './Markdown'
import { IconCheck, IconClose, IconCopy, IconGear, IconRetry, IconSend, IconSnip, IconStop } from './icons'
import mascot from './assets/mascot.svg'

type Chip = { label: string; prompt: string }

// The chat window speaks English or Swahili (the SW/EN button). Answers follow the same choice.
const TEXT = {
  en: {
    followUps: [
      { label: 'Simpler', prompt: "Explain it more simply, as if I'm new to this topic." },
      { label: 'Example', prompt: 'Give me a concrete, real-world example.' },
      { label: 'Go deeper', prompt: 'Go deeper: explain the details and the reasoning behind it.' },
      { label: 'Key terms', prompt: 'List and briefly define the key terms in it.' },
      { label: 'Quiz me', prompt: "Ask me one short question to check my understanding. Don't reveal the answer until I reply." }
    ] as Chip[],
    starters: [
      { label: 'Explain', prompt: 'Explain this.' },
      { label: 'Summarize', prompt: 'Summarize this in a few bullet points.' },
      { label: 'Define terms', prompt: 'Define the key terms in this.' },
      { label: 'Solve step by step', prompt: 'Solve this step by step.' }
    ] as Chip[],
    emptyHint: 'What do you want to know about this?',
    pending: 'Snip added. Ask your question about it.',
    askFollowUp: 'Ask a follow-up…',
    askAbout: 'Ask about this…',
    thinking: 'Thinking…',
    ocr: 'This model can’t see images, reading the text instead…',
    newSnip: 'New snip',
    settings: 'Settings',
    close: 'Close (Esc)',
    copy: 'Copy',
    retry: 'Try again',
    openSettings: 'Open settings',
    stop: 'Stop',
    send: 'Send (Enter)',
    selection: 'Your selection',
    switchLang: 'Badili kwenda Kiswahili',
    left: (l: WiniLimit, at: string) => `${l.remaining} of ${l.limit} Wini messages left · resets ${at}`
  },
  sw: {
    followUps: [
      { label: 'Rahisisha', prompt: 'Nieleze kwa urahisi zaidi, kana kwamba ndiyo mara yangu ya kwanza kusikia mada hii.' },
      { label: 'Mfano', prompt: 'Nipe mfano halisi wa maisha ya kila siku.' },
      { label: 'Kwa undani', prompt: 'Nieleze kwa undani zaidi, pamoja na sababu zake.' },
      { label: 'Maneno muhimu', prompt: 'Orodhesha maneno muhimu yaliyomo na maana zake kwa ufupi.' },
      { label: 'Niulize', prompt: 'Niulize swali moja fupi la kupima kama nimeelewa. Usitoe jibu mpaka nijibu.' }
    ] as Chip[],
    starters: [
      { label: 'Eleza', prompt: 'Nieleze hiki.' },
      { label: 'Fupisha', prompt: 'Fupisha hiki kwa pointi chache.' },
      { label: 'Maana ya maneno', prompt: 'Nipe maana ya maneno muhimu yaliyomo hapa.' },
      { label: 'Tatua hatua kwa hatua', prompt: 'Tatua hili hatua kwa hatua.' }
    ] as Chip[],
    emptyHint: 'Ungependa kujua nini kuhusu hiki?',
    pending: 'Snip imeongezwa. Uliza swali lako kuhusu hiyo.',
    askFollowUp: 'Uliza swali jingine…',
    askAbout: 'Uliza kuhusu hiki…',
    thinking: 'Inafikiri…',
    ocr: 'Model hii haioni picha, inasoma maandishi badala yake…',
    newSnip: 'Snip mpya',
    settings: 'Mipangilio',
    close: 'Funga (Esc)',
    copy: 'Nakili',
    retry: 'Jaribu tena',
    openSettings: 'Fungua mipangilio',
    stop: 'Simamisha',
    send: 'Tuma (Enter)',
    selection: 'Ulichochagua',
    switchLang: 'Switch to English',
    left: (l: WiniLimit, at: string) => `Jumbe ${l.remaining} kati ya ${l.limit} za Wini zimebaki · zinarudi saa ${at}`
  }
}

export function Chat({ id }: { id: string }) {
  const [session, setSession] = useState<Session | null>(null)
  const [image, setImage] = useState<string | null>(null)
  const [images, setImages] = useState<Record<string, string>>({})
  const [lang, setLang] = useState<ChatLang>('en')
  const [streaming, setStreaming] = useState(false)
  const [partial, setPartial] = useState('')
  const [status, setStatus] = useState('thinking')
  const [input, setInput] = useState('')
  const [bigImage, setBigImage] = useState<string | null>(null)
  const [copied, setCopied] = useState<number | null>(null)
  // StudyPal plan: Wini messages left in this window (null when StudyPal isn't answering).
  const [limit, setLimit] = useState<WiniLimit | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const t = TEXT[lang]
  // How long the model has been thinking (until the first words arrive).
  const thinking = streaming && !partial
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    if (!thinking) return
    const start = Date.now()
    setElapsed(0)
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 250)
    return () => clearInterval(timer)
  }, [thinking])

  const reload = async () => {
    const r = await window.wini.chat.get(id)
    if (!r) return
    setSession(r.session)
    setImage(r.image)
    setImages(r.images)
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
      } else if (ev.type === 'limit') {
        setLimit(ev.limit ?? null)
      } else if (ev.type === 'reload') {
        // A new snip or highlight arrived in this chat.
        stick.current = true
        void reload().then(() => inputRef.current?.focus())
      } else if (ev.type === 'done') {
        void reload().then(() => {
          setStreaming(false)
          setPartial('')
          setStatus('thinking')
          inputRef.current?.focus()
        })
      }
    })
    const offS = window.wini.settings.onChanged((s) => setLang(s.chatLang))
    void reload()
    void window.wini.settings.get().then((s) => setLang(s.chatLang))
    void window.wini.studypal.limit().then(setLimit)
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

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [session, partial, streaming])

  const send = (text: string) => {
    const tx = text.trim()
    if (!tx || streaming || !session) return
    const isFirst = !session.messages.some((m) => m.role === 'user')
    setSession({
      ...session,
      pending: undefined,
      messages: [
        ...session.messages,
        { role: 'user', text: tx, hasImage: isFirst && !!image, ...session.pending, at: Date.now() }
      ]
    })
    setInput('')
    setStreaming(true)
    setStatus('thinking')
    setPartial('')
    stick.current = true
    void window.wini.chat.send(id, tx)
  }

  const toggleLang = async () => setLang(await window.wini.chat.setLang(lang === 'en' ? 'sw' : 'en'))

  if (!session) return <div className="chat" />

  const msgs = session.messages
  const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant')
  const lastIsAssistant = msgs.length > 0 && msgs[msgs.length - 1].role === 'assistant'
  // Older chats marked the automatic first message only by its text.
  const isAuto = (m: ChatMessage, i: number) => m.auto || (i === 0 && m.text === 'Explain this.')

  const attachment = (m: { image?: string; quote?: string }) =>
    m.image && images[m.image] ? (
      <img
        className="attach"
        src={images[m.image]}
        alt={t.selection}
        onClick={() => setBigImage(images[m.image!])}
      />
    ) : m.quote ? (
      <div className="quote attach-quote">{m.quote}</div>
    ) : null

  return (
    <div className="chat">
      <div className="titlebar">
        <img className="logo" src={mascot} alt="Wini" draggable={false} />
        <div className="title" title={session.title}>{session.title}</div>
        <button className="lang-btn" title={t.switchLang} onClick={() => void toggleLang()}>
          {lang === 'en' ? 'SW' : 'EN'}
        </button>
        <button className="icon-btn" title={t.newSnip} onClick={() => window.wini.app.snip()}><IconSnip /></button>
        <button className="icon-btn" title={t.settings} onClick={() => window.wini.app.openSettings('providers')}><IconGear /></button>
        <button className="icon-btn close" title={t.close} onClick={() => window.wini.win.close()}><IconClose /></button>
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
              <img src={image} onClick={() => setBigImage(image)} alt={t.selection} />
            ) : (
              <div className="quote">{session.selectedText}</div>
            )}
          </div>
        )}

        {msgs.length === 0 && !streaming && !session.pending && (
          <>
            <div className="empty-hint">{t.emptyHint}</div>
            <div className="chips" style={{ justifyContent: 'center' }}>
              {t.starters.map((s) => (
                <button key={s.label} className="chip" onClick={() => send(s.prompt)}>{s.label}</button>
              ))}
            </div>
          </>
        )}

        {msgs.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className={'msg user' + (isAuto(m, i) ? ' auto' : '')}>
              {attachment(m)}
              <div className="bubble">{m.text}</div>
            </div>
          ) : (
            <div key={i} className={'msg' + (m.error ? ' error' : '') + (m === lastAssistant && !streaming ? ' last' : '')}>
              <Markdown text={m.text} />
              <div className="meta">
                {!m.error && (
                  <button
                    className="icon-btn"
                    title={t.copy}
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
                  <button className="icon-btn" title={t.retry} onClick={() => {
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
                  <button className="btn sm ghost" onClick={() => window.wini.app.openSettings('providers')}>{t.openSettings}</button>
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
              {status === 'ocr' ? t.ocr : t.thinking}
              <span className="elapsed">{elapsed < 60 ? `${elapsed}s` : `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`}</span>
            </div>
          ))}

        {!streaming && lastIsAssistant && !lastAssistant?.error && !session.pending && (
          <div className="chips">
            {t.followUps.map((f) => (
              <button key={f.label} className="chip" onClick={() => send(f.prompt)}>{f.label}</button>
            ))}
          </div>
        )}

        {session.pending && (
          <div className="msg user pending">
            {attachment(session.pending)}
            <div className="pending-hint">{t.pending}</div>
          </div>
        )}
      </div>

      {bigImage && (
        <div className="zoom" onClick={() => setBigImage(null)}>
          <img src={bigImage} alt={t.selection} />
        </div>
      )}

      {limit && (
        <div className={'limit-line' + (limit.remaining <= 2 ? ' low' : '')}>
          {t.left(limit, new Date(limit.resetAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}
        </div>
      )}

      <div className="composer">
        <div className="box">
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            placeholder={msgs.length ? t.askFollowUp : t.askAbout}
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
            <button className="send stop" title={t.stop} onClick={() => void window.wini.chat.stop(id)}><IconStop /></button>
          ) : (
            <button className="send" title={t.send} disabled={!input.trim()} onClick={() => send(input)}><IconSend /></button>
          )}
        </div>
      </div>
    </div>
  )
}
