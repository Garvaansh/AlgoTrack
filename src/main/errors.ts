import type { IpcErrorCode } from '../shared/ipc'

/** Expected application error. The IPC layer maps it to a structured failure response. */
export class AppError extends Error {
  constructor(
    public readonly code: IpcErrorCode,
    message: string,
    public readonly details?: unknown
  ) {
    super(message)
    this.name = 'AppError'
  }
}

/** PostgreSQL SQLSTATE code, when the error came from the database driver. */
export function pgErrorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === 'string' ? code : undefined
}

/** PostgreSQL constraint name for unique and foreign-key violations. */
export function pgConstraint(error: unknown): string | undefined {
  const constraint = (error as { constraint?: unknown } | null)?.constraint
  return typeof constraint === 'string' ? constraint : undefined
}
