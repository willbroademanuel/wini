// Renders the Wini mascot (src/renderer/src/assets/mascot.svg) into the app and tray icons.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const svg = fs.readFileSync(path.join(root, 'src/renderer/src/assets/mascot.svg'), 'utf8')
const out = path.join(root, 'resources')

const render = (size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng()

fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, 'icon.png'), render(256))
fs.writeFileSync(path.join(out, 'tray.png'), render(16))
fs.writeFileSync(path.join(out, 'tray@2x.png'), render(32))
console.log('icons written to', out)
