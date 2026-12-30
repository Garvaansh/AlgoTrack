import { getPool, withTransaction, type Queryable } from '../db/connection'
import { AppError } from '../errors'
import * as categoriesRepo from '../repositories/categories'
import * as playlistsRepo from '../repositories/playlists'
import * as sourcesRepo from '../repositories/problem-sources'
import {
  cleanupExpiredYouTubeData,
  isRetainedApiDataExpired,
  YOUTUBE_METADATA_RETENTION_MS
} from './imports/retention'
import type {
  DeletePlaylistLocalDataResult,
  PlaylistDetail,
  PlaylistEntryView,
  PlaylistSummary
} from '../../shared/types/playlist'
import type {
  RemovePlaylistFromCategoryData,
  SetPlaylistEntryWatchedData
} from '../../shared/schemas/playlist'

function toPlaylistSummary(record: playlistsRepo.PlaylistRecord, now: Date): PlaylistSummary {
  const refreshedAt = record.metadataRefreshedAt
  const expired = isRetainedApiDataExpired(refreshedAt, now)
  const metadataRefreshedAt = expired || !refreshedAt ? null : refreshedAt.toISOString()
  return {
    id: record.id,
    youtubePlaylistId: record.youtubePlaylistId,
    playlistUrl: record.playlistUrl,
    title: expired ? null : record.title,
    createdAt: record.createdAt.toISOString(),
    lastSyncedAt: record.lastSyncedAt ? record.lastSyncedAt.toISOString() : null,
    metadataRefreshedAt,
    metadataExpiresAt:
      metadataRefreshedAt && refreshedAt
        ? new Date(refreshedAt.getTime() + YOUTUBE_METADATA_RETENTION_MS).toISOString()
        : null,
    categoryIds: record.categoryIds,
    study: record.study
  }
}

function toPlaylistEntryView(
  row: playlistsRepo.PlaylistEntryWithProblemRow,
  now: Date
): PlaylistEntryView {
  const expired = isRetainedApiDataExpired(row.api_refreshed_at, now)
  const detailsAvailable = !expired && Boolean(row.youtube_video_id && row.video_url)
  return {
    id: row.id,
    position: row.position,
    videoId: detailsAvailable ? row.youtube_video_id : null,
    videoUrl: detailsAvailable ? row.video_url : null,
    title: !expired ? row.youtube_title : null,
    detailsAvailable,
    problemId: row.problem_id,
    problemTitle: row.problem_title,
    problemUrl: row.problem_url,
    isSolved: row.is_solved,
    isWatched: row.is_watched,
    watchedAt: row.watched_at ? row.watched_at.toISOString() : null
  }
}

export async function listPlaylists(): Promise<PlaylistSummary[]> {
  await cleanupExpiredYouTubeData()
  const now = new Date()
  const records = await playlistsRepo.listPlaylists()
  return records.map((record) => toPlaylistSummary(record, now))
}

export async function getPlaylist(id: string): Promise<PlaylistSummary> {
  await cleanupExpiredYouTubeData()
  const record = await playlistsRepo.getPlaylistById(id)
  if (!record) throw new AppError('NOT_FOUND', 'Playlist not found.')
  return toPlaylistSummary(record, new Date())
}

export async function getPlaylistDetail(
  id: string,
  db: Queryable = getPool()
): Promise<PlaylistDetail> {
  if (db === getPool()) await cleanupExpiredYouTubeData()
  const record = await playlistsRepo.getPlaylistById(id, db)
  if (!record) throw new AppError('NOT_FOUND', 'Playlist not found.')
  const now = new Date()
  const rows = await playlistsRepo.listActivePlaylistEntries(id, db)
  return {
    playlist: toPlaylistSummary(record, now),
    entries: rows.map((row) => toPlaylistEntryView(row, now)),
    hasEntries: record.study.entryCount > 0
  }
}

export async function setPlaylistEntryWatched(
  input: SetPlaylistEntryWatchedData
): Promise<PlaylistEntryView> {
  return withTransaction(async (client) => {
    const updated = await playlistsRepo.setPlaylistEntryWatchedRow(
      input.entryId,
      input.watched,
      client
    )
    if (!updated) throw new AppError('NOT_FOUND', 'Playlist video not found.')
    const row = await playlistsRepo.getPlaylistEntryById(input.entryId, client)
    if (!row) throw new AppError('NOT_FOUND', 'Playlist video not found.')
    return toPlaylistEntryView(row, new Date())
  })
}

export async function listCategoryPlaylists(categoryId: string): Promise<PlaylistSummary[]> {
  await cleanupExpiredYouTubeData()
  if (!(await categoriesRepo.categoryExists(categoryId))) {
    throw new AppError('NOT_FOUND', 'Category not found.')
  }
  const now = new Date()
  const records = await playlistsRepo.listCategoryPlaylists(categoryId)
  return records.map((record) => toPlaylistSummary(record, now))
}

/**
 * Remove one category link only. The playlist record, other category links,
 * canonical problems, and tutorial sources are preserved.
 */
export async function removePlaylistFromCategory(
  input: RemovePlaylistFromCategoryData
): Promise<void> {
  await withTransaction(async (client) => {
    const playlist = await playlistsRepo.getPlaylistById(input.playlistId, client)
    if (!playlist) throw new AppError('NOT_FOUND', 'Playlist not found.')
    if (!(await categoriesRepo.categoryExists(input.categoryId, client))) {
      throw new AppError('NOT_FOUND', 'Category not found.')
    }
    const removed = await playlistsRepo.removePlaylistFromCategory(
      input.playlistId,
      input.categoryId,
      client
    )
    if (!removed) throw new AppError('NOT_FOUND', 'Playlist is not in this category.')
  })
}

/**
 * Scoped deletion of local YouTube-related data for one playlist.
 * Removes playlist-managed tutorial sources, playlist entries, category-playlist
 * links, and the playlist row. Canonical problems, category-problem links,
 * progress, and manual tutorial sources are preserved.
 */
export async function deletePlaylistLocalData(
  playlistId: string
): Promise<DeletePlaylistLocalDataResult> {
  return withTransaction(async (client) => {
    const playlist = await playlistsRepo.getPlaylistById(playlistId, client)
    if (!playlist) throw new AppError('NOT_FOUND', 'Playlist not found.')
    const removedTutorialAssociations = await sourcesRepo.deletePlaylistSourcesForPlaylist(
      playlistId,
      client
    )
    await playlistsRepo.deletePlaylistRow(playlistId, client)
    return { removedTutorialAssociations }
  })
}
