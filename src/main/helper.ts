import { app } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import path from 'node:path'
import readline from 'node:readline'

type Pending = { resolve: (v: { text?: string }) => void; reject: (e: Error) => void }

let proc: ChildProcessWithoutNullStreams | null = null
let ready: Promise<void> | null = null
let nextId = 1
const pending = new Map<number, Pending>()
let escListener: (() => void) | null = null

function scriptPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'helper.ps1')
    : path.join(app.getAppPath(), 'resources', 'helper.ps1')
}

/** Starts the PowerShell helper once and keeps it warm. */
export function startHelper(): Promise<void> {
  if (ready) return ready
  ready = new Promise((resolve, reject) => {
    proc = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath()],
      { windowsHide: true }
    )
    const rl = readline.createInterface({ input: proc.stdout })
    rl.on('line', (line) => {
      let msg: { ready?: boolean; event?: string; id?: number; ok?: boolean; text?: string; error?: string }
      try {
        msg = JSON.parse(line.replace(/^﻿/, ''))
      } catch {
        return
      }
      if (msg.ready) return resolve()
      if (msg.event === 'esc') return escListener?.()
      const p = msg.id != null ? pending.get(msg.id) : undefined
      if (!p) return
      pending.delete(msg.id!)
      if (msg.ok) p.resolve({ text: msg.text })
      else p.reject(new Error(msg.error || 'helper error'))
    })
    proc.stderr.on('data', (d) => console.error('[helper]', String(d)))
    proc.on('exit', () => {
      for (const p of pending.values()) p.reject(new Error('helper exited'))
      pending.clear()
      proc = null
      ready = null
      reject(new Error('helper exited'))
    })
  })
  return ready
}

async function call(op: string, extra: Record<string, unknown> = {}, timeoutMs = 20000) {
  await startHelper()
  const id = nextId++
  return new Promise<{ text?: string }>((resolve, reject) => {
    const t = setTimeout(() => {
      pending.delete(id)
      reject(new Error(`${op} timed out`))
    }, timeoutMs)
    pending.set(id, {
      resolve: (v) => (clearTimeout(t), resolve(v)),
      reject: (e) => (clearTimeout(t), reject(e))
    })
    proc!.stdin.write(JSON.stringify({ id, op, ...extra }) + '\n')
  })
}

export const pressCopy = () => call('copy', {}, 3000)
export const ocrImage = async (file: string) => (await call('ocr', { path: file })).text ?? ''

/** Reports Esc pressed in any app while on. Used to close the chat window from anywhere. */
export function watchEsc(on: boolean, listener?: () => void) {
  if (listener) escListener = listener
  call('escwatch', { on }, 5000).catch(() => {})
}

export function stopHelper() {
  proc?.kill()
}
