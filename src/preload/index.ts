import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS, type AlgoTrackApi } from '../shared/ipc'

const api: AlgoTrackApi = {
  getAppVersion: () => ipcRenderer.invoke(IPC_CHANNELS.getAppVersion),
  testDatabaseConnection: () => ipcRenderer.invoke(IPC_CHANNELS.testDatabaseConnection)
}

contextBridge.exposeInMainWorld('api', api)
