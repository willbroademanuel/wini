import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import fs from 'node:fs'
import type { ChatMessage, Provider, Session, Settings } from '../shared/types'
import { getKey, sessionImagePath } from './store'

// ---------- Model discovery ----------

const NON_CHAT = /(embed|tts|whisper|moderation|rerank|dall-e|imagen|veo|transcribe|audio|realtime|speech|guard|davinci|babbage|aqa|image-generation|sora)/i

export async function listModels(p: Provider): Promise<string[]> {
  const key = getKey(p.id)
  if (p.keyRequired && !key) throw new Error('Add an API key first.')

  if (p.kind === 'anthropic') {
    const client = new Anthropic({ apiKey: key || 'not-needed', baseURL: p.baseUrl })
    const ids: string[] = []
    for await (const m of client.models.list({ limit: 100 })) ids.push(m.id)
    return ids
  }

  // OpenAI-compatible: plain GET /models (some providers return a bare array).
  const res = await fetch(p.baseUrl.replace(/\/$/, '') + '/models', {
    headers: key ? { Authorization: `Bearer ${key}` } : {}
  })
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${(await res.text()).slice(0, 300)}`)
  const json = (await res.json()) as unknown
  const list = (Array.isArray(json) ? json : ((json as { data?: unknown[] }).data ?? [])) as {
    id: string
    created?: number
  }[]
  return list
    .filter((m) => m && typeof m.id === 'string' && !NON_CHAT.test(m.id))
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0) || a.id.localeCompare(b.id))
    .map((m) => m.id.replace(/^models\//, ''))
}

// ---------- Tutor prompt ----------

export function systemPrompt(s: Settings) {
  const level = s.level === 'auto' ? "Infer the student's level from the material." : `The student is at ${s.level} level.`
  return [
    "You are Wini, a friendly expert tutor that lives on the student's desktop. The student selected part of their screen (usually notes, a textbook, a PDF, slides, code or a diagram) because they want to understand it quickly, without leaving what they are reading.",
    '',
    'How to answer:',
    '- Lead with the direct answer: what the selection means, in plain language, in 2-5 sentences.',
    '- A single word or term: give its meaning in this context, a simple definition, and one short example.',
    '- An equation or formula: say what it expresses, define each symbol, and when it is used.',
    '- A diagram, chart or figure: walk through what it shows and the key takeaway.',
    '- A question or exercise: guide the student through the reasoning step by step, then give the answer.',
    '- Briefly define jargon. Use a small example or analogy when it genuinely helps.',
    '- Keep it short and easy to scan: short paragraphs, bullet points, **bold** key terms. Write math in LaTeX with $...$ or $$...$$.',
    '- Do not repeat the selection back word for word and do not pad. For follow-ups, answer exactly what was asked.',
    '',
    level,
    `Always answer in ${s.language || 'English'}.`,
    s.extraInstructions ? `\nExtra instructions from the student: ${s.extraInstructions}` : ''
  ].join('\n')
}

function userText(m: ChatMessage, session: Session, useOcr: boolean) {
  let t = m.text
  if (m === session.messages[0] && session.selectedText)
    t += `\n\nSelected text:\n"""\n${session.selectedText}\n"""`
  if (m.hasImage && useOcr && m.ocrText)
    t += `\n\n(The screen region was converted to text because this model cannot see images.)\nText in the selection:\n"""\n${m.ocrText}\n"""`
  return t
}

// ---------- Streaming chat ----------

export interface StreamArgs {
  settings: Settings
  provider: Provider
  model: string
  session: Session
  /** Send OCR text instead of the image. */
  useOcr: boolean
  signal: AbortSignal
  onDelta: (text: string) => void
}

export class NoVisionError extends Error {}

export async function streamChat(a: StreamArgs): Promise<void> {
  const { provider: p, session } = a
  const key = getKey(p.id)
  if (p.keyRequired && !key) throw new Error(`No API key set for ${p.name}. Open Settings to add one.`)

  const imgPath = sessionImagePath(session)
  const imgB64 = imgPath && !a.useOcr ? fs.readFileSync(imgPath).toString('base64') : null
  const history = session.messages.filter((m) => !m.error && m.text.trim() !== '')

  if (p.kind === 'anthropic') {
    const client = new Anthropic({ apiKey: key || 'not-needed', baseURL: p.baseUrl })
    const messages: Anthropic.MessageParam[] = history.map((m) => {
      if (m.role === 'user' && m.hasImage && imgB64)
        return {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/png', data: imgB64 } },
            { type: 'text', text: userText(m, session, a.useOcr) }
          ]
        }
      return { role: m.role, content: m.role === 'user' ? userText(m, session, a.useOcr) : m.text }
    })
    const stream = client.messages.stream(
      { model: a.model, max_tokens: 16000, system: systemPrompt(a.settings), messages },
      { signal: a.signal }
    )
    for await (const ev of stream) {
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') a.onDelta(ev.delta.text)
    }
    const final = await stream.finalMessage()
    if (final.stop_reason === 'refusal') a.onDelta('\n\n_The model declined to answer this request._')
    return
  }

  const client = new OpenAI({ apiKey: key || 'not-needed', baseURL: p.baseUrl, dangerouslyAllowBrowser: false })
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: 'system', content: systemPrompt(a.settings) },
    ...history.map((m): OpenAI.Chat.ChatCompletionMessageParam => {
      if (m.role === 'user' && m.hasImage && imgB64)
        return {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: `data:image/png;base64,${imgB64}` } },
            { type: 'text', text: userText(m, session, a.useOcr) }
          ]
        }
      return m.role === 'user'
        ? { role: 'user', content: userText(m, session, a.useOcr) }
        : { role: 'assistant', content: m.text }
    })
  ]

  let got = false
  try {
    const stream = await client.chat.completions.create(
      { model: a.model, messages, stream: true },
      { signal: a.signal }
    )
    for await (const chunk of stream) {
      const d = chunk.choices?.[0]?.delta?.content
      if (d) {
        got = true
        a.onDelta(d)
      }
    }
  } catch (e) {
    // A 4xx before any output while sending an image usually means "no vision".
    const status = (e as { status?: number }).status
    if (!got && imgB64 && status && status >= 400 && status < 500 && status !== 401 && status !== 403 && status !== 429)
      throw new NoVisionError((e as Error).message)
    throw e
  }
}
