import { getPool, type Queryable } from '../db/connection'

const LAST_CATEGORY_KEY = 'practice.last_category_id'

export async function touchLastAttempted(
  problemId: string,
  db: Queryable = getPool()
): Promise<boolean> {
  const result = await db.query<{ id: string }>(
    `UPDATE problems
     SET last_attempted_at = now(), updated_at = now()
     WHERE id = $1
     RETURNING id`,
    [problemId]
  )
  return result.rows.length > 0
}

export async function getLastAttemptedProblemId(
  db: Queryable = getPool()
): Promise<string | null> {
  const result = await db.query<{ id: string }>(
    `SELECT id FROM problems
     WHERE last_attempted_at IS NOT NULL
     ORDER BY last_attempted_at DESC, id DESC
     LIMIT 1`
  )
  return result.rows[0]?.id ?? null
}

export async function getStoredCategoryId(db: Queryable = getPool()): Promise<string | null> {
  const result = await db.query<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = $1',
    [LAST_CATEGORY_KEY]
  )
  return result.rows[0]?.value ?? null
}

export async function setStoredCategoryId(
  categoryId: string | null,
  db: Queryable = getPool()
): Promise<void> {
  if (categoryId === null) {
    await db.query('DELETE FROM app_settings WHERE key = $1', [LAST_CATEGORY_KEY])
    return
  }
  await db.query(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [LAST_CATEGORY_KEY, categoryId]
  )
}

export async function getCategoryRef(
  categoryId: string,
  db: Queryable = getPool()
): Promise<{ id: string; name: string } | null> {
  const result = await db.query<{ id: string; name: string }>(
    'SELECT id, name FROM categories WHERE id = $1',
    [categoryId]
  )
  return result.rows[0] ?? null
}

export async function problemBelongsToCategory(
  problemId: string,
  categoryId: string,
  db: Queryable = getPool()
): Promise<boolean> {
  const result = await db.query<{ problem_id: string }>(
    'SELECT problem_id FROM category_problems WHERE category_id = $1 AND problem_id = $2',
    [categoryId, problemId]
  )
  return result.rows.length > 0
}

/** Ordered problem ids in a category (deterministic position order). */
export async function listCategoryProblemIds(
  categoryId: string,
  db: Queryable = getPool()
): Promise<string[]> {
  const result = await db.query<{ problem_id: string }>(
    `SELECT cp.problem_id
     FROM category_problems cp
     JOIN problems p ON p.id = cp.problem_id
     WHERE cp.category_id = $1
     ORDER BY cp.position ASC, cp.added_at ASC, p.id ASC`,
    [categoryId]
  )
  return result.rows.map((row) => row.problem_id)
}

/** Ordered pending problem ids in a category. */
export async function listCategoryPendingProblemIds(
  categoryId: string,
  db: Queryable = getPool()
): Promise<string[]> {
  const result = await db.query<{ problem_id: string }>(
    `SELECT cp.problem_id
     FROM category_problems cp
     JOIN problems p ON p.id = cp.problem_id
     WHERE cp.category_id = $1 AND p.is_solved = false
     ORDER BY cp.position ASC, cp.added_at ASC, p.id ASC`,
    [categoryId]
  )
  return result.rows.map((row) => row.problem_id)
}

/** Pending problems overall, least recently attempted first. */
export async function listPendingProblemIdsOverall(
  db: Queryable = getPool()
): Promise<string[]> {
  const result = await db.query<{ id: string }>(
    `SELECT id FROM problems
     WHERE is_solved = false
     ORDER BY (last_attempted_at IS NOT NULL) ASC,
              last_attempted_at ASC NULLS FIRST,
              created_at ASC,
              id ASC`
  )
  return result.rows.map((row) => row.id)
}

export async function isProblemPending(
  problemId: string,
  db: Queryable = getPool()
): Promise<boolean | null> {
  const result = await db.query<{ is_solved: boolean }>(
    'SELECT is_solved FROM problems WHERE id = $1',
    [problemId]
  )
  if (!result.rows[0]) return null
  return !result.rows[0].is_solved
}
