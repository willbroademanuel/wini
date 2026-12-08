import { useEffect, useState } from 'react'
import type { Settings as S, StudyPalStatus } from '../../shared/types'
import mascot from './assets/mascot.svg'
import studyPalMark from './assets/studypal-mark.svg'
import { IconCheck, IconKey, IconPlus } from './icons'
import { ERRORS } from './StudyPalDetail'

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function Keys({ combo }: { combo: string }) {
  return (
    <>
      {combo.split('+').map((k, i) => (
        <span key={i}>
          {i > 0 && '+'}
          <span className="kbd">{k}</span>
        </span>
      ))}
    </>
  )
}

/**
 * The home page: StudyPal is the default way in ("Continue with StudyPal"),
 * with "Use my own API key" beside it for people who bring their own (Providers).
 */
export function Home({ settings, save, openProviders }: {
  settings: S
  save: (s: S) => Promise<void>
  openProviders: () => void
}) {
  const sp = settings.providers.find((p) => p.id === 'studypal')
  const signedIn = !!sp?.hasKey
  const usingStudyPal = signedIn && settings.defaultModel?.providerId === 'studypal'
  const ownProvider =
    !usingStudyPal && settings.defaultModel
      ? settings.providers.find((p) => p.id === settings.defaultModel!.providerId)
      : undefined

  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState<StudyPalStatus | null>(null)

  // Placeholders show only while this is in flight, never forever after a failure.
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!signedIn) return setStatus(null)
    setLoading(true)
    void window.wini.studypal
      .status(true)
      .then((r) => r.status && setStatus(r.status))
      .finally(() => setLoading(false))
  }, [signedIn])

  const connect = async () => {
    setError('')
    setWaiting(true)
    const r = await window.wini.studypal.connect()
    setWaiting(false)
    if (r.status) setStatus(r.status)
    else if (r.error) setError(ERRORS[r.error] ?? r.message ?? 'Sign-in failed. Please try again.')
  }

  const ownKeyBtn = (
    <button className="btn lg" onClick={openProviders}>
      <IconKey /> Use my own API key
    </button>
  )
  const limit = status?.limit

  return (
    <main className="page home">
      <section className={'hero' + (usingStudyPal ? ' linked' : '')}>
        <div className="bond" aria-hidden>
          <div className="tile"><img src={mascot} alt="" draggable={false} /></div>
          <div className="wire">
            <div className="knot">{usingStudyPal ? <IconCheck size={18} /> : <IconPlus size={16} />}</div>
          </div>
          <div className="tile sp"><img src={studyPalMark} alt="" draggable={false} /></div>
        </div>

        {usingStudyPal ? (
          <>
            <h1>You’re all set</h1>
            <p className="sub">Wini answers with your StudyPal account{status ? ` · ${status.plan.name} plan` : ''}.</p>
            {status ? (
              <div className="stats">
                <div>
                  <b>{limit?.capped ? `${limit.remaining} of ${limit.limit}` : 'Unlimited'}</b>
                  <span>{limit?.capped ? `Wini messages left · resets ${time(limit.resetAt)}` : 'Wini messages'}</span>
                </div>
                {status.credits && (
                  <div>
                    <b>{status.credits.balance.toLocaleString()}</b>
                    <span>AI credits left</span>
                  </div>
                )}
              </div>
            ) : loading && (
              <div className="stats" aria-busy="true" aria-label="Loading your StudyPal usage">
                {[0, 1].map((i) => (
                  <div key={i}>
                    <span className="skel num" />
                    <span className="skel txt" />
                  </div>
                ))}
              </div>
            )}
            <div className="actions">
              {/* Only when something has run out: messages in this window, or credits. */}
              {status && ((limit?.capped && limit.remaining <= 0) || (status.credits && status.credits.balance <= 0)) && (
                <button
                  className="btn primary lg"
                  onClick={() => window.wini.app.openExternal(status.upgradeUrl || 'https://studypal.watulab.com/pricing')}
                >
                  {limit?.capped && limit.remaining <= 0 ? 'Get more messages' : 'Top up credits'}
                </button>
              )}
              {ownKeyBtn}
            </div>
          </>
        ) : (
          <>
            <h1>Snip anything. Understand everything.</h1>
            <p className="sub">
              Continue with your StudyPal account and start right away. No API key needed: new accounts get the free
              Lite plan with AI credits.
            </p>
            {error && <div className="banner">{error}</div>}
            <div className="actions">
              {waiting ? (
                <>
                  <button className="btn primary lg" disabled>Waiting for you in the browser…</button>
                  <button className="btn ghost lg" onClick={() => void window.wini.studypal.cancel()}>Cancel</button>
                </>
              ) : (
                <>
                  {signedIn ? (
                    <button
                      className="btn primary lg"
                      onClick={() => void save({ ...settings, defaultModel: { providerId: 'studypal', model: 'StudyPal' } })}
                    >
                      <img src={studyPalMark} alt="" className="btn-mark" /> Switch to StudyPal
                    </button>
                  ) : (
                    <button className="btn primary lg" onClick={() => void connect()}>
                      <img src={studyPalMark} alt="" className="btn-mark" /> Continue with StudyPal
                    </button>
                  )}
                  {ownKeyBtn}
                </>
              )}
            </div>
            <p className="fine">
              {ownProvider
                ? `Right now Wini answers with your own key: ${ownProvider.name} · ${settings.defaultModel!.model}.`
                : 'Your browser opens StudyPal. Sign in or create a free account, then press Allow. Your password never goes into Wini.'}
            </p>
          </>
        )}
      </section>

      <section className="how">
        <div className="step">
          <span className="n">1</span>
          <div><b>Snip</b><p>Press <Keys combo={settings.hotkeySnip} /> and drag a box around anything on screen.</p></div>
        </div>
        <div className="step">
          <span className="n">2</span>
          <div><b>Or highlight text</b><p>Select text in any app and press <Keys combo={settings.hotkeyText} />.</p></div>
        </div>
        <div className="step">
          <span className="n">3</span>
          <div><b>Keep asking</b><p>Ask follow-ups, or tap Simpler, Example or Quiz me.</p></div>
        </div>
      </section>
    </main>
  )
}
