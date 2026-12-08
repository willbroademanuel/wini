/** 'studypal': signed in with a StudyPal account instead of an API key. */
export type ProviderKind = 'anthropic' | 'openai' | 'studypal'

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
  /** Language of the chat window and its answers, switched with the SW/EN button. */
  chatLang: ChatLang
}

export type ChatLang = 'en' | 'sw'

/** A snip or highlighted text sent with a message. */
export interface Attachment {
  /** Image file name in the sessions folder. */
  image?: string
  /** Highlighted text. */
  quote?: string
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  /** True when the session's first snip (Session.image) belongs to this message. */
  hasImage?: boolean
  /** A later snip or highlight sent into this chat. */
  image?: string
  quote?: string
  /** Sent automatically ("Explain this."); shown as a small pill. */
  auto?: boolean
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
  /** A snip waiting for the user to type a question (when auto-explain is off). */
  pending?: Attachment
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

/** Wini messages left on the student's StudyPal plan in the current window. */
export interface WiniLimit {
  capped: true
  limit: number
  used: number
  remaining: number
  windowHours: number
  resetAt: string
}

export interface StudyPalStatus {
  plan: { key: string; name: string }
  limit: WiniLimit | { capped: false }
  credits: { balance: number; dailyResetAt: string } | null
  upgradeUrl: string
}

export interface ChatEvent {
  sessionId: string
  /** reload: the chat changed (a new snip arrived); fetch it again. */
  type: 'delta' | 'done' | 'error' | 'status' | 'reload' | 'limit'
  text?: string
  /** type 'limit': StudyPal messages left (null: not using StudyPal, or no cap). */
  limit?: WiniLimit | null
}
