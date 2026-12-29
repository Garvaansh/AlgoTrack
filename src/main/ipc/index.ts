import { app, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import {
  IPC_CHANNELS,
  type DbConnectionResult,
  type IpcChannel,
  type IpcResult
} from '../../shared/ipc'
import { isAllowedAppUrl } from '../utils/url'
import { testConnection } from '../db/connection'

function fail(code: string, message: string): IpcResult<never> {
  return { ok: false, error: { code, message } }
}

function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url ?? ''
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  return isAllowedAppUrl(url, devUrl)
}

function registerHandler<TInput, TOutput>(
  channel: IpcChannel,
  schema: z.ZodType<TInput>,
  handler: (input: TInput) => Promise<TOutput> | TOutput
): void {
  ipcMain.handle(channel, async (event, ...args): Promise<IpcResult<TOutput>> => {
    if (!isTrustedSender(event)) {
      return fail('FORBIDDEN', 'Untrusted IPC caller.')
    }
    const parsed = schema.safeParse(args)
    if (!parsed.success) {
      return fail('INVALID_INPUT', 'Invalid request arguments.')
    }
    try {
      return { ok: true, data: await handler(parsed.data) }
    } catch (error) {
      console.error(`[ipc] ${channel} failed:`, error instanceof Error ? error.message : error)
      return fail('INTERNAL_ERROR', 'The operation failed. Check the application logs.')
    }
  })
}

const noArgs = z.tuple([])

export function registerIpcHandlers(): void {
  registerHandler(IPC_CHANNELS.getAppVersion, noArgs, () => app.getVersion())
  registerHandler<[], DbConnectionResult>(IPC_CHANNELS.testDatabaseConnection, noArgs, () =>
    testConnection()
  )
}
