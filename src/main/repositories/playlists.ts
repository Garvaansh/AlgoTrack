import { getPool, type Queryable } from '../db/connection'

export interface PlaylistRecord {
  id: string
  youtubePlaylistId: string
  playlistUrl: string
  title: string | null
  metadataRefreshedAt: Date | null
  createdAt: Date
  lastSyncedAt: Date | null
  categoryIds: string[]
}

interface PlaylistRow {
  id: string
  youtube_playlist_id: string
  playlist_url: string
  youtube_title: string | null
  metadata_refreshed_at: Date | null
  created_at: Date
  last_synced_at: Date | null
  category_ids: string[] | null
}

const PLAYLIST_SELECT = `
  SELECT pl.id, pl.youtube_playlist_id, pl.playlist_url, pl.youtube_title,
         pl.metadata_refreshed_at, pl.created_at, pl.last_synced_at,
         (SELECT COALESCE(array_agg(cp.category_id ORDER BY cp.added_at ASC), '{}'::uuid[])
          FROM category_playlists cp
          WHERE cp.playlist_id = pl.id) AS category_ids
  FROM playlists pl
`

function mapPlaylistRow(row: PlaylistRow): PlaylistRecord {
  return {
    id: row.id,
    youtubePlaylistId: row.youtube_playlist_id,
    playlistUrl: row.playlist_url,
    title: row.youtube_title,
    metadataRefreshedAt: row.metadata_refreshed_at,
    createdAt: row.created_at,
    lastSyncedAt: row.last_synced_at,
    categoryIds: row.category_ids ?? []
  }
}

export async function listPlaylists(db: Queryable = getPool()): Promise<PlaylistRecord[]> {
  const result = await db.query<PlaylistRow>(
    `${PLAYLIST_SELECT}
     ORDER BY lower(COALESCE(pl.youtube_title, pl.youtube_playlist_id)) ASC, pl.created_at ASC, pl.id ASC`
  )
  return result.rows.map(mapPlaylistRow)
}

export async function getPlaylistById(
  id: string,
  db: Queryable = getPool()
): Promise<PlaylistRecord | null> {
  const result = await db.query<PlaylistRow>(`${PLAYLIST_SELECT} WHERE pl.id = $1`, [id])
  return result.rows[0] ? mapPlaylistRow(result.rows[0]) : null
}

export async function findPlaylistByYouTubeId(
  youtubePlaylistId: string,
  db: Queryable = getPool()
): Promise<PlaylistRecord | null> {
  const result = await db.query<PlaylistRow>(
    `${PLAYLIST_SELECT} WHERE pl.youtube_playlist_id = $1`,
    [youtubePlaylistId]
  )
  return result.rows[0] ? mapPlaylistRow(result.rows[0]) : null
}

export interface CreateOrGetPlaylistInput {
  youtubePlaylistId: string
  playlistUrl: string
  title: string | null
  metadataRefreshedAt: Date
}

/**
 * Create a playlist row or refresh an existing one for the same YouTube playlist id.
 * Safe to call repeatedly. Existing category associations are untouched.
 */
export async function createOrGetPlaylist(
  input: CreateOrGetPlaylistInput,
  db: Queryable = getPool()
): Promise<{ playlist: PlaylistRecord; created: boolean }> {
  const inserted = await db.query<{ id: string }>(
    `INSERT INTO playlists (youtube_playlist_id, playlist_url, youtube_title, metadata_refreshed_at)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (youtube_playlist_id) DO NOTHING
     RETURNING id`,
    [input.youtubePlaylistId, input.playlistUrl, input.title, input.metadataRefreshedAt]
  )
  if (inserted.rows[0]) {
    const playlist = await getPlaylistById(inserted.rows[0].id, db)
    if (!playlist) throw new Error('Playlist was not found after insert.')
    return { playlist, created: true }
  }
  const updated = await db.query<{ id: string }>(
    `UPDATE playlists
     SET playlist_url = $2, youtube_title = $3, metadata_refreshed_at = $4
     WHERE youtube_playlist_id = $1
     RETURNING id`,
    [input.youtubePlaylistId, input.playlistUrl, input.title, input.metadataRefreshedAt]
  )
  const id = updated.rows[0]?.id
  if (!id) throw new Error('Playlist was not found after update.')
  const playlist = await getPlaylistById(id, db)
  if (!playlist) throw new Error('Playlist was not found after update.')
  return { playlist, created: false }
}

export async function updatePlaylistMetadata(
  playlistId: string,
  title: string | null,
  metadataRefreshedAt: Date,
  db: Queryable = getPool()
): Promise<PlaylistRecord | null> {
  const result = await db.query<{ id: string }>(
    `UPDATE playlists
     SET youtube_title = $2, metadata_refreshed_at = $3
     WHERE id = $1
     RETURNING id`,
    [playlistId, title, metadataRefreshedAt]
  )
  if (!result.rows[0]) return null
  return getPlaylistById(playlistId, db)
}

export async function updateLastSyncedAt(
  playlistId: string,
  timestamp: Date,
  db: Queryable = getPool()
): Promise<boolean> {
  const result = await db.query<{ id: string }>(
    'UPDATE playlists SET last_synced_at = $2 WHERE id = $1 RETURNING id',
    [playlistId, timestamp]
  )
  return result.rows.length > 0
}

/** Idempotent category-playlist link. Returns true only when a new link was inserted. */
export async function addPlaylistToCategory(
  playlistId: string,
  categoryId: string,
  db: Queryable = getPool()
): Promise<boolean> {
  const result = await db.query<{ playlist_id: string }>(
    `INSERT INTO category_playlists (category_id, playlist_id)
     VALUES ($2, $1)
     ON CONFLICT (category_id, playlist_id) DO NOTHING
     RETURNING playlist_id`,
    [playlistId, categoryId]
  )
  return result.rows.length > 0
}

/** Remove one category-playlist link. The playlist and category rows are kept. */
export async function removePlaylistFromCategory(
  playlistId: string,
  categoryId: string,
  db: Queryable = getPool()
): Promise<boolean> {
  const result = await db.query<{ playlist_id: string }>(
    `DELETE FROM category_playlists
     WHERE playlist_id = $1 AND category_id = $2
     RETURNING playlist_id`,
    [playlistId, categoryId]
  )
  return result.rows.length > 0
}

export async function listCategoryPlaylists(
  categoryId: string,
  db: Queryable = getPool()
): Promise<PlaylistRecord[]> {
  const result = await db.query<PlaylistRow>(
    `${PLAYLIST_SELECT}
     JOIN category_playlists filter_cp ON filter_cp.playlist_id = pl.id AND filter_cp.category_id = $1
     ORDER BY filter_cp.added_at ASC, pl.id ASC`,
    [categoryId]
  )
  return result.rows.map(mapPlaylistRow)
}

export async function deletePlaylistRow(
  playlistId: string,
  db: Queryable = getPool()
): Promise<boolean> {
  const result = await db.query<{ id: string }>(
    'DELETE FROM playlists WHERE id = $1 RETURNING id',
    [playlistId]
  )
  return result.rows.length > 0
}

/** Retention cleanup: clear expired playlist titles and refresh timestamps. */
export async function clearExpiredPlaylistMetadata(
  cutoff: Date,
  db: Queryable = getPool()
): Promise<number> {
  const result = await db.query(
    `UPDATE playlists
     SET youtube_title = NULL, metadata_refreshed_at = NULL
     WHERE (youtube_title IS NOT NULL AND metadata_refreshed_at IS NULL)
        OR (metadata_refreshed_at IS NOT NULL AND metadata_refreshed_at < $1)`,
    [cutoff]
  )
  return result.rowCount ?? 0
}
