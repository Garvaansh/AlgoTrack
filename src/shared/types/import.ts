import type { Difficulty, ProblemCategoryRef, ProblemConflictRef, ProblemPlatform } from './problem'
import type { PlaylistReference } from './playlist'
import type { ExtractedProblemLink, VideoAvailability } from './youtube'

/** Application-defined import resolution state. Not a YouTube content classification. */
export type ImportResolutionStatus =
  | 'existing_problem'
  | 'explicit_reference'
  | 'ambiguous'
  | 'unresolved'
  | 'unavailable'
  | 'conflict'

export type ImportConflictField = 'problemUrl' | 'platformProblemId' | 'existingSource'

export type ImportMode = 'import' | 'resync'

/** Safe summary of an existing canonical problem shown in the preview. */
export interface ExistingProblemSummary {
  id: string
  title: string
  platform: ProblemPlatform
  difficulty: Difficulty | null
  problemUrl: string | null
  isSolved: boolean
  solvedAt: string | null
  categories: ProblemCategoryRef[]
}

export interface ImportConflictDetails {
  reason: string
  conflictFields: ImportConflictField[]
  existingProblems: ProblemConflictRef[]
  existingSourceProblemId: string | null
}

/** A problem URL referenced by more than one distinct video in the same preview. */
export interface SharedReferenceInfo {
  canonicalUrl: string
  /** Distinct video ids that reference this URL, in playlist order. */
  videoIds: string[]
}

export interface ImportPreviewEntry {
  /** Opaque identifier of this preview entry. Use it in confirmation decisions. */
  entryId: string
  playlistItemId: string
  videoId: string | null
  videoUrl: string | null
  /** Temporary YouTube title for review. Never persisted. */
  originalTitle: string | null
  position: number | null
  availability: VideoAvailability
  unavailableReason: string | null
  resolutionStatus: ImportResolutionStatus
  explicitProblemLinks: ExtractedProblemLink[]
  /** Unique strong title-to-slug candidate among several explicit links. */
  recommendedLink?: ExtractedProblemLink
  /** Present when distinct videos in this preview share a problem reference URL. */
  sharedReferences?: SharedReferenceInfo[]
  existingProblem?: ExistingProblemSummary
  conflictDetails?: ImportConflictDetails
}

/** A playlist-managed source whose video is no longer in the refreshed playlist. */
export interface RemovedPlaylistSource {
  videoId: string | null
  videoUrl: string | null
  problemId: string
  problemTitle: string
}

export interface ImportPreview {
  previewId: string
  mode: ImportMode
  categoryId: string
  playlist: PlaylistReference
  fetchedAt: string
  expiresAt: string
  isComplete: boolean
  incompleteReason: string | null
  canConfirm: boolean
  entries: ImportPreviewEntry[]
  /** Informational list. Resync confirmation removes these playlist-managed sources. */
  removedSources: RemovedPlaylistSource[]
}

export interface ImportResult {
  playlistId: string
  categoryId: string
  /** Selected entries that were not skipped. */
  selectedEntries: number
  /** Unique canonical problems created by this confirmation. */
  createdProblems: number
  /** Unique existing canonical problems reused by this confirmation. */
  reusedProblems: number
  /** New category-problem associations inserted. */
  newCategoryAssociations: number
  /** True when the playlist-category association was created by this confirmation. */
  newPlaylistCategoryAssociation: boolean
  /** New playlist-managed tutorial associations inserted. */
  newTutorialAssociations: number
  /** Existing playlist-managed tutorial associations refreshed by this confirmation. */
  refreshedTutorialAssociations: number
  /** Stale playlist-managed tutorial associations removed during resync. */
  removedTutorialAssociations: number
  /** Preview entries not selected for import, including explicit skips. */
  skippedEntries: number
}
