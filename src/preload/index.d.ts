import type { AlgoTrackApi } from '../shared/ipc'

declare global {
  interface Window {
    api: AlgoTrackApi
  }
}

export {}
