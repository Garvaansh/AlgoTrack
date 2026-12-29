import { getPool, type Queryable } from '../db/connection'
import type {
  Difficulty,
  Problem,
  ProblemCategoryRef,
  ProblemListFilters,
  ProblemPlatform,
  ProblemWithRelations,
  TutorialSource
} from '../../shared/types/problem'

export interface ProblemRow {
  id: string
  title: string
  normalized_title: string
  platform: ProblemPlatform
  platform_problem_id: string | null
  slug: string | null
  problem_url: string | null
  difficulty: Difficulty | null
  is_solved: boolean
  solved_at: Date | null
  last_attempted_at: Date | null
  created_at: Date
  updated_at: Date
}

const PROBLEM_COLUMNS = `p.id, p.title, p.normalized_title, p.platform, p.platform_problem_id,
  p.slug, p.problem_url, p.difficulty, p.is_solved, p.solved_at, p.last_attempted_at,
  p.created_at, p.updated_at`

export function mapProblemRow(row: ProblemRow): Problem {
  return {
    id: row.id,
    title: row.title,
    normalizedTitle: row.normalized_title,
    platform: row.platform,
    platformProblemId: row.platform_problem_id,
    slug: row.slug,
    problemUrl: row.problem_url,
    difficulty: row.difficulty,
    isSolved: row.is_solved,
    solvedAt: row.solved_at ? row.solved_at.toISOString() : null,
    lastAttemptedAt: row.last_attempted_at ? row.last_attempted_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString()
  }
}

export type ProblemProvenance = 'manual' | 'playlist_import'

export interface ProblemInsert {
  title: string
  normalizedTitle: string
  platform: ProblemPlatform
  platformProblemId: string | null
  slug: string | null
  problemUrl: string | null
  difficulty: Difficulty | null
  isSolved: boolean
  provenance?: ProblemProvenance
}

export interface ProblemMutableFields {
  title: string
  normalizedTitle: string
  platform: ProblemPlatform
  platformProblemId: string | null
  slug: string | null
  problemUrl: string | null
  difficulty: Difficulty | null
}

interface CategoryRefRow {
  problem_id: string
  id: string
  name: string
}

interface SourceRow {
  id: string
  problem_id: string
  playlist_id: string | null
  youtube_video_id: string | null
  video_url: string | null
  position: number | null
  created_at: Date
}

function mapSourceRow(row: SourceRow): TutorialSource {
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

function escapeLikePattern(value: string): string {
  return value.replace(/[!%_]/g, (char) => `!${char}`)
}

/** Attach categories and tutorial sources to problem rows without N+1 queries. */
async function attachRelations(
  problems: Problem[],
  db: Queryable
): Promise<ProblemWithRelations[]> {
  if (problems.length === 0) return []
  const ids = problems.map((problem) => problem.id)

  // Run sequentially so a transaction client (one connection) never has two active queries.
  const categoryResult = await db.query<CategoryRefRow>(
    `SELECT cp.problem_id, c.id, c.name
     FROM category_problems cp
     JOIN categories c ON c.id = cp.category_id
     WHERE cp.problem_id = ANY($1::uuid[])
     ORDER BY cp.position ASC, cp.added_at ASC, lower(c.name) ASC, c.id ASC`,
    [ids]
  )
  const sourceResult = await db.query<SourceRow>(
    `SELECT id, problem_id, playlist_id, youtube_video_id, video_url, position, created_at
     FROM problem_sources
     WHERE problem_id = ANY($1::uuid[])
     ORDER BY created_at ASC, position ASC NULLS LAST, id ASC`,
    [ids]
  )

  const categoriesByProblem = new Map<string, ProblemCategoryRef[]>()
  for (const row of categoryResult.rows) {
    const list = categoriesByProblem.get(row.problem_id) ?? []
    list.push({ id: row.id, name: row.name })
    categoriesByProblem.set(row.problem_id, list)
  }

  const sourcesByProblem = new Map<string, TutorialSource[]>()
  for (const row of sourceResult.rows) {
    const list = sourcesByProblem.get(row.problem_id) ?? []
    list.push(mapSourceRow(row))
    sourcesByProblem.set(row.problem_id, list)
  }

  return problems.map((problem) => ({
    ...problem,
    categories: categoriesByProblem.get(problem.id) ?? [],
    sources: sourcesByProblem.get(problem.id) ?? []
  }))
}

export async function getProblemRowById(
  id: string,
  db: Queryable = getPool()
): Promise<ProblemRow | null> {
  const result = await db.query<ProblemRow>(
    `SELECT ${PROBLEM_COLUMNS} FROM problems p WHERE p.id = $1`,
    [id]
  )
  return result.rows[0] ?? null
}

export async function getProblemById(
  id: string,
  db: Queryable = getPool()
): Promise<ProblemWithRelations | null> {
  const row = await getProblemRowById(id, db)
  if (!row) return null
  const [problem] = await attachRelations([mapProblemRow(row)], db)
  return problem ?? null
}

export async function problemExists(id: string, db: Queryable = getPool()): Promise<boolean> {
  const result = await db.query<{ id: string }>('SELECT id FROM problems WHERE id = $1', [id])
  return result.rows.length > 0
}

/**
 * List problems with optional filters.
 * Default order for all problems: most recently updated first, then id.
 * Inside a category: category position, then added time, title, and id.
 */
export async function listProblems(
  filters: ProblemListFilters = {},
  db: Queryable = getPool()
): Promise<ProblemWithRelations[]> {
  const conditions: string[] = []
  const params: unknown[] = []
  const addParam = (value: unknown): string => {
    params.push(value)
    return `$${params.length}`
  }

  let join = ''
  if (filters.categoryId) {
    const placeholder = addParam(filters.categoryId)
    join = `JOIN category_problems scp ON scp.problem_id = p.id AND scp.category_id = ${placeholder}`
  }
  if (filters.search) {
    const placeholder = addParam(`%${escapeLikePattern(filters.search)}%`)
    conditions.push(`p.title ILIKE ${placeholder} ESCAPE '!'`)
  }
  if (filters.uncategorized) {
    conditions.push(
      'NOT EXISTS (SELECT 1 FROM category_problems ucp WHERE ucp.problem_id = p.id)'
    )
  }
  if (filters.platform) {
    conditions.push(`p.platform = ${addParam(filters.platform)}`)
  }
  if (filters.difficulty) {
    if (filters.difficulty === 'unknown') {
      conditions.push('p.difficulty IS NULL')
    } else {
      conditions.push(`p.difficulty = ${addParam(filters.difficulty)}`)
    }
  }
  if (filters.status === 'solved') {
    conditions.push('p.is_solved = true')
  } else if (filters.status === 'pending') {
    conditions.push('p.is_solved = false')
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  const orderBy = filters.categoryId
    ? 'scp.position ASC NULLS LAST, scp.added_at ASC NULLS LAST, lower(p.title) ASC, p.id ASC'
    : 'p.updated_at DESC, p.id ASC'

  const result = await db.query<ProblemRow>(
    `SELECT ${PROBLEM_COLUMNS}
     FROM problems p
     ${join}
     ${where}
     ORDER BY ${orderBy}`,
    params
  )
  return attachRelations(result.rows.map(mapProblemRow), db)
}

export async function createProblemRow(
  input: ProblemInsert,
  db: Queryable = getPool()
): Promise<ProblemRow> {
  const result = await db.query<ProblemRow>(
    `INSERT INTO problems
       (title, normalized_title, platform, platform_problem_id, slug, problem_url,
        difficulty, is_solved, solved_at, provenance)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $8 THEN now() ELSE NULL END, $9)
     RETURNING id, title, normalized_title, platform, platform_problem_id, slug,
       problem_url, difficulty, is_solved, solved_at, last_attempted_at, created_at, updated_at`,
    [
      input.title,
      input.normalizedTitle,
      input.platform,
      input.platformProblemId,
      input.slug,
      input.problemUrl,
      input.difficulty,
      input.isSolved,
      input.provenance ?? 'manual'
    ]
  )
  return result.rows[0]
}

/** Update metadata only. Completion state and timestamps for progress are untouched. */
export async function updateProblemRow(
  id: string,
  fields: ProblemMutableFields,
  db: Queryable = getPool()
): Promise<ProblemRow | null> {
  const result = await db.query<ProblemRow>(
    `UPDATE problems SET
       title = $2,
       normalized_title = $3,
       platform = $4,
       platform_problem_id = $5,
       slug = $6,
       problem_url = $7,
       difficulty = $8,
       updated_at = now()
     WHERE id = $1
     RETURNING id, title, normalized_title, platform, platform_problem_id, slug,
       problem_url, difficulty, is_solved, solved_at, last_attempted_at, created_at, updated_at`,
    [
      id,
      fields.title,
      fields.normalizedTitle,
      fields.platform,
      fields.platformProblemId,
      fields.slug,
      fields.problemUrl,
      fields.difficulty
    ]
  )
  return result.rows[0] ?? null
}

export async function deleteProblemRow(id: string, db: Queryable = getPool()): Promise<boolean> {
  const result = await db.query<{ id: string }>(
    'DELETE FROM problems WHERE id = $1 RETURNING id',
    [id]
  )
  return result.rows.length > 0
}

export async function setProblemSolvedRow(
  id: string,
  isSolved: boolean,
  db: Queryable = getPool()
): Promise<ProblemRow | null> {
  const result = await db.query<ProblemRow>(
    `UPDATE problems SET
       is_solved = $2,
       solved_at = CASE WHEN $2 THEN COALESCE(solved_at, now()) ELSE NULL END,
       updated_at = CASE WHEN is_solved IS DISTINCT FROM $2 THEN now() ELSE updated_at END
     WHERE id = $1
     RETURNING id, title, normalized_title, platform, platform_problem_id, slug,
       problem_url, difficulty, is_solved, solved_at, last_attempted_at, created_at, updated_at`,
    [id, isSolved]
  )
  return result.rows[0] ?? null
}

export async function findByCanonicalUrl(
  url: string,
  db: Queryable = getPool()
): Promise<ProblemRow | null> {
  const result = await db.query<ProblemRow>(
    `SELECT ${PROBLEM_COLUMNS} FROM problems p WHERE p.problem_url = $1`,
    [url]
  )
  return result.rows[0] ?? null
}

export async function findByPlatformIdentifier(
  platform: ProblemPlatform,
  platformProblemId: string,
  db: Queryable = getPool()
): Promise<ProblemRow | null> {
  const result = await db.query<ProblemRow>(
    `SELECT ${PROBLEM_COLUMNS} FROM problems p
     WHERE p.platform = $1 AND p.platform_problem_id = $2`,
    [platform, platformProblemId]
  )
  return result.rows[0] ?? null
}

/** Find problems by platform and slug. Slug is not unique in the schema, so all rows are returned. */
export async function findByPlatformSlug(
  platform: ProblemPlatform,
  slug: string,
  db: Queryable = getPool()
): Promise<ProblemRow[]> {
  const result = await db.query<ProblemRow>(
    `SELECT ${PROBLEM_COLUMNS} FROM problems p
     WHERE p.platform = $1 AND p.slug = $2
     ORDER BY p.created_at ASC, p.id ASC
     LIMIT 10`,
    [platform, slug]
  )
  return result.rows
}

export async function getProblemRowsByIds(
  ids: string[],
  db: Queryable = getPool()
): Promise<ProblemRow[]> {
  if (ids.length === 0) return []
  const result = await db.query<ProblemRow>(
    `SELECT ${PROBLEM_COLUMNS} FROM problems p WHERE p.id = ANY($1::uuid[])`,
    [ids]
  )
  return result.rows
}

export async function getProblemsWithRelationsByIds(
  ids: string[],
  db: Queryable = getPool()
): Promise<ProblemWithRelations[]> {
  if (ids.length === 0) return []
  const rows = await getProblemRowsByIds(ids, db)
  return attachRelations(rows.map(mapProblemRow), db)
}

export async function getOverallCounts(
  db: Queryable = getPool()
): Promise<{ total: number; solved: number }> {
  const result = await db.query<{ total: number; solved: number }>(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE is_solved)::int AS solved
     FROM problems`
  )
  return result.rows[0] ?? { total: 0, solved: 0 }
}

export async function listProblemCategories(
  problemId: string,
  db: Queryable = getPool()
): Promise<ProblemCategoryRef[]> {
  const result = await db.query<CategoryRefRow>(
    `SELECT cp.problem_id, c.id, c.name
     FROM category_problems cp
     JOIN categories c ON c.id = cp.category_id
     WHERE cp.problem_id = $1
     ORDER BY cp.position ASC, cp.added_at ASC, lower(c.name) ASC, c.id ASC`,
    [problemId]
  )
  return result.rows.map((row) => ({ id: row.id, name: row.name }))
}

/**
 * Idempotent association insert. Existing associations keep their position and added time.
 * Returns true only when a new association row was inserted.
 */
export async function insertCategoryProblem(
  problemId: string,
  categoryId: string,
  db: Queryable = getPool()
): Promise<boolean> {
  const result = await db.query<{ problem_id: string }>(
    `INSERT INTO category_problems (category_id, problem_id, position)
     SELECT $2, $1, COALESCE(MAX(position) + 1, 0)
     FROM category_problems
     WHERE category_id = $2
     ON CONFLICT (category_id, problem_id) DO NOTHING
     RETURNING problem_id`,
    [problemId, categoryId]
  )
  return result.rows.length > 0
}

export async function removeCategoryProblem(
  problemId: string,
  categoryId: string,
  db: Queryable = getPool()
): Promise<boolean> {
  const result = await db.query<{ problem_id: string }>(
    'DELETE FROM category_problems WHERE category_id = $1 AND problem_id = $2 RETURNING problem_id',
    [categoryId, problemId]
  )
  return result.rows.length > 0
}

/**
 * Replace category associations for a problem. Retained associations keep their
 * position and added time. New associations are appended to each category.
 */
export async function replaceProblemCategories(
  problemId: string,
  categoryIds: string[],
  db: Queryable = getPool()
): Promise<void> {
  await db.query(
    `DELETE FROM category_problems
     WHERE problem_id = $1 AND NOT (category_id = ANY($2::uuid[]))`,
    [problemId, categoryIds]
  )
  if (categoryIds.length === 0) return
  await db.query(
    `INSERT INTO category_problems (category_id, problem_id, position)
     SELECT cid, $1, COALESCE((SELECT MAX(position) + 1 FROM category_problems WHERE category_id = cid), 0)
     FROM unnest($2::uuid[]) AS cid
     ON CONFLICT (category_id, problem_id) DO NOTHING`,
    [problemId, categoryIds]
  )
}
