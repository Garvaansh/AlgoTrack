/** Days that API-derived YouTube metadata may be kept without a refresh. */
export const YOUTUBE_METADATA_RETENTION_DAYS = 30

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
}

export interface DeletePlaylistLocalDataResult {
  removedTutorialAssociations: number
}
