import { getPool, type Queryable } from '../db/connection'
import type { TutorialSource } from '../../shared/types/problem'

export interface ProblemSourceRow {
  id: string
  problem_id: string
  playlist_id: string | null
  youtube_video_id: string | null
  video_url: string | null
  position: number | null
  created_at: Date
}

export const PROBLEM_SOURCE_COLUMNS = `id, problem_id, playlist_id, youtube_video_id, video_url, position, created_at`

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
       AND playlist_id IS NULL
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
    `INSERT INTO problem_sources (problem_id, playlist_id, youtube_video_id, video_url)
     VALUES ($1, NULL, $2, $3)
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
     WHERE id = $1 AND playlist_id IS NULL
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
    'DELETE FROM problem_sources WHERE id = $1 AND playlist_id IS NULL RETURNING id',
    [sourceId]
  )
  return result.rows.length > 0
}
