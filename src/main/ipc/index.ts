import { app, clipboard, shell } from 'electron'
import { z } from 'zod'
import { IPC_CHANNELS, type DbConnectionResult } from '../../shared/ipc'
import { httpUrlSchema } from '../../shared/schemas/problem'
import { testConnection } from '../db/connection'
import { isSafeExternalUrl } from '../utils/url'
import { registerCategoryIpc } from './categories'
import { registerProblemIpc } from './problems'
import { registerProblemSourceIpc } from './problem-sources'
import { registerYouTubeIpc } from './youtube'
import { registerPlaylistIpc } from './playlists'
import { registerImportIpc } from './imports'
import { registerPracticeIpc } from './practice'
import { registerPreferencesIpc } from './preferences'
import { registerHandler } from './register'

export function registerIpcHandlers(): void {
  registerHandler(IPC_CHANNELS.getAppVersion, z.tuple([]), () => app.getVersion())

  registerHandler<[], DbConnectionResult>(IPC_CHANNELS.testDatabaseConnection, z.tuple([]), () =>
    testConnection()
  )

  registerHandler(IPC_CHANNELS.openExternalUrl, z.tuple([httpUrlSchema]), async ([url]) => {
    if (!isSafeExternalUrl(url)) {
      throw new Error('Unsafe external URL.')
    }
    await shell.openExternal(url)
    return null
  })

  registerHandler(IPC_CHANNELS.copyText, z.tuple([z.string().min(1).max(4096)]), ([text]) => {
    clipboard.writeText(text)
    return null
  })

  registerCategoryIpc()
  registerProblemIpc()
  registerProblemSourceIpc()
  registerYouTubeIpc()
  registerPlaylistIpc()
  registerImportIpc()
  registerPracticeIpc()
  registerPreferencesIpc()
}
