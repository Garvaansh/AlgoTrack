import type { Difficulty, ProblemPlatform } from '@shared/types/problem'
import type {
  ImportResolutionStatus,
  RemovedPlaylistSource
} from '@shared/types/import'

export const PLATFORM_LABELS: Record<ProblemPlatform, string> = {
  leetcode: 'LeetCode',
  geeksforgeeks: 'GeeksforGeeks',
  code360: 'Code360',
  other: 'Other',
  unspecified: 'Unspecified'
}

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard'
}

export const RESOLUTION_LABELS: Record<ImportResolutionStatus, string> = {
  existing_problem: 'Existing problem match',
  explicit_reference: 'Problem link found',
  ambiguous: 'Ambiguous',
  unresolved: 'No problem reference',
  unavailable: 'Unavailable video',
  conflict: 'Conflict'
}

export const CONFLICT_REASON_LABELS: Record<string, string> = {
  identity_mismatch: 'The problem URL and platform identifier point to different local problems.',
  source_association_mismatch:
    'This video is already linked to a different local problem in this playlist.',
  multiple_local_matches: 'Several local problems match this reference.',
  multiple_problem_references: 'The entry references several different local problems.',
  multiple_explicit_references: 'The entry contains more than one coding problem link.',
  conflict: 'This entry conflicts with existing local data.'
}

export const UNAVAILABLE_REASON_LABELS: Record<string, string> = {
  missing_video_id: 'No video identifier',
  private: 'Private video',
  deleted: 'Deleted video',
  rejected: 'Rejected video',
  upload_failed: 'Upload failed',
  metadata_unavailable: 'Metadata unavailable',
  status_unavailable: 'Status unavailable'
}

export function formatPlatform(platform: ProblemPlatform): string {
  return PLATFORM_LABELS[platform] ?? platform
}

export function formatDifficulty(difficulty: Difficulty | null): string {
  return difficulty ? DIFFICULTY_LABELS[difficulty] : 'No difficulty'
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const diffMs = Date.now() - date.getTime()
  if (diffMs < 0) return formatDateTime(iso)
  const minutes = Math.floor(diffMs / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} d ago`
  return formatDate(iso)
}

export function formatPercent(value: number): string {
  return `${Math.round(value)}%`
}

export function formatUnavailableReason(reason: string | null): string {
  if (!reason) return 'Unavailable video'
  return UNAVAILABLE_REASON_LABELS[reason] ?? 'Unavailable video'
}

export function formatConflictReason(reason: string | null | undefined): string {
  if (!reason) return CONFLICT_REASON_LABELS.conflict
  return CONFLICT_REASON_LABELS[reason] ?? CONFLICT_REASON_LABELS.conflict
}

export function formatRemovedSource(source: RemovedPlaylistSource): string {
  return source.problemTitle || (source.videoId ? `Video ${source.videoId}` : 'Unknown problem')
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`
}
