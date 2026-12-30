import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import type { IpcChannel, IpcFailure, IpcResult } from '../../shared/ipc'
import { AppError, pgErrorCode } from '../errors'
import { isAllowedAppUrl } from '../utils/url'

export function fail(code: string, message: string, details?: unknown): IpcFailure {
  const error: IpcFailure['error'] = { code, message }
  if (details !== undefined) error.details = details
  return { ok: false, error }
}

function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url ?? ''
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  return isAllowedAppUrl(url, devUrl)
}

function formatValidationError(error: z.ZodError): string {
  const first = error.issues[0]
  if (!first) return 'Invalid request arguments.'
  const path = first.path.filter((part) => part !== 0).join('.')
  return path ? `Invalid ${path}: ${first.message}` : first.message
}

/**
 * Register a typed IPC handler. Incoming args are validated as a Zod tuple,
 * the sender is checked, and expected errors map to structured failures.
 */
export function registerHandler<TInput, TOutput>(
  channel: IpcChannel,
  argsSchema: z.ZodType<TInput>,
  handler: (input: TInput) => Promise<TOutput> | TOutput
): void {
  ipcMain.handle(channel, async (event, ...args): Promise<IpcResult<TOutput>> => {
    if (!isTrustedSender(event)) {
      return fail('FORBIDDEN', 'Untrusted IPC caller.')
    }
    const parsed = argsSchema.safeParse(args)
    if (!parsed.success) {
      return fail('INVALID_INPUT', formatValidationError(parsed.error))
    }
    try {
      return { ok: true, data: await handler(parsed.data) }
    } catch (error) {
      if (error instanceof AppError) {
        return fail(error.code, error.message, error.details)
      }
      const code = pgErrorCode(error)
      if (code === '23505') {
        return fail('CONFLICT', 'A record with these values already exists.')
      }
      if (code === '23503') {
        return fail('NOT_FOUND', 'A related record does not exist.')
      }
      if (code === '23514' || code === '22P02') {
        return fail('INVALID_INPUT', 'The request contains values that are not valid.')
      }
      if (code === '42P01' || code === '42703') {
        return fail(
          'INTERNAL_ERROR',
          'The database schema is missing or out of date. Run npm run db:migrate and retry.'
        )
      }
      console.error(
        `[ipc] ${channel} failed:`,
        error instanceof Error ? error.message : 'Unknown error'
      )
      return fail('INTERNAL_ERROR', 'The operation failed. Check the application logs.')
    }
  })
}
