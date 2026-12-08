// Renders the Wini mascot (src/renderer/src/assets/mascot.svg) into the app and tray icons.
// icon.ico holds every size Windows asks for (16-256 px, including the 125-250% scaled ones),
// each drawn from the vector art, so the taskbar, tray and shortcuts never get a resized bitmap.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const svg = fs.readFileSync(path.join(root, 'src/renderer/src/assets/mascot.svg'), 'utf8')
const out = path.join(root, 'resources')

const render = (size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng()

// ICO with PNG-compressed entries (supported since Windows Vista).
function ico(sizes) {
  const pngs = sizes.map(render)
  const head = Buffer.alloc(6 + 16 * sizes.length)
  head.writeUInt16LE(0, 0)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(sizes.length, 4)
  let offset = head.length
  sizes.forEach((s, i) => {
    const e = 6 + 16 * i
    head[e] = s >= 256 ? 0 : s
    head[e + 1] = s >= 256 ? 0 : s
    head.writeUInt16LE(1, e + 4)
    head.writeUInt16LE(32, e + 6)
    head.writeUInt32LE(pngs[i].length, e + 8)
    head.writeUInt32LE(offset, e + 12)
    offset += pngs[i].length
  })
  return Buffer.concat([head, ...pngs])
}

fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, 'icon.png'), render(256))
fs.writeFileSync(path.join(out, 'icon.ico'), ico([16, 20, 24, 28, 32, 40, 48, 56, 64, 72, 96, 128, 256]))
console.log('icons written to', out)
