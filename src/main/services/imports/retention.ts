import { getPool, type Queryable } from '../../db/connection'
import * as playlistsRepo from '../../repositories/playlists'
import * as sourcesRepo from '../../repositories/problem-sources'
import { YOUTUBE_METADATA_RETENTION_DAYS } from '../../../shared/types/playlist'

export const YOUTUBE_METADATA_RETENTION_MS = YOUTUBE_METADATA_RETENTION_DAYS * 24 * 60 * 60 * 1000

export interface RetentionCleanupResult {
  expiredPlaylistTitles: number
  removedPlaylistSources: number
}

export interface RetentionCleanupOptions {
  now?: Date
  db?: Queryable
}

export function metadataCutoff(now: Date): Date {
  return new Date(now.getTime() - YOUTUBE_METADATA_RETENTION_MS)
}

export function metadataExpiresAt(refreshedAt: Date): Date {
  return new Date(refreshedAt.getTime() + YOUTUBE_METADATA_RETENTION_MS)
}

/**
 * True when retained API-derived data is missing a refresh timestamp or is older
 * than the 30-day retention window. Expired data must not be exposed or used.
 */
export function isRetainedApiDataExpired(refreshedAt: Date | null, now: Date): boolean {
  if (!refreshedAt) return true
  return refreshedAt.getTime() < metadataCutoff(now).getTime()
}

/**
 * Remove expired YouTube API-derived data without any network access.
 * Playlist titles and refresh timestamps are cleared, and playlist-managed
 * tutorial sources are deleted. Canonical problems, category associations,
 * progress, and manual tutorial sources are not touched.
 */
export async function cleanupExpiredYouTubeData(
  options: RetentionCleanupOptions = {}
): Promise<RetentionCleanupResult> {
  const now = options.now ?? new Date()
  const db = options.db ?? getPool()
  const cutoff = metadataCutoff(now)
  const expiredPlaylistTitles = await playlistsRepo.clearExpiredPlaylistMetadata(cutoff, db)
  const removedPlaylistSources = await sourcesRepo.deleteExpiredPlaylistSources(cutoff, db)
  // Clear expired API fields on playlist entries; local watched state stays.
  await playlistsRepo.clearExpiredPlaylistEntryMetadata(cutoff, db)
  return { expiredPlaylistTitles, removedPlaylistSources }
}

/** Startup cleanup. Never claims a refresh and never blocks the app on failure. */
export async function runStartupRetentionCleanup(): Promise<void> {
  try {
    await cleanupExpiredYouTubeData()
  } catch {
    console.error(
      '[retention] YouTube metadata cleanup skipped. Check the database connection and migrations.'
    )
  }
}
