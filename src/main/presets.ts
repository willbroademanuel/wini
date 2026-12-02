import type { Provider } from '../shared/types'

type Preset = Omit<Provider, 'hasKey' | 'models' | 'favorites' | 'enabled' | 'preset'> & {
  enabled?: boolean
}

const presets: Preset[] = [
  // No key: "Sign in with StudyPal" (src/main/studypal.ts). keyRequired so 'hasKey' means signed in.
  { id: 'studypal', name: 'StudyPal', kind: 'studypal', baseUrl: 'https://studypal.watulab.com', keyRequired: true, keyUrl: 'https://studypal.watulab.com' },
  { id: 'openai', name: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', keyRequired: true, keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'anthropic', name: 'Anthropic', kind: 'anthropic', baseUrl: 'https://api.anthropic.com', keyRequired: true, keyUrl: 'https://platform.claude.com/settings/keys' },
  { id: 'gemini', name: 'Google Gemini', kind: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keyRequired: true, keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'openrouter', name: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', keyRequired: true, keyUrl: 'https://openrouter.ai/keys' },
  { id: 'groq', name: 'Groq', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', keyRequired: true, keyUrl: 'https://console.groq.com/keys' },
  { id: 'mistral', name: 'Mistral', kind: 'openai', baseUrl: 'https://api.mistral.ai/v1', keyRequired: true, keyUrl: 'https://console.mistral.ai/api-keys' },
  { id: 'xai', name: 'xAI (Grok)', kind: 'openai', baseUrl: 'https://api.x.ai/v1', keyRequired: true, keyUrl: 'https://console.x.ai' },
  { id: 'deepseek', name: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', keyRequired: true, keyUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'together', name: 'Together AI', kind: 'openai', baseUrl: 'https://api.together.xyz/v1', keyRequired: true, keyUrl: 'https://api.together.ai/settings/api-keys' },
  { id: 'ollama', name: 'Ollama (local)', kind: 'openai', baseUrl: 'http://localhost:11434/v1', keyRequired: false, keyUrl: 'https://ollama.com/download' },
  { id: 'lmstudio', name: 'LM Studio (local)', kind: 'openai', baseUrl: 'http://localhost:1234/v1', keyRequired: false, keyUrl: 'https://lmstudio.ai' }
]

export const PRESET_PROVIDERS: Provider[] = presets.map((p) => ({
  ...p,
  enabled: p.enabled ?? true,
  hasKey: false,
  models: [],
  favorites: [],
  preset: true
}))
