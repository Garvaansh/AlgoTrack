import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS, type AlgoTrackApi } from '../shared/ipc'

const api: AlgoTrackApi = {
  getAppVersion: () => ipcRenderer.invoke(IPC_CHANNELS.getAppVersion),
  testDatabaseConnection: () => ipcRenderer.invoke(IPC_CHANNELS.testDatabaseConnection),
  openExternalUrl: (url) => ipcRenderer.invoke(IPC_CHANNELS.openExternalUrl, url),
  copyText: (text) => ipcRenderer.invoke(IPC_CHANNELS.copyText, text),

  categories: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.categoriesList),
    get: (id) => ipcRenderer.invoke(IPC_CHANNELS.categoriesGet, id),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.categoriesCreate, input),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.categoriesUpdate, input),
    deletePreview: (id) => ipcRenderer.invoke(IPC_CHANNELS.categoriesDeletePreview, id),
    delete: (input) => ipcRenderer.invoke(IPC_CHANNELS.categoriesDelete, input)
  },

  problems: {
    list: (filters) => ipcRenderer.invoke(IPC_CHANNELS.problemsList, filters ?? {}),
    get: (id) => ipcRenderer.invoke(IPC_CHANNELS.problemsGet, id),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.problemsCreate, input),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.problemsUpdate, input),
    delete: (id) => ipcRenderer.invoke(IPC_CHANNELS.problemsDelete, id),
    setSolved: (input) => ipcRenderer.invoke(IPC_CHANNELS.problemsSetSolved, input),
    addToCategory: (input) => ipcRenderer.invoke(IPC_CHANNELS.problemsAddToCategory, input),
    removeFromCategory: (input) =>
      ipcRenderer.invoke(IPC_CHANNELS.problemsRemoveFromCategory, input),
    setCategories: (input) => ipcRenderer.invoke(IPC_CHANNELS.problemsSetCategories, input),
    stats: () => ipcRenderer.invoke(IPC_CHANNELS.problemsStats)
  },

  problemSources: {
    list: (problemId) => ipcRenderer.invoke(IPC_CHANNELS.problemSourcesList, problemId),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.problemSourcesCreate, input),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.problemSourcesUpdate, input),
    delete: (id) => ipcRenderer.invoke(IPC_CHANNELS.problemSourcesDelete, id)
  },

  youtube: {
    getConfigurationStatus: () => ipcRenderer.invoke(IPC_CHANNELS.youtubeConfigurationStatus),
    testConnection: () => ipcRenderer.invoke(IPC_CHANNELS.youtubeTestConnection),
    parsePlaylistUrl: (input) => ipcRenderer.invoke(IPC_CHANNELS.youtubeParsePlaylistUrl, input),
    fetchPlaylist: (input) => ipcRenderer.invoke(IPC_CHANNELS.youtubeFetchPlaylist, input)
  },

  practice: {
    recordAttempt: (input) => ipcRenderer.invoke(IPC_CHANNELS.practiceRecordAttempt, input),
    getResume: () => ipcRenderer.invoke(IPC_CHANNELS.practiceGetResume),
    getNextPending: (input) => ipcRenderer.invoke(IPC_CHANNELS.practiceGetNextPending, input ?? {})
  },

  playlists: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.playlistsList),
    get: (id) => ipcRenderer.invoke(IPC_CHANNELS.playlistsGet, id),
    getDetail: (id) => ipcRenderer.invoke(IPC_CHANNELS.playlistsGetDetail, id),
    listForCategory: (categoryId) =>
      ipcRenderer.invoke(IPC_CHANNELS.playlistsListForCategory, categoryId),
    removeFromCategory: (input) =>
      ipcRenderer.invoke(IPC_CHANNELS.playlistsRemoveFromCategory, input),
    deleteLocalData: (id) => ipcRenderer.invoke(IPC_CHANNELS.playlistsDeleteLocalData, id),
    setEntryWatched: (input) => ipcRenderer.invoke(IPC_CHANNELS.playlistsSetEntryWatched, input)
  },

  preferences: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.preferencesGet),
    setEmbeddedPlayback: (input) =>
      ipcRenderer.invoke(IPC_CHANNELS.preferencesSetEmbeddedPlayback, input)
  },

  imports: {
    prepare: (input) => ipcRenderer.invoke(IPC_CHANNELS.importsPrepare, input),
    confirm: (input) => ipcRenderer.invoke(IPC_CHANNELS.importsConfirm, input),
    cancelPreview: (previewId) => ipcRenderer.invoke(IPC_CHANNELS.importsCancelPreview, previewId),
    prepareResync: (input) => ipcRenderer.invoke(IPC_CHANNELS.importsPrepareResync, input)
  }
}

contextBridge.exposeInMainWorld('api', api)
