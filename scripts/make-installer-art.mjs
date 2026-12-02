// Renders the installer artwork into resources/installer/art/*.bmp (NSIS only takes BMP).
//   side-hello: welcome page. Wini, eyes open, happy to meet you.
//   side-shy:   finish page. Eyes squeezed shut in a shy smile.
//   side-bye:   uninstaller. The pleading face: big wet eyes, hoping you stay.
//   header:     top-right of the inner pages. WatuLab Digital only, so no page shows Wini twice.
// NSIS stretches bitmaps with nearest-neighbour scaling, which looks pixelated on scaled displays.
// So every image is rendered at each common Windows scale, and installer.nsh loads the one that
// matches the control's real pixel size.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'resources/installer')
const out = path.join(dir, 'art')
const watulab = `data:image/png;base64,${fs.readFileSync(path.join(dir, 'watulab.png')).toString('base64')}`
const font = `font-family="Segoe UI"`
const svgUri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`

// Display scales: 100, 125, 150, 175, 200, 250 %. Keep in sync with installer.nsh.
export const SCALES = [1, 1.25, 1.5, 1.75, 2, 2.5]

// ---- Wini (head and shoulders, like the app icon; no hands) --------------------------------------------------------------
const INK = '#2a1d3d'
const head = ({ tilt = 0, face }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 292">
  <defs>
    <linearGradient id="hair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3166"/><stop offset="1" stop-color="#2e1f45"/></linearGradient>
    <linearGradient id="iris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1d3d"/><stop offset="0.55" stop-color="#4b2f7a"/><stop offset="1" stop-color="#9b7bff"/></linearGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0.82" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="292"><rect width="256" height="292" fill="url(#fade)"/></mask>
    <linearGradient id="tear" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6f6ff"/><stop offset="1" stop-color="#8fd0ff"/></linearGradient>
  </defs>
  <g mask="url(#m)">
  <path d="M40 150 C34 74 82 34 128 34 C174 34 222 74 216 150 C214 196 206 240 200 292 L56 292 C50 240 42 196 40 150 Z" fill="url(#hair)"/>
  <path d="M62 292 C64 236 94 212 128 212 C162 212 192 236 194 292 Z" fill="#fff4ea"/>
  <path d="M112 212 L128 232 L144 212 Z" fill="#ff8fab"/>
  <g transform="rotate(${tilt} 128 140)">
    <ellipse cx="128" cy="146" rx="68" ry="64" fill="#ffe4d4"/>
    <path d="M62 112 C50 150 52 186 66 214 C74 190 76 160 80 128 Z" fill="url(#hair)"/>
    <path d="M194 112 C206 150 204 186 190 214 C182 190 180 160 176 128 Z" fill="url(#hair)"/>
    <path d="M58 134 C52 78 92 46 128 46 C164 46 204 78 198 134 Q190 108 168 96 Q168 116 158 126 Q152 106 138 96 Q136 114 122 122 Q120 106 110 96 Q104 112 88 120 Q90 108 96 98 Q72 108 58 134 Z" fill="url(#hair)"/>
    <path d="M92 66 C104 58 118 55 130 56" stroke="#fff" stroke-opacity="0.35" stroke-width="5" stroke-linecap="round" fill="none"/>
    ${face}
    <path transform="translate(178 74) rotate(14)" d="M0 -17 L5 -6 L17 -5 L8 3 L11 15 L0 9 L-11 15 L-8 3 L-17 -5 L-5 -6 Z" fill="#ffd36e" stroke="#f4a93b" stroke-width="2.5" stroke-linejoin="round"/>
  </g>
  </g>
</svg>`

// Blush sits on the cheeks, inside the face and clear of the side locks.
const blush = (o) => `<ellipse cx="97" cy="185" rx="12" ry="7" fill="#ff8fab" opacity="${o}"/><ellipse cx="159" cy="185" rx="12" ry="7" fill="#ff8fab" opacity="${o}"/>`
const line = (d, w = 5) => `<path d="${d}" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`

const hello = head({
  face: `
    <ellipse cx="100" cy="158" rx="15" ry="19" fill="url(#iris)"/><ellipse cx="156" cy="158" rx="15" ry="19" fill="url(#iris)"/>
    <circle cx="94" cy="150" r="6.5" fill="#fff"/><circle cx="150" cy="150" r="6.5" fill="#fff"/>
    <circle cx="106" cy="167" r="3" fill="#fff"/><circle cx="162" cy="167" r="3" fill="#fff"/>
    ${line('M116 152 Q115 138 100 138 Q87 138 84 148 L78 143')}${line('M140 152 Q141 138 156 138 Q169 138 172 148 L178 143')}
    ${blush(0.55)}
    <path d="M118 186 Q128 198 138 186 Q128 192 118 186 Z" fill="#d9546f" stroke="#c2405c" stroke-width="3" stroke-linejoin="round"/>`
})

const shy = head({
  tilt: -6,
  face: `
    ${line('M86 162 Q100 144 114 160 M86 162 L79 158', 5.5)}${line('M142 160 Q156 144 170 162 M170 162 L177 158', 5.5)}
    ${blush(0.8)}
    <path d="M93 181 l-3 7 M99 181 l-3 7 M105 181 l-3 7 M155 181 l-3 7 M161 181 l-3 7 M167 181 l-3 7" stroke="#e0607e" stroke-width="2" stroke-linecap="round"/>
    <path d="M120 186 Q128 198 136 186 Q128 189 120 186 Z" fill="#d9546f" stroke="#c2405c" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M124 191 Q128 194.5 132 191 Q128 189.5 124 191 Z" fill="#ff9bb0"/>`
})

// The pleading face: big open eyes brimming with tears that don't fall, worried brows, a tiny pout.
const pleadingEye = (cx) => `
    <ellipse cx="${cx}" cy="160" rx="18" ry="22" fill="url(#iris)"/>
    <path d="M${cx - 15} 168 Q${cx} 184 ${cx + 15} 168 Q${cx} 177 ${cx - 15} 168 Z" fill="#bfe6ff" opacity="0.75"/>
    <circle cx="${cx - 6}" cy="150" r="7.5" fill="#fff"/>
    <circle cx="${cx + 7}" cy="157" r="3.6" fill="#fff"/>
    <circle cx="${cx - 8}" cy="167" r="2.6" fill="#fff"/>
    <circle cx="${cx + 6}" cy="171" r="2" fill="#fff" opacity="0.9"/>
    <path d="M${cx - 13} 180 Q${cx} 186 ${cx + 13} 180" stroke="#fff" stroke-opacity="0.85" stroke-width="2.2" stroke-linecap="round" fill="none"/>`
const bye = head({
  tilt: 4,
  face: `
    <path d="M86 140 Q98 136 110 129 M146 129 Q158 136 170 140" stroke="#3a2752" stroke-width="3.2" stroke-linecap="round" fill="none"/>
    ${pleadingEye(100)}${pleadingEye(156)}
    ${line('M118 154 Q117 138 100 137 Q86 137 82 147 L77 143')}${line('M138 154 Q139 138 156 137 Q170 137 174 147 L179 143')}
    ${blush(0.6)}
    <path d="M122 193 Q128 188 134 193" stroke="#c2405c" stroke-width="3.2" stroke-linecap="round" fill="none"/>`
})

// ---- Sidebar (164 x 314) --------------------------------------------------------
const sparkle = (x, y, s, o = 0.9) =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -10 Q1.2 -1.2 10 0 Q1.2 1.2 0 10 Q-1.2 1.2 -10 0 Q-1.2 -1.2 0 -10 Z" fill="#fff" opacity="${o}"/>`
const heart = (x, y, s, o = 1) =>
  `<path transform="translate(${x} ${y}) rotate(14) scale(${s})" d="M0 6 C-10 -2 -10 -12 -3 -12 C0 -12 0 -9 0 -8 C0 -9 0 -12 3 -12 C10 -12 10 -2 0 6 Z" fill="#ffc2d1" opacity="${o}"/>`

const sidebar = ({ stops, wini, extras }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 164 314">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="${stops[0]}"/><stop offset="0.6" stop-color="${stops[1]}"/><stop offset="1" stop-color="${stops[2]}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.34"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <clipPath id="c"><rect width="164" height="314"/></clipPath>
    <clipPath id="tile"><rect x="18" y="274" width="24" height="24" rx="6"/></clipPath>
  </defs>
  <g clip-path="url(#c)">
    <rect width="164" height="314" fill="url(#bg)"/>
    ${Array.from({ length: 22 }, (_, i) => `<path d="M0 ${18 + i * 14} H164" stroke="#fff" stroke-opacity="0.07" stroke-width="0.8"/>`).join('')}
    <path d="M20 0 V314" stroke="#ff8fab" stroke-opacity="0.22" stroke-width="1"/>
    <circle cx="82" cy="128" r="80" fill="url(#glow)"/>
    ${extras}
    <image href="${svgUri(wini)}" x="14" y="58" width="136" height="155"/>
    <path d="M18 262 H146" stroke="#fff" stroke-opacity="0.22" stroke-width="0.8"/>
    <image href="${watulab}" x="18" y="274" width="24" height="24" clip-path="url(#tile)"/>
    <text x="49" y="284.5" ${font} font-size="6.4" letter-spacing="0.6" fill="#fff" fill-opacity="0.72">A PRODUCT OF</text>
    <text x="49" y="295" ${font} font-size="9.6" font-weight="700" fill="#fff">WatuLab Digital</text>
  </g>
</svg>`

const purple = ['#9d97ff', '#6c62e6', '#4b40c4']
const sides = {
  hello: sidebar({
    stops: purple,
    wini: hello,
    extras: sparkle(30, 52, 0.75) + sparkle(136, 40, 0.55, 0.8) + sparkle(142, 214, 0.4, 0.7) + sparkle(24, 222, 0.35, 0.6)
  }),
  shy: sidebar({
    stops: purple,
    wini: shy,
    extras: sparkle(30, 52, 0.6) + sparkle(140, 220, 0.4, 0.7) + sparkle(22, 214, 0.3, 0.6) +
      heart(132, 60, 0.55) + heart(144, 38, 0.38, 0.75)
  }),
  // The same purple at dusk, hearts drifting up.
  bye: sidebar({
    stops: ['#7d77d9', '#4f4699', '#2a2457'],
    wini: bye,
    extras: sparkle(140, 30, 0.35, 0.6) + sparkle(140, 220, 0.3, 0.5) +
      heart(30, 70, 0.5) + heart(40, 46, 0.36, 0.7) + heart(26, 26, 0.26, 0.45)
  })
}

// ---- Header (150 x 57, white) ------------------------------------------------
const header = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 57">
  <rect width="150" height="57" fill="#fff"/>
  <clipPath id="tile"><rect x="104" y="12.5" width="32" height="32" rx="8"/></clipPath>
  <image href="${watulab}" x="104" y="12.5" width="32" height="32" clip-path="url(#tile)"/>
  <text x="96" y="27" text-anchor="end" ${font} font-size="11" font-weight="700" fill="#16131f">WatuLab</text>
  <text x="96" y="38.5" text-anchor="end" ${font} font-size="6.6" letter-spacing="1.4" fill="#6b6680">DIGITAL</text>
</svg>`

// 24-bit bottom-up BMP from resvg's RGBA pixels, flattened onto white.
function render(svg, width) {
  const img = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { loadSystemFonts: true, defaultFontFamily: 'Segoe UI' }
  }).render()
  const { width: w, height: h, pixels } = img
  const row = Math.ceil((w * 3) / 4) * 4
  const buf = Buffer.alloc(54 + row * h)
  buf.write('BM', 0)
  buf.writeUInt32LE(buf.length, 2)
  buf.writeUInt32LE(54, 10)
  buf.writeUInt32LE(40, 14)
  buf.writeInt32LE(w, 18)
  buf.writeInt32LE(h, 22)
  buf.writeUInt16LE(1, 26)
  buf.writeUInt16LE(24, 28)
  buf.writeUInt32LE(row * h, 34)
  buf.writeInt32LE(3780, 38)
  buf.writeInt32LE(3780, 42)
  for (let y = 0; y < h; y++) {
    const o = 54 + (h - 1 - y) * row
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const a = pixels[i + 3] / 255
      const blend = (c) => Math.round(c * a + 255 * (1 - a))
      buf[o + x * 3] = blend(pixels[i + 2])
      buf[o + x * 3 + 1] = blend(pixels[i + 1])
      buf[o + x * 3 + 2] = blend(pixels[i])
    }
  }
  return { bmp: buf, png: img.asPng() }
}

fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })
const preview = process.argv.includes('--preview') ? (process.env.PREVIEW_DIR ?? out) : null
const jobs = [...Object.entries(sides).map(([k, svg]) => [`side-${k}`, svg, 164]), ['header', header, 150]]
for (const [name, svg, base] of jobs) {
  for (const s of SCALES) {
    const w = Math.round(base * s)
    const { bmp, png } = render(svg, w)
    fs.writeFileSync(path.join(out, `${name}-${w}.bmp`), bmp)
    if (preview && s === 1.75) fs.writeFileSync(path.join(preview, `${name}.png`), png)
  }
}
console.log('installer art written to', out)
