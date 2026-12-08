import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { ChatEvent, ChatLang, Session, SessionSummary, Settings, StudyPalStatus, WiniLimit } from '../shared/types'

type StudyPalResult = { status?: StudyPalStatus; error?: string; message?: string }

function on<T>(channel: string, cb: (v: T) => void) {
  const h = (_e: IpcRendererEvent, v: T) => cb(v)
  ipcRenderer.on(channel, h)
  return () => void ipcRenderer.removeListener(channel, h)
}

type Result = { settings: Settings; error?: string }

const api = {
  settings: {
    get: (): Promise<Settings> => ipcRenderer.invoke('settings:get'),
    save: (s: Settings): Promise<{ settings: Settings; errors: string[] }> => ipcRenderer.invoke('settings:save', s),
    setKey: (id: string, key: string): Promise<Result> => ipcRenderer.invoke('provider:setKey', id, key),
    fetchModels: (id: string): Promise<Result> => ipcRenderer.invoke('provider:fetchModels', id),
    /** Per local provider id: null when it answered, else what to do to start it. */
    detectLocal: (): Promise<Record<string, string | null>> => ipcRenderer.invoke('provider:detectLocal'),
    onChanged: (cb: (s: Settings) => void) => on('settings:changed', cb),
    onTab: (cb: (tab: string) => void) => on('settings:tab', cb)
  },
  sessions: {
    list: (): Promise<SessionSummary[]> => ipcRenderer.invoke('sessions:list'),
    open: (id: string) => ipcRenderer.invoke('sessions:open', id),
    remove: (id: string) => ipcRenderer.invoke('sessions:delete', id),
    clear: () => ipcRenderer.invoke('sessions:clear')
  },
  chat: {
    get: (
      id: string
    ): Promise<{
      session: Session
      image: string | null
      images: Record<string, string>
      streaming: boolean
      partial: string
    } | null> =>
      ipcRenderer.invoke('chat:get', id),
    send: (id: string, text: string) => ipcRenderer.invoke('chat:send', id, text),
    retry: (id: string) => ipcRenderer.invoke('chat:retry', id),
    stop: (id: string) => ipcRenderer.invoke('chat:stop', id),
    setLang: (lang: ChatLang): Promise<ChatLang> => ipcRenderer.invoke('chat:setLang', lang),
    onEvent: (cb: (e: ChatEvent) => void) => on('chat:event', cb)
  },
  studypal: {
    connect: (): Promise<StudyPalResult> => ipcRenderer.invoke('studypal:connect'),
    cancel: () => ipcRenderer.invoke('studypal:cancel'),
    disconnect: () => ipcRenderer.invoke('studypal:disconnect'),
    status: (force?: boolean): Promise<StudyPalResult> => ipcRenderer.invoke('studypal:status', force),
    limit: (): Promise<WiniLimit | null> => ipcRenderer.invoke('studypal:limit')
  },
  win: {
    close: () => ipcRenderer.send('win:close'),
    minimize: () => ipcRenderer.send('win:minimize')
  },
  app: {
    openSettings: (tab?: string) => ipcRenderer.send('app:openSettings', tab),
    snip: () => ipcRenderer.send('app:snip'),
    openExternal: (url: string) => ipcRenderer.send('app:openExternal', url)
  },
  overlay: {
    onShow: (cb: (dataUrl: string) => void) => on('overlay:show', cb),
    onReset: (cb: () => void) => on('overlay:reset', cb),
    ready: () => ipcRenderer.send('overlay:ready'),
    select: (r: { x: number; y: number; width: number; height: number }) => ipcRenderer.send('overlay:select', r),
    cancel: () => ipcRenderer.send('overlay:cancel')
  }
}

export type WiniApi = typeof api
contextBridge.exposeInMainWorld('wini', api)
