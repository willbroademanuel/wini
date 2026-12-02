import mascotSvg from '../renderer/src/assets/mascot.svg?raw'
import studyPalSvg from './assets/studypal-mark.svg?raw'

// The page the browser shows after "Connect Wini". Wini serves it from its own
// one-shot listener on 127.0.0.1, so everything is inline: no fonts, scripts
// or images from the internet. SVGs go in as data URIs so their ids cannot clash.

const dataUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** hotkey: the user's snip shortcut, e.g. "Alt+Shift+S". */
export function connectPage(connected: boolean, hotkey: string): string {
  const keys = hotkey.split('+').map((k) => `<kbd>${esc(k)}</kbd>`).join('+')
  const title = connected ? 'You’re connected' : 'Nothing was connected'
  const lead = connected
    ? 'Wini is now signed in with your StudyPal account. Snip anything on your screen and Wini will explain it.'
    : 'The sign-in was cancelled or expired, so Wini is not connected. You can try again from Settings in Wini.'
  const hint = connected
    ? 'You can close this tab and go back to Wini.'
    : 'You can close this tab.'

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${connected ? 'Wini is connected' : 'Wini'} · StudyPal</title>
<link rel="icon" href="${dataUri(mascotSvg)}">
<style>
  :root {
    --ink: #241b3a; --soft: #5f5677; --mute: #8c84a3;
    --violet: #6b5cf0; --coral: #e05d3c; --ok: #1f9d6b;
    --font: 'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif;
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    font-family: var(--font); color: var(--ink);
    display: grid; place-items: center; padding: 24px; overflow: hidden;
    background:
      radial-gradient(60vmax 60vmax at 12% 8%, #ffe3d6 0%, transparent 60%),
      radial-gradient(55vmax 55vmax at 92% 18%, #e4e0ff 0%, transparent 60%),
      radial-gradient(60vmax 60vmax at 50% 110%, #fff1e2 0%, transparent 60%),
      #fbf8ff;
  }
  /* Soft floating shapes behind the card */
  .blob { position: fixed; border-radius: 50%; filter: blur(2px); opacity: .55; animation: drift 14s ease-in-out infinite; }
  .b1 { width: 180px; height: 180px; left: 8%; bottom: 10%; background: linear-gradient(135deg, #ffb59c, #ff8f73); animation-delay: -3s; }
  .b2 { width: 120px; height: 120px; right: 10%; top: 14%; background: linear-gradient(135deg, #b9b1ff, #7d70f2); }
  .b3 { width: 70px; height: 70px; right: 22%; bottom: 16%; background: linear-gradient(135deg, #ffd88a, #ffb347); animation-delay: -7s; }
  @keyframes drift { 0%,100% { transform: translate(0,0) } 50% { transform: translate(14px,-18px) } }

  .card {
    position: relative; width: min(500px, 100%); text-align: center;
    padding: 40px 36px 28px; border-radius: 28px;
    background: rgba(255,255,255,.8); backdrop-filter: blur(18px);
    border: 1px solid rgba(255,255,255,.9);
    box-shadow: 0 30px 80px -30px rgba(76,52,160,.35), 0 2px 6px rgba(36,27,58,.05);
    animation: rise .7s cubic-bezier(.2,.8,.2,1) both;
  }
  @keyframes rise { from { opacity: 0; transform: translateY(18px) scale(.98) } to { opacity: 1; transform: none } }

  /* The connection: Wini and StudyPal joined by a live line, a check where they meet */
  .bond { display: flex; align-items: center; justify-content: center; margin: 4px 0 26px; }
  .app { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 120px; }
  .app span { font-size: 13px; font-weight: 600; color: var(--soft); }
  .tile {
    width: 96px; height: 96px; border-radius: 28px; overflow: hidden; display: grid; place-items: center;
    background: #fff; box-shadow: 0 16px 34px -14px rgba(76,52,160,.5), 0 0 0 5px #fff;
  }
  .tile img { width: 100%; height: 100%; display: block; }
  .tile.sp { background: #fff6f2; box-shadow: 0 16px 34px -14px rgba(224,93,60,.5), 0 0 0 5px #fff; }
  .tile.sp img { width: 62%; height: 62%; }
  .left .tile { animation: inL .7s .15s cubic-bezier(.2,.8,.2,1) both; }
  .right .tile { animation: inR .7s .15s cubic-bezier(.2,.8,.2,1) both; }
  @keyframes inL { from { opacity: 0; transform: translateX(-26px) } to { opacity: 1; transform: none } }
  @keyframes inR { from { opacity: 0; transform: translateX(26px) } to { opacity: 1; transform: none } }

  .wire { position: relative; width: 120px; height: 96px; margin-bottom: 23px; display: grid; place-items: center; }
  .wire::before {
    content: ''; position: absolute; left: -6px; right: -6px; top: 50%; height: 4px; margin-top: -2px; border-radius: 4px;
    background: linear-gradient(90deg, var(--violet), var(--coral));
    transform-origin: left; animation: draw .6s .55s ease-out both;
  }
  .wire::after {
    content: ''; position: absolute; left: -6px; right: -6px; top: 50%; height: 4px; margin-top: -2px; border-radius: 4px;
    background: linear-gradient(90deg, transparent 0 40%, rgba(255,255,255,.95) 50%, transparent 60% 100%) 0 0 / 200% 100%;
    animation: flow 1.8s 1.2s linear infinite; opacity: 0;
  }
  @keyframes draw { from { transform: scaleX(0) } to { transform: scaleX(1) } }
  @keyframes flow { 0% { opacity: 1; background-position: 100% 0 } 100% { opacity: 1; background-position: -100% 0 } }
  .wire.broken::before { background: repeating-linear-gradient(90deg, #cfc8e3 0 8px, transparent 8px 14px); }
  .wire.broken::after { display: none; }

  .knot {
    position: relative; z-index: 1; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; color: #fff;
    background: var(--ok); box-shadow: 0 0 0 6px #fff, 0 10px 24px -6px rgba(31,157,107,.6);
    animation: pop .5s 1.05s cubic-bezier(.3,1.6,.5,1) both;
  }
  .knot.off { background: #a59cbd; box-shadow: 0 0 0 6px #fff; }
  .knot::after { content: ''; position: absolute; inset: 0; border-radius: 50%; border: 2px solid var(--ok); animation: ring 2.4s 1.4s ease-out infinite; opacity: 0; }
  .knot.off::after { display: none; }
  @keyframes pop { from { transform: scale(0) } to { transform: scale(1) } }
  @keyframes ring { 0% { opacity: .7; transform: scale(1) } 100% { opacity: 0; transform: scale(2.1) } }

  .sparkle { position: absolute; color: #ffb347; animation: twinkle 2.6s ease-in-out infinite; }
  .s1 { left: 18%; top: 22px; font-size: 16px; }
  .s2 { right: 17%; top: 14px; font-size: 12px; color: #8b85ff; animation-delay: -1.2s; }
  .s3 { left: 50%; top: 18px; font-size: 10px; color: #ff8f73; animation-delay: -.6s; }
  @keyframes twinkle { 0%,100% { opacity: .25; transform: scale(.8) } 50% { opacity: 1; transform: scale(1.1) } }

  h1 { font-size: 28px; font-weight: 700; letter-spacing: -.02em; margin: 6px 0 10px; }
  .lead { font-size: 15.5px; line-height: 1.55; color: var(--soft); margin: 0 auto 22px; max-width: 360px; }
  .hint {
    display: inline-flex; align-items: center; gap: 8px; font-size: 13.5px; color: var(--ink);
    padding: 9px 16px; border-radius: 999px; background: #f3f0ff; border: 1px solid #e6e1ff;
  }
  .keys { margin-top: 14px; font-size: 13px; color: var(--soft); }
  .keys kbd { font: 600 11.5px var(--font); padding: 2px 6px; border-radius: 6px; background: #fff; border: 1px solid #ddd7f7; }

  .foot { margin-top: 24px; font-size: 11.5px; color: var(--mute); letter-spacing: .02em; }

  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; } }
</style>
</head>
<body>
  <div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div>
  <main class="card">
    ${connected ? '<span class="sparkle s1">✦</span><span class="sparkle s2">✦</span><span class="sparkle s3">✦</span>' : ''}
    <div class="bond" role="img" aria-label="${connected ? 'Wini is connected to StudyPal' : 'Wini is not connected to StudyPal'}">
      <div class="app left"><div class="tile"><img src="${dataUri(mascotSvg)}" alt=""></div><span>Wini</span></div>
      <div class="wire${connected ? '' : ' broken'}"><div class="knot${connected ? '' : ' off'}">${
        connected
          ? '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
          : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg>'
      }</div></div>
      <div class="app right"><div class="tile sp"><img src="${dataUri(studyPalSvg)}" alt=""></div><span>StudyPal</span></div>
    </div>
    <h1>${title}</h1>
    <p class="lead">${lead}</p>
    <div class="hint">${hint}</div>
    ${connected && hotkey ? `<div class="keys">Snip anything with ${keys}</div>` : ''}
    <div class="foot">Wini by WatuLab Digital</div>
  </main>
</body>
</html>`
}
