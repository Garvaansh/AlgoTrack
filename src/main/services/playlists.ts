import { withTransaction } from '../db/connection'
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
  PlaylistSummary
} from '../../shared/types/playlist'
import type { RemovePlaylistFromCategoryData } from '../../shared/schemas/playlist'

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
    categoryIds: record.categoryIds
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
 * Removes playlist-managed tutorial sources, category-playlist links, and the
 * playlist row. Canonical problems, category-problem links, progress, and manual
 * tutorial sources are preserved.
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
