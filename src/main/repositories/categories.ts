import { getPool, type Queryable } from '../db/connection'
import { AppError, pgErrorCode } from '../errors'
import { toProgressSummary, type CategoryWithProgress } from '../../shared/types/category'
import type { CreateCategoryData, UpdateCategoryData } from '../../shared/schemas/category'

interface CategoryRow {
  id: string
  name: string
  created_at: Date
  updated_at: Date
}

interface CategoryStatsRow extends CategoryRow {
  total: number
  solved: number
}

const CATEGORY_COLUMNS = 'c.id, c.name, c.created_at, c.updated_at'

function mapCategoryWithProgress(row: CategoryStatsRow): CategoryWithProgress {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    progress: toProgressSummary(row.total, row.solved)
  }
}

/** List all categories with aggregate progress, ordered by name. */
export async function listCategories(db: Queryable = getPool()): Promise<CategoryWithProgress[]> {
  const result = await db.query<CategoryStatsRow>(
    `SELECT ${CATEGORY_COLUMNS},
            COUNT(cp.problem_id)::int AS total,
            COUNT(cp.problem_id) FILTER (WHERE p.is_solved)::int AS solved
     FROM categories c
     LEFT JOIN category_problems cp ON cp.category_id = c.id
     LEFT JOIN problems p ON p.id = cp.problem_id
     GROUP BY c.id
     ORDER BY lower(c.name) ASC, c.id ASC`
  )
  return result.rows.map(mapCategoryWithProgress)
}

export async function getCategoryById(
  id: string,
  db: Queryable = getPool()
): Promise<CategoryWithProgress | null> {
  const result = await db.query<CategoryStatsRow>(
    `SELECT ${CATEGORY_COLUMNS},
            COUNT(cp.problem_id)::int AS total,
            COUNT(cp.problem_id) FILTER (WHERE p.is_solved)::int AS solved
     FROM categories c
     LEFT JOIN category_problems cp ON cp.category_id = c.id
     LEFT JOIN problems p ON p.id = cp.problem_id
     WHERE c.id = $1
     GROUP BY c.id`,
    [id]
  )
  return result.rows[0] ? mapCategoryWithProgress(result.rows[0]) : null
}

export async function categoryExists(id: string, db: Queryable = getPool()): Promise<boolean> {
  const result = await db.query<{ id: string }>('SELECT id FROM categories WHERE id = $1', [id])
  return result.rows.length > 0
}

export async function findExistingCategoryIds(
  ids: string[],
  db: Queryable = getPool()
): Promise<string[]> {
  if (ids.length === 0) return []
  const result = await db.query<{ id: string }>(
    'SELECT id FROM categories WHERE id = ANY($1::uuid[])',
    [ids]
  )
  return result.rows.map((row) => row.id)
}

export async function createCategory(
  input: CreateCategoryData,
  db: Queryable = getPool()
): Promise<CategoryWithProgress> {
  try {
    const result = await db.query<CategoryRow>(
      `INSERT INTO categories (name) VALUES ($1)
       RETURNING id, name, created_at, updated_at`,
      [input.name.trim()]
    )
    const row = result.rows[0]
    return mapCategoryWithProgress({ ...row, total: 0, solved: 0 })
  } catch (error) {
    if (pgErrorCode(error) === '23505') {
      throw new AppError('CONFLICT', 'A category with this name already exists.')
    }
    throw error
  }
}

export async function updateCategory(
  id: string,
  input: UpdateCategoryData,
  db: Queryable = getPool()
): Promise<CategoryWithProgress> {
  try {
    const result = await db.query<{ id: string }>(
      `UPDATE categories SET name = $2, updated_at = now() WHERE id = $1 RETURNING id`,
      [id, input.name.trim()]
    )
    if (result.rows.length === 0) {
      throw new AppError('NOT_FOUND', 'Category not found.')
    }
  } catch (error) {
    if (error instanceof AppError) throw error
    if (pgErrorCode(error) === '23505') {
      throw new AppError('CONFLICT', 'A category with this name already exists.')
    }
    throw error
  }
  const updated = await getCategoryById(id, db)
  if (!updated) throw new AppError('NOT_FOUND', 'Category not found.')
  return updated
}

/**
 * Delete a category. Cascades remove category-problem and category-playlist
 * associations only; canonical problems, sources, and playlists remain.
 */
export async function deleteCategory(id: string, db: Queryable = getPool()): Promise<void> {
  const result = await db.query<{ id: string }>(
    'DELETE FROM categories WHERE id = $1 RETURNING id',
    [id]
  )
  if (result.rows.length === 0) {
    throw new AppError('NOT_FOUND', 'Category not found.')
  }
}
