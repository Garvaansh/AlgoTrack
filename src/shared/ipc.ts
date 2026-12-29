export const IPC_CHANNELS = {
  getAppVersion: 'app:get-version',
  testDatabaseConnection: 'db:test-connection'
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

export interface IpcSuccess<T> {
  ok: true
  data: T
}

export interface IpcFailure {
  ok: false
  error: {
    code: string
    message: string
  }
}

export type IpcResult<T> = IpcSuccess<T> | IpcFailure

export interface DbConnectionResult {
  connected: boolean
  message: string
}

export interface AlgoTrackApi {
  getAppVersion: () => Promise<IpcResult<string>>
  testDatabaseConnection: () => Promise<IpcResult<DbConnectionResult>>
}
