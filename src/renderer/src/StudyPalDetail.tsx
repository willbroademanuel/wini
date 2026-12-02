import { useEffect, useState } from 'react'
import type { Settings as S, StudyPalStatus } from '../../shared/types'
import mascot from './assets/mascot.svg'

export const ERRORS: Record<string, string> = {
  CANCELLED: 'Sign-in was cancelled.',
  INVALID_CODE: 'That sign-in link expired. Please try again.',
  ACCOUNT_SUSPENDED: 'This StudyPal account is suspended.',
  ACCOUNT_PENDING_DELETION: 'This StudyPal account is waiting to be deleted. Restore it on StudyPal first.',
  OFFLINE: "Couldn't reach StudyPal. Check your internet connection."
}

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/** "Sign in with StudyPal": no API key, StudyPal's model and limits (StudyPal ADR-0022). */
export function StudyPalDetail({ settings, save }: { settings: S; save: (s: S) => Promise<void> }) {
  const p = settings.providers.find((x) => x.id === 'studypal')!
  const [state, setState] = useState<'idle' | 'waiting'>('idle')
  const [error, setError] = useState('')
  const [status, setStatus] = useState<StudyPalStatus | null>(null)
  const isDefault = settings.defaultModel?.providerId === 'studypal'

  useEffect(() => {
    if (!p.hasKey) return setStatus(null)
    void window.wini.studypal.status(true).then((r) => {
      if (r.status) setStatus(r.status)
      else if (r.error && r.error !== 'NOT_CONNECTED') setError(ERRORS[r.error] ?? r.message ?? '')
    })
  }, [p.hasKey])

  const connect = async () => {
    setError('')
    setState('waiting')
    const r = await window.wini.studypal.connect()
    setState('idle')
    if (r.status) setStatus(r.status)
    else if (r.error) setError(ERRORS[r.error] ?? r.message ?? 'Sign-in failed. Please try again.')
  }

  const open = (url: string) => window.wini.app.openExternal(url)

  if (!p.hasKey)
    return (
      <div className="card pdetail sp">
        <div className="sp-hero">
          <img src={mascot} alt="" className="sp-face" draggable={false} />
          <div>
            <h2>Sign in with StudyPal</h2>
            <p className="muted">The easy way: no API key. Wini uses your StudyPal account and its AI credits.</p>
          </div>
        </div>
        <ul className="sp-points">
          <li>Free StudyPal accounts start on the Lite plan with free AI credits.</li>
          <li>Your plan includes a number of Wini messages every few hours. Upgrade on StudyPal for more.</li>
          <li>Snips go through StudyPal only to get your answer. StudyPal does not keep your chats.</li>
        </ul>
        {error && <div className="banner">{error}</div>}
        {state === 'waiting' ? (
          <div className="inline">
            <button className="btn primary" disabled>Waiting for you in the browser…</button>
            <button className="btn ghost" onClick={() => void window.wini.studypal.cancel()}>Cancel</button>
          </div>
        ) : (
          <button className="btn primary" onClick={() => void connect()}>Sign in with StudyPal</button>
        )}
        <div className="hint" style={{ marginTop: 10 }}>
          Your browser opens StudyPal. Sign in (or create a free account) and press <b>Allow</b>. Your password never goes into Wini.
        </div>
      </div>
    )

  const limit = status?.limit
  return (
    <div className="card pdetail sp">
      <div className="sp-hero">
        <img src={mascot} alt="" className="sp-face" draggable={false} />
        <div>
          <h2>StudyPal</h2>
          <p className="muted">{status ? `Connected · ${status.plan.name} plan` : 'Connected'}</p>
        </div>
      </div>

      {status ? (
        <div className="sp-stats">
          <div>
            <b>{limit?.capped ? `${limit.remaining} of ${limit.limit}` : 'Unlimited'}</b>
            <span>{limit?.capped ? `Wini messages left · resets ${time(limit.resetAt)}` : 'Wini messages on your plan'}</span>
          </div>
          {status.credits && (
            <div>
              <b>{status.credits.balance.toLocaleString()}</b>
              <span>AI credits left</span>
            </div>
          )}
        </div>
      ) : (
        !error && (
          <div className="sp-stats" aria-busy="true" aria-label="Loading your StudyPal usage">
            {[0, 1].map((i) => (
              <div key={i}>
                <span className="skel num" />
                <span className="skel txt" />
              </div>
            ))}
          </div>
        )
      )}
      {error && <div className="banner">{error}</div>}

      {!isDefault && (
        <div className="banner info" style={{ marginTop: 14 }}>
          Another model answers your snips right now.
          <button className="btn sm" style={{ marginLeft: 'auto' }}
            onClick={() => void save({ ...settings, defaultModel: { providerId: 'studypal', model: 'StudyPal' } })}>
            Use StudyPal
          </button>
        </div>
      )}

      <div className="inline" style={{ marginTop: 16 }}>
        <button className="btn primary" onClick={() => open(status?.upgradeUrl ?? 'https://studypal.watulab.com/pricing')}>Upgrade or top up</button>
        <button className="btn" onClick={() => void window.wini.studypal.status(true).then((r) => r.status && setStatus(r.status))}>Refresh</button>
        <button className="btn ghost danger" style={{ marginLeft: 'auto' }} onClick={() => void window.wini.studypal.disconnect()}>Sign out</button>
      </div>
    </div>
  )
}
