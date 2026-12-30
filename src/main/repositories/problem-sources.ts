import { getPool, type Queryable } from '../db/connection'
import type { TutorialSource } from '../../shared/types/problem'

export type ProblemSourceOrigin = 'manual' | 'playlist' | 'youtube_import'

export interface ProblemSourceRow {
  id: string
  problem_id: string
  playlist_id: string | null
  youtube_video_id: string | null
  video_url: string | null
  position: number | null
  created_at: Date
  api_refreshed_at: Date | null
  origin: ProblemSourceOrigin
}

export interface PlaylistProblemSourceRow extends ProblemSourceRow {
  problem_title: string
}

export const PROBLEM_SOURCE_COLUMNS = `id, problem_id, playlist_id, youtube_video_id, video_url, position, created_at, api_refreshed_at, origin`

export function mapProblemSourceRow(row: ProblemSourceRow): TutorialSource {
  return {
    id: row.id,
    problemId: row.problem_id,
    playlistId: row.playlist_id,
    youtubeVideoId: row.youtube_video_id,
    videoUrl: row.video_url,
    position: row.position,
    createdAt: row.created_at.toISOString()
  }
}

export async function listProblemSources(
  problemId: string,
  db: Queryable = getPool()
): Promise<TutorialSource[]> {
  const result = await db.query<ProblemSourceRow>(
    `SELECT ${PROBLEM_SOURCE_COLUMNS}
     FROM problem_sources
     WHERE problem_id = $1
     ORDER BY created_at ASC, position ASC NULLS LAST, id ASC`,
    [problemId]
  )
  return result.rows.map(mapProblemSourceRow)
}

export async function getProblemSourceRow(
  sourceId: string,
  db: Queryable = getPool()
): Promise<ProblemSourceRow | null> {
  const result = await db.query<ProblemSourceRow>(
    `SELECT ${PROBLEM_SOURCE_COLUMNS} FROM problem_sources WHERE id = $1`,
    [sourceId]
  )
  return result.rows[0] ?? null
}

/** Find a duplicate manual source for the same problem, comparing URL and YouTube ID. */
export async function findManualSourceConflict(
  problemId: string,
  videoUrl: string,
  youtubeVideoId: string | null,
  excludeSourceId: string | null,
  db: Queryable = getPool()
): Promise<ProblemSourceRow | null> {
  const result = await db.query<ProblemSourceRow>(
    `SELECT ${PROBLEM_SOURCE_COLUMNS}
     FROM problem_sources
     WHERE problem_id = $1
       AND origin = 'manual'
       AND (video_url = $2 OR ($3::text IS NOT NULL AND youtube_video_id = $3))
       AND ($4::uuid IS NULL OR id <> $4)
     ORDER BY created_at ASC
     LIMIT 1`,
    [problemId, videoUrl, youtubeVideoId, excludeSourceId]
  )
  return result.rows[0] ?? null
}

export async function insertManualProblemSource(
  problemId: string,
  videoUrl: string,
  youtubeVideoId: string | null,
  db: Queryable = getPool()
): Promise<ProblemSourceRow> {
  const result = await db.query<ProblemSourceRow>(
    `INSERT INTO problem_sources (problem_id, playlist_id, youtube_video_id, video_url, origin)
     VALUES ($1, NULL, $2, $3, 'manual')
     RETURNING ${PROBLEM_SOURCE_COLUMNS}`,
    [problemId, youtubeVideoId, videoUrl]
  )
  return result.rows[0]
}

export async function updateManualProblemSourceRow(
  sourceId: string,
  videoUrl: string,
  youtubeVideoId: string | null,
  db: Queryable = getPool()
): Promise<ProblemSourceRow | null> {
  const result = await db.query<ProblemSourceRow>(
    `UPDATE problem_sources
     SET video_url = $2, youtube_video_id = $3
     WHERE id = $1 AND origin = 'manual'
     RETURNING ${PROBLEM_SOURCE_COLUMNS}`,
    [sourceId, videoUrl, youtubeVideoId]
  )
  return result.rows[0] ?? null
}

export async function deleteManualProblemSourceRow(
  sourceId: string,
  db: Queryable = getPool()
): Promise<boolean> {
  const result = await db.query<{ id: string }>(
    "DELETE FROM problem_sources WHERE id = $1 AND origin = 'manual' RETURNING id",
    [sourceId]
  )
  return result.rows.length > 0
}

/** Find the single problem-only imported source for a problem video. */
export async function findYouTubeImportSource(
  problemId: string,
  videoId: string,
  db: Queryable = getPool()
): Promise<ProblemSourceRow | null> {
  const result = await db.query<ProblemSourceRow>(
    `SELECT ${PROBLEM_SOURCE_COLUMNS}
     FROM problem_sources
     WHERE problem_id = $1 AND origin = 'youtube_import' AND youtube_video_id = $2
     LIMIT 1`,
    [problemId, videoId]
  )
  return result.rows[0] ?? null
}

export interface YouTubeImportSourceInsert {
  problemId: string
  youtubeVideoId: string
  videoUrl: string
  apiRefreshedAt: Date
}

/** Insert a problem-only imported tutorial source. Expires after the 30-day window. */
export async function insertYouTubeImportSource(
  input: YouTubeImportSourceInsert,
  db: Queryable = getPool()
): Promise<ProblemSourceRow | null> {
  const result = await db.query<ProblemSourceRow>(
    `INSERT INTO problem_sources
       (problem_id, playlist_id, youtube_video_id, video_url, api_refreshed_at, origin)
     VALUES ($1, NULL, $2, $3, $4, 'youtube_import')
     ON CONFLICT (problem_id, youtube_video_id)
       WHERE origin = 'youtube_import' AND youtube_video_id IS NOT NULL
       DO NOTHING
     RETURNING ${PROBLEM_SOURCE_COLUMNS}`,
    [input.problemId, input.youtubeVideoId, input.videoUrl, input.apiRefreshedAt]
  )
  return result.rows[0] ?? null
}

export async function updateYouTubeImportSourceRefreshedAt(
  sourceId: string,
  videoUrl: string,
  refreshedAt: Date,
  db: Queryable = getPool()
): Promise<boolean> {
  const result = await db.query<{ id: string }>(
    `UPDATE problem_sources
     SET api_refreshed_at = $3, video_url = $2
     WHERE id = $1 AND origin = 'youtube_import'
     RETURNING id`,
    [sourceId, videoUrl, refreshedAt]
  )
  return result.rows.length > 0
}

/** Find the single playlist-managed source for a playlist video. */
export async function findPlaylistSourceByVideo(
  playlistId: string,
  videoId: string,
  db: Queryable = getPool()
): Promise<ProblemSourceRow | null> {
  const result = await db.query<ProblemSourceRow>(
    `SELECT ${PROBLEM_SOURCE_COLUMNS}
     FROM problem_sources
     WHERE playlist_id = $1 AND youtube_video_id = $2
     LIMIT 1`,
    [playlistId, videoId]
  )
  return result.rows[0] ?? null
}

export interface PlaylistProblemSourceInsert {
  problemId: string
  playlistId: string
  youtubeVideoId: string
  videoUrl: string
  position: number
  apiRefreshedAt: Date
}

/** Insert a playlist-managed source. Returns null when the video already has a source. */
export async function insertPlaylistProblemSource(
  input: PlaylistProblemSourceInsert,
  db: Queryable = getPool()
): Promise<ProblemSourceRow | null> {
  const result = await db.query<ProblemSourceRow>(
    `INSERT INTO problem_sources
       (problem_id, playlist_id, youtube_video_id, video_url, position, api_refreshed_at, origin)
     VALUES ($1, $2, $3, $4, $5, $6, 'playlist')
     ON CONFLICT (playlist_id, youtube_video_id)
       WHERE playlist_id IS NOT NULL AND youtube_video_id IS NOT NULL
       DO NOTHING
     RETURNING ${PROBLEM_SOURCE_COLUMNS}`,
    [
      input.problemId,
      input.playlistId,
      input.youtubeVideoId,
      input.videoUrl,
      input.position,
      input.apiRefreshedAt
    ]
  )
  return result.rows[0] ?? null
}

/**
 * Refresh an existing playlist source. A null position keeps the stored position
 * (used for later occurrences of the same video in one confirmation).
 */
export async function updatePlaylistSourceRefreshedAt(
  sourceId: string,
  refreshedAt: Date,
  position: number | null,
  db: Queryable = getPool()
): Promise<boolean> {
  const result = await db.query<{ id: string }>(
    `UPDATE problem_sources
     SET api_refreshed_at = $2, position = COALESCE($3, position)
     WHERE id = $1 AND origin = 'playlist'
     RETURNING id`,
    [sourceId, refreshedAt, position]
  )
  return result.rows.length > 0
}

export async function listPlaylistProblemSources(
  playlistId: string,
  db: Queryable = getPool()
): Promise<PlaylistProblemSourceRow[]> {
  const result = await db.query<PlaylistProblemSourceRow>(
    `SELECT ps.id, ps.problem_id, ps.playlist_id, ps.youtube_video_id, ps.video_url,
            ps.position, ps.created_at, ps.api_refreshed_at, p.title AS problem_title
     FROM problem_sources ps
     JOIN problems p ON p.id = ps.problem_id
     WHERE ps.playlist_id = $1
     ORDER BY ps.position ASC NULLS LAST, ps.created_at ASC, ps.id ASC`,
    [playlistId]
  )
  return result.rows
}

/** Remove playlist-managed sources whose video is no longer in the refreshed playlist. */
export async function deleteStalePlaylistSources(
  playlistId: string,
  keptVideoIds: string[],
  db: Queryable = getPool()
): Promise<number> {
  const result = await db.query(
    `DELETE FROM problem_sources
     WHERE playlist_id = $1
       AND (youtube_video_id IS NULL OR NOT (youtube_video_id = ANY($2::text[])))`,
    [playlistId, keptVideoIds]
  )
  return result.rowCount ?? 0
}

/** Remove all playlist-managed tutorial sources for one playlist. Problems are kept. */
export async function deletePlaylistSourcesForPlaylist(
  playlistId: string,
  db: Queryable = getPool()
): Promise<number> {
  const result = await db.query('DELETE FROM problem_sources WHERE playlist_id = $1', [playlistId])
  return result.rowCount ?? 0
}

/** Retention cleanup: delete playlist-managed sources not refreshed before the cutoff. */
export async function deleteExpiredPlaylistSources(
  cutoff: Date,
  db: Queryable = getPool()
): Promise<number> {
  const result = await db.query(
    `DELETE FROM problem_sources
     WHERE origin IN ('playlist', 'youtube_import')
       AND (api_refreshed_at IS NULL OR api_refreshed_at < $1)`,
    [cutoff]
  )
  return result.rowCount ?? 0
}
