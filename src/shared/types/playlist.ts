/** Days that API-derived YouTube metadata may be kept without a refresh. */
export const YOUTUBE_METADATA_RETENTION_DAYS = 30

export interface PlaylistStudySummary {
  /** Current playlist entries (videos present in the last confirmed sync). */
  entryCount: number
  watchedCount: number
  /** Unique canonical problems linked to current entries. */
  problemCount: number
  solvedCount: number
}

export interface PlaylistReference {
  /** Local playlist row id, when the playlist was saved before. */
  id: string | null
  youtubePlaylistId: string
  playlistUrl: string
  title: string | null
}

export interface PlaylistSummary {
  id: string
  youtubePlaylistId: string
  playlistUrl: string
  /** API-derived title. Null when missing or expired. */
  title: string | null
  /** ISO-8601 timestamp. */
  createdAt: string
  /** ISO-8601 timestamp of the last successful confirmed import or resync. */
  lastSyncedAt: string | null
  /** ISO-8601 timestamp of the last successful metadata refresh. Null when expired. */
  metadataRefreshedAt: string | null
  /** ISO-8601 timestamp when the retained API metadata expires. Null when expired. */
  metadataExpiresAt: string | null
  categoryIds: string[]
  study: PlaylistStudySummary
}

export interface DeletePlaylistLocalDataResult {
  removedTutorialAssociations: number
}

/** One current playlist occurrence with local study state. */
export interface PlaylistEntryView {
  id: string
  position: number
  videoId: string | null
  videoUrl: string | null
  /** API-derived YouTube title. Null when missing or expired. */
  title: string | null
  /** True when retained API metadata is still present for this entry. */
  detailsAvailable: boolean
  problemId: string | null
  problemTitle: string | null
  problemUrl: string | null
  isSolved: boolean | null
  /** Local user study state. Independent from canonical problem completion. */
  isWatched: boolean
  watchedAt: string | null
}

export interface PlaylistDetail {
  playlist: PlaylistSummary
  entries: PlaylistEntryView[]
  /** True when a confirmed sync has stored complete membership for this playlist. */
  hasEntries: boolean
}
