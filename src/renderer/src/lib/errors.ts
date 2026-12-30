import type { IpcResult } from '@shared/ipc'
import type { ProblemConflictDetails, ProblemConflictRef } from '@shared/types/problem'

export interface UiError {
  code: string
  message: string
  details?: unknown
}

/** Convert any IPC failure to a safe, displayable error. */
export function toUiError(result: Extract<IpcResult<unknown>, { ok: false }>): UiError {
  return {
    code: result.error.code,
    message: result.error.message || 'The operation failed.',
    details: result.error.details
  }
}

export function unexpectedError(error: unknown, fallback = 'The operation failed.'): UiError {
  if (error instanceof Error && error.message) {
    return { code: 'INTERNAL_ERROR', message: error.message }
  }
  return { code: 'INTERNAL_ERROR', message: fallback }
}

export function isProblemConflictDetails(value: unknown): value is ProblemConflictDetails {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<ProblemConflictDetails>
  return (
    Array.isArray(candidate.conflictFields) &&
    Array.isArray(candidate.existingProblems) &&
    candidate.existingProblems.every((item) => isProblemConflictRef(item))
  )
}

function isProblemConflictRef(value: unknown): value is ProblemConflictRef {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<ProblemConflictRef>
  return typeof candidate.id === 'string' && typeof candidate.title === 'string'
}

export function errorCodeMessage(code: string): string {
  switch (code) {
    case 'YOUTUBE_NOT_CONFIGURED':
      return 'YouTube API is not configured. Set YOUTUBE_API_KEY in .env and restart AlgoTrack.'
    case 'IMPORT_PREVIEW_EXPIRED':
      return 'This import preview expired. Prepare a fresh preview to confirm.'
    case 'IMPORT_PREVIEW_INCOMPLETE':
      return 'The playlist was not fully retrieved. Prepare the import again.'
    case 'IMPORT_PREVIEW_COMPLETED':
      return 'This import preview was already confirmed.'
    case 'NOT_FOUND':
      return 'The selected record no longer exists.'
    case 'CONFLICT':
      return 'The change conflicts with existing data.'
    default:
      return 'The operation failed.'
  }
}
