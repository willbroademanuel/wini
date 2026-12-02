export type ProviderKind = 'anthropic' | 'openai'

export interface Provider {
  id: string
  name: string
  kind: ProviderKind
  baseUrl: string
  /** Local servers (Ollama, LM Studio) don't need a key. */
  keyRequired: boolean
  enabled: boolean
  hasKey: boolean
  models: string[]
  /** Models shown in the chat window's model picker. */
  favorites: string[]
  modelsFetchedAt?: number
  preset: boolean
  keyUrl?: string
}

export interface ModelRef {
  providerId: string
  model: string
}

export interface Settings {
  hotkeySnip: string
  hotkeyText: string
  launchAtStartup: boolean
  autoExplain: boolean
  theme: 'system' | 'light' | 'dark'
  level: 'auto' | 'high school' | 'university' | 'expert'
  language: string
  extraInstructions: string
  defaultModel: ModelRef | null
  providers: Provider[]
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  /** True when the snipped image is attached to this message. */
  hasImage?: boolean
  /** Text read from the image by OCR, used when a model can't see images. */
  ocrText?: string
  error?: boolean
  model?: string
  at: number
}

export interface Session {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  source: 'snip' | 'text'
  image: string | null
  /** Text the user highlighted (text mode). */
  selectedText?: string
  /** Set after a model couldn't read the image; sends OCR text instead. */
  useOcr?: boolean
  model: ModelRef | null
  messages: ChatMessage[]
}

export interface SessionSummary {
  id: string
  title: string
  updatedAt: number
  source: 'snip' | 'text'
  messageCount: number
}

export interface ChatEvent {
  sessionId: string
  type: 'delta' | 'done' | 'error' | 'status'
  text?: string
}
