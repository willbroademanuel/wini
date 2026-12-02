import type { WiniApi } from '../../preload'

declare global {
  interface Window {
    wini: WiniApi
  }
}
