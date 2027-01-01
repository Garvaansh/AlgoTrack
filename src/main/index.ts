import {
  app,
  shell,
  BrowserWindow,
  Menu,
  dialog,
  session,
  type MenuItemConstructorOptions
} from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { loadEnvFiles } from './config/env'
import { closePool, describeDbError } from './db/connection'
import { runMigrations } from './db/migrate'
import { registerIpcHandlers } from './ipc'
import { clearImportPreviews, runStartupRetentionCleanup } from './services/imports'
import { isSafeExternalUrl } from './utils/url'
import { APP_ID } from '../shared/app-identity'
import { installYoutubeEmbedReferrer } from './youtube-embed'

function initEnvironment(): void {
  const candidates = is.dev
    ? [join(process.cwd(), '.env')]
    : [
        join(app.getPath('userData'), '.env'),
        join(process.resourcesPath, '.env'),
        join(app.getPath('exe'), '..', '.env')
      ]
  loadEnvFiles(candidates)
}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#030637',
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (isSafeExternalUrl(details.url)) {
      void shell.openExternal(details.url)
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl && url.startsWith(devUrl)) return
    event.preventDefault()
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url)
    }
  })

  // Native context menu for editable fields and selected text only.
  // Application content areas use the validated renderer context menus.
  mainWindow.webContents.on('context-menu', (_event, params) => {
    if (!params.isEditable && !params.selectionText) return
    const template: MenuItemConstructorOptions[] = params.isEditable
      ? [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'delete' },
          { type: 'separator' },
          { role: 'selectAll' }
        ]
      : [{ role: 'copy' }, { role: 'selectAll' }]
    Menu.buildFromTemplate(template).popup({ window: mainWindow })
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  initEnvironment()

  // Packaged builds can apply pending migrations without the development toolchain:
  // AlgoTrack.exe --migrate
  if (process.argv.includes('--migrate')) {
    const migrationsDir = app.isPackaged
      ? join(process.resourcesPath, 'migrations')
      : join(process.cwd(), 'src', 'main', 'db', 'migrations')
    try {
      const result = await runMigrations(migrationsDir)
      await dialog.showMessageBox({
        type: 'info',
        title: 'AlgoTrack migrations',
        message:
          result.applied.length === 0
            ? 'Database is up to date.'
            : `Applied ${result.applied.length} migration(s).`
      })
      await closePool()
      app.exit(0)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Migration failed.'
      await dialog.showMessageBox({
        type: 'error',
        title: 'AlgoTrack migrations failed',
        message: message.startsWith('Migration ') ? message : describeDbError(error)
      })
      await closePool().catch(() => undefined)
      app.exit(1)
    }
    return
  }

  electronApp.setAppUserModelId(APP_ID)
  // Remove overdue YouTube API metadata before any IPC handler can return it.
  await runStartupRetentionCleanup()
  registerIpcHandlers()

  // Allow only HTML fullscreen (used by the embedded YouTube player) and deny
  // every other renderer permission request. Node and IPC stay isolated.
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === 'fullscreen')
  })
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return permission === 'fullscreen'
  })

  // Give packaged file:// player requests the app identity YouTube requires.
  installYoutubeEmbedReferrer(session.defaultSession)

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  clearImportPreviews()
  void closePool()
})
