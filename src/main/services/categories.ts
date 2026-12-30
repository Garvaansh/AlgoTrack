import { getPool, withTransaction, type Queryable } from '../db/connection'
import { AppError } from '../errors'
import * as categoriesRepo from '../repositories/categories'
import type { CategoryDeletePreview, CategoryDeleteResult } from '../../shared/types/category'
import type { DeleteCategoryData } from '../../shared/schemas/category'

interface DeletePreviewRow {
  id: string
  name: string
  total_problems: number
  exclusive_problems: number
  deletable_problems: number
}

const PRACTICE_CATEGORY_KEY = 'practice.last_category_id'

/**
 * Count what deleting a category would remove. A problem is exclusive when it is
 * linked only to this category. An exclusive problem is protected when a saved
 * playlist still uses it, either through a playlist-managed source or a playlist
 * entry that references the problem.
 */
export async function previewCategoryDeletion(
  categoryId: string,
  db: Queryable = getPool()
): Promise<CategoryDeletePreview> {
  const result = await db.query<DeletePreviewRow>(
    `SELECT c.id, c.name,
            COUNT(cp.problem_id)::int AS total_problems,
            COUNT(cp.problem_id) FILTER (WHERE link_count.cnt = 1)::int AS exclusive_problems,
            COUNT(cp.problem_id) FILTER (
              WHERE link_count.cnt = 1
                AND NOT EXISTS (
                  SELECT 1 FROM problem_sources ps
                  WHERE ps.problem_id = cp.problem_id AND ps.playlist_id IS NOT NULL
                )
                AND NOT EXISTS (
                  SELECT 1 FROM playlist_entries pe
                  WHERE pe.problem_id = cp.problem_id AND pe.removed_at IS NULL
                )
            )::int AS deletable_problems
     FROM categories c
     LEFT JOIN category_problems cp ON cp.category_id = c.id
     LEFT JOIN LATERAL (
       SELECT COUNT(*)::int AS cnt FROM category_problems other
       WHERE other.problem_id = cp.problem_id
     ) link_count ON true
     WHERE c.id = $1
     GROUP BY c.id`,
    [categoryId]
  )
  const row = result.rows[0]
  if (!row) throw new AppError('NOT_FOUND', 'Category not found.')
  return {
    categoryId: row.id,
    name: row.name,
    totalProblems: row.total_problems,
    exclusiveProblems: row.exclusive_problems,
    deletableProblems: row.deletable_problems,
    protectedProblems: row.exclusive_problems - row.deletable_problems
  }
}

/**
 * Delete a category atomically. By default only the category and its links are
 * removed. With deleteProblems, exclusive problems not used by any saved playlist
 * are removed too. Shared and playlist-used problems are always kept. Associations
 * are revalidated inside the transaction so stale previews cannot delete more.
 */
export async function deleteCategory(input: DeleteCategoryData): Promise<CategoryDeleteResult> {
  return withTransaction(async (client) => {
    const locked = await client.query<{ id: string; name: string }>(
      'SELECT id, name FROM categories WHERE id = $1 FOR UPDATE',
      [input.id]
    )
    const category = locked.rows[0]
    if (!category) throw new AppError('NOT_FOUND', 'Category not found.')

    const preview = await previewCategoryDeletion(category.id, client)
    let deletedProblems = 0

    if (input.deleteProblems && preview.deletableProblems > 0) {
      const deleted = await client.query<{ id: string }>(
        `DELETE FROM problems p
         WHERE p.id IN (
           SELECT cp.problem_id FROM category_problems cp
           WHERE cp.category_id = $1
             AND (SELECT COUNT(*) FROM category_problems other
                  WHERE other.problem_id = cp.problem_id) = 1
             AND NOT EXISTS (
               SELECT 1 FROM problem_sources ps
               WHERE ps.problem_id = cp.problem_id AND ps.playlist_id IS NOT NULL
             )
             AND NOT EXISTS (
               SELECT 1 FROM playlist_entries pe
               WHERE pe.problem_id = cp.problem_id AND pe.removed_at IS NULL
             )
         )
         RETURNING p.id`,
        [category.id]
      )
      deletedProblems = deleted.rowCount ?? 0
    }

    await categoriesRepo.deleteCategory(category.id, client)
    await client.query('DELETE FROM app_settings WHERE key = $1 AND value = $2', [
      PRACTICE_CATEGORY_KEY,
      category.id
    ])

    return {
      categoryId: category.id,
      name: category.name,
      deletedProblems,
      keptSharedProblems: preview.exclusiveProblems - preview.deletableProblems,
      keptProtectedProblems: preview.protectedProblems
    }
  })
}
