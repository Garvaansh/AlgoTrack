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
  study: {
    entryCount: number
    watchedCount: number
    problemCount: number
    solvedCount: number
  }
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
  entry_count: number
  watched_count: number
  problem_count: number
  solved_count: number
}

const STUDY_COUNTS_SELECT = `
  (SELECT COUNT(*)::int FROM playlist_entries pe
   WHERE pe.playlist_id = pl.id AND pe.removed_at IS NULL) AS entry_count,
  (SELECT COUNT(*)::int FROM playlist_entries pe
   WHERE pe.playlist_id = pl.id AND pe.removed_at IS NULL AND pe.is_watched) AS watched_count,
  (SELECT COUNT(DISTINCT pe.problem_id)::int FROM playlist_entries pe
   WHERE pe.playlist_id = pl.id AND pe.removed_at IS NULL
     AND pe.problem_id IS NOT NULL) AS problem_count,
  (SELECT COUNT(DISTINCT pe.problem_id)::int FROM playlist_entries pe
   JOIN problems p ON p.id = pe.problem_id
   WHERE pe.playlist_id = pl.id AND pe.removed_at IS NULL AND p.is_solved) AS solved_count
`

const PLAYLIST_SELECT = `
  SELECT pl.id, pl.youtube_playlist_id, pl.playlist_url, pl.youtube_title,
         pl.metadata_refreshed_at, pl.created_at, pl.last_synced_at,
         (SELECT COALESCE(array_agg(cp.category_id ORDER BY cp.added_at ASC), '{}'::uuid[])
          FROM category_playlists cp
          WHERE cp.playlist_id = pl.id) AS category_ids,
         ${STUDY_COUNTS_SELECT}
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
    categoryIds: row.category_ids ?? [],
    study: {
      entryCount: row.entry_count,
      watchedCount: row.watched_count,
      problemCount: row.problem_count,
      solvedCount: row.solved_count
    }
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

export interface PlaylistEntryRow {
  id: string
  playlist_id: string
  position: number
  youtube_video_id: string | null
  video_url: string | null
  youtube_title: string | null
  api_refreshed_at: Date | null
  problem_id: string | null
  is_watched: boolean
  watched_at: Date | null
  removed_at: Date | null
  created_at: Date
  updated_at: Date
}

export interface PlaylistEntryWithProblemRow extends PlaylistEntryRow {
  problem_title: string | null
  problem_url: string | null
  is_solved: boolean | null
}

const ENTRY_COLUMNS = `pe.id, pe.playlist_id, pe.position, pe.youtube_video_id, pe.video_url,
  pe.youtube_title, pe.api_refreshed_at, pe.problem_id, pe.is_watched, pe.watched_at,
  pe.removed_at, pe.created_at, pe.updated_at`

export async function listActivePlaylistEntries(
  playlistId: string,
  db: Queryable = getPool()
): Promise<PlaylistEntryWithProblemRow[]> {
  const result = await db.query<PlaylistEntryWithProblemRow>(
    `SELECT ${ENTRY_COLUMNS}, p.title AS problem_title, p.problem_url, p.is_solved
     FROM playlist_entries pe
     LEFT JOIN problems p ON p.id = pe.problem_id
     WHERE pe.playlist_id = $1 AND pe.removed_at IS NULL
     ORDER BY pe.position ASC, pe.created_at ASC, pe.id ASC`,
    [playlistId]
  )
  return result.rows
}

export async function getPlaylistEntryById(
  entryId: string,
  db: Queryable = getPool()
): Promise<PlaylistEntryWithProblemRow | null> {
  const result = await db.query<PlaylistEntryWithProblemRow>(
    `SELECT ${ENTRY_COLUMNS}, p.title AS problem_title, p.problem_url, p.is_solved
     FROM playlist_entries pe
     LEFT JOIN problems p ON p.id = pe.problem_id
     WHERE pe.id = $1 AND pe.removed_at IS NULL`,
    [entryId]
  )
  return result.rows[0] ?? null
}

export async function setPlaylistEntryWatchedRow(
  entryId: string,
  watched: boolean,
  db: Queryable = getPool()
): Promise<boolean> {
  const result = await db.query<{ id: string }>(
    `UPDATE playlist_entries
     SET is_watched = $2,
         watched_at = CASE WHEN $2 THEN COALESCE(watched_at, now()) ELSE NULL END,
         updated_at = now()
     WHERE id = $1 AND removed_at IS NULL
     RETURNING id`,
    [entryId, watched]
  )
  return result.rows.length > 0
}

export interface PlaylistEntrySyncItem {
  videoId: string
  videoUrl: string
  title: string | null
  position: number
  problemId: string | null
}

/**
 * Update complete playlist membership for one playlist inside a transaction.
 * Rows are keyed by video id (then by position when API metadata had expired).
 * Local study state (is_watched) is preserved. Entries whose video left the
 * playlist are marked removed and their API-derived fields are cleared.
 */
export async function syncPlaylistEntries(
  playlistId: string,
  items: PlaylistEntrySyncItem[],
  refreshedAt: Date,
  db: Queryable = getPool()
): Promise<void> {
  const existingResult = await db.query<PlaylistEntryRow>(
    `SELECT ${ENTRY_COLUMNS} FROM playlist_entries pe
     WHERE pe.playlist_id = $1 AND pe.removed_at IS NULL
     ORDER BY pe.position ASC, pe.created_at ASC, pe.id ASC`,
    [playlistId]
  )
  const existing = existingResult.rows
  const used = new Set<string>()
  const seenVideoIds = new Map<string, number>()

  for (const item of items) {
    const occurrence = seenVideoIds.get(item.videoId) ?? 0
    seenVideoIds.set(item.videoId, occurrence + 1)

    const sameVideo = existing.filter(
      (row) => !used.has(row.id) && row.youtube_video_id === item.videoId
    )
    let match: PlaylistEntryRow | null =
      sameVideo[occurrence] ?? sameVideo[sameVideo.length - 1] ?? null
    if (!match) {
      // Recovery after retention cleanup: match an expired row by position.
      const expiredAtPosition = existing.find(
        (row) =>
          !used.has(row.id) &&
          row.youtube_video_id === null &&
          row.position === item.position &&
          (row.problem_id === null || item.problemId === null || row.problem_id === item.problemId)
      )
      match = expiredAtPosition ?? null
    }

    if (match) {
      used.add(match.id)
      await db.query(
        `UPDATE playlist_entries
         SET position = $2, youtube_video_id = $3, video_url = $4, youtube_title = $5,
             api_refreshed_at = $6, problem_id = COALESCE($7, problem_id),
             removed_at = NULL, updated_at = now()
         WHERE id = $1`,
        [
          match.id,
          item.position,
          item.videoId,
          item.videoUrl,
          item.title,
          refreshedAt,
          item.problemId
        ]
      )
    } else {
      await db.query(
        `INSERT INTO playlist_entries
           (playlist_id, position, youtube_video_id, video_url, youtube_title,
            api_refreshed_at, problem_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          playlistId,
          item.position,
          item.videoId,
          item.videoUrl,
          item.title,
          refreshedAt,
          item.problemId
        ]
      )
    }
  }

  for (const row of existing) {
    if (used.has(row.id)) continue
    await db.query(
      `UPDATE playlist_entries
       SET removed_at = now(), youtube_video_id = NULL, video_url = NULL,
           youtube_title = NULL, api_refreshed_at = NULL, updated_at = now()
       WHERE id = $1`,
      [row.id]
    )
  }
}

/**
 * Retention cleanup for playlist entries: clear API-derived fields but keep local
 * study state (watched flag) and canonical problem links.
 */
export async function clearExpiredPlaylistEntryMetadata(
  cutoff: Date,
  db: Queryable = getPool()
): Promise<number> {
  const result = await db.query(
    `UPDATE playlist_entries
     SET youtube_title = NULL, video_url = NULL, youtube_video_id = NULL,
         api_refreshed_at = NULL, updated_at = now()
     WHERE removed_at IS NULL
       AND (api_refreshed_at IS NULL OR api_refreshed_at < $1)
       AND (youtube_video_id IS NOT NULL OR video_url IS NOT NULL OR youtube_title IS NOT NULL)`,
    [cutoff]
  )
  return result.rowCount ?? 0
}
