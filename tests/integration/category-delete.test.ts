import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { getPool } from '../../src/main/db/connection'
import * as categoriesRepo from '../../src/main/repositories/categories'
import * as categoriesService from '../../src/main/services/categories'
import * as problemsService from '../../src/main/services/problems'
import * as practiceService from '../../src/main/services/practice'
import { createCategoryInputSchema } from '../../src/shared/schemas/category'
import { createProblemInputSchema } from '../../src/shared/schemas/problem'
import {
  resetTestDatabase,
  setupTestDatabase,
  teardownTestDatabase,
  testDbEnabled
} from './helpers'

const cat = (name: string): ReturnType<typeof categoriesRepo.createCategory> =>
  categoriesRepo.createCategory(createCategoryInputSchema.parse({ name }))

const problem = (
  title: string,
  categoryIds: string[]
): ReturnType<typeof problemsService.createProblem> =>
  problemsService.createProblem(createProblemInputSchema.parse({ title, categoryIds }))

describe.skipIf(!testDbEnabled)('category deletion integration', () => {
  beforeAll(async () => {
    await setupTestDatabase()
  })
  afterAll(async () => {
    await teardownTestDatabase()
  })
  beforeEach(async () => {
    await resetTestDatabase()
  })

  it('deletes only the category by default and keeps problems and progress', async () => {
    const category = await cat('Backtracking')
    const item = await problem('Word Search', [category.id])
    const solved = await problemsService.setProblemSolved({ id: item.id, isSolved: true })

    const preview = await categoriesService.previewCategoryDeletion(category.id)
    expect(preview).toMatchObject({
      totalProblems: 1,
      exclusiveProblems: 1,
      deletableProblems: 1,
      protectedProblems: 0
    })

    const result = await categoriesService.deleteCategory({
      id: category.id,
      deleteProblems: false
    })
    expect(result).toMatchObject({ categoryId: category.id, deletedProblems: 0 })
    expect(await categoriesRepo.listCategories()).toHaveLength(0)
    const stored = await problemsService.getProblem(item.id)
    expect(stored.isSolved).toBe(true)
    expect(stored.solvedAt).toBe(solved.solvedAt)
    expect(stored.categories).toEqual([])
  })

  it('deletes exclusive problems, keeps shared and playlist-used problems', async () => {
    const backtracking = await cat('Backtracking')
    const graphs = await cat('Graphs')
    const exclusive = await problem('N-Queens', [backtracking.id])
    const shared = await problem('Word Search', [backtracking.id, graphs.id])
    const protectedItem = await problem('Sudoku Solver', [backtracking.id])
    const entryProtected = await problem('Rat in a Maze', [backtracking.id])

    const pool = getPool()
    const playlist = await pool.query<{ id: string }>(
      `INSERT INTO playlists (youtube_playlist_id, playlist_url)
       VALUES ('PLprotect', 'https://www.youtube.com/playlist?list=PLprotect') RETURNING id`
    )
    await pool.query(
      `INSERT INTO problem_sources
         (problem_id, playlist_id, youtube_video_id, video_url, position)
       VALUES ($1, $2, 'vid00000001', 'https://www.youtube.com/watch?v=vid00000001', 0)`,
      [protectedItem.id, playlist.rows[0].id]
    )
    await pool.query(
      `INSERT INTO playlist_entries
         (playlist_id, position, youtube_video_id, video_url, youtube_title, problem_id)
       VALUES ($1, 1, 'vid00000002', 'https://www.youtube.com/watch?v=vid00000002', 'Maze', $2)`,
      [playlist.rows[0].id, entryProtected.id]
    )

    const preview = await categoriesService.previewCategoryDeletion(backtracking.id)
    expect(preview).toMatchObject({
      totalProblems: 4,
      exclusiveProblems: 3,
      deletableProblems: 1,
      protectedProblems: 2
    })

    const result = await categoriesService.deleteCategory({
      id: backtracking.id,
      deleteProblems: true
    })
    expect(result.deletedProblems).toBe(1)
    expect(await problemsService.getProblem(exclusive.id).catch(() => null)).toBeNull()
    const keptShared = await problemsService.getProblem(shared.id)
    expect(keptShared.categories.map((category) => category.id)).toEqual([graphs.id])
    const keptProtected = await problemsService.getProblem(protectedItem.id)
    expect(keptProtected.categories).toEqual([])
    expect(keptProtected.sources).toHaveLength(1)
    const keptEntryProtected = await problemsService.getProblem(entryProtected.id)
    expect(keptEntryProtected.categories).toEqual([])
    expect(await categoriesRepo.getCategoryById(backtracking.id)).toBeNull()
  })

  it('handles empty categories clearly', async () => {
    const category = await cat('Empty')
    const preview = await categoriesService.previewCategoryDeletion(category.id)
    expect(preview).toMatchObject({
      totalProblems: 0,
      exclusiveProblems: 0,
      deletableProblems: 0,
      protectedProblems: 0
    })
    const result = await categoriesService.deleteCategory({
      id: category.id,
      deleteProblems: true
    })
    expect(result.deletedProblems).toBe(0)
    expect(await categoriesRepo.listCategories()).toHaveLength(0)
  })

  it('revalidates associations inside the transaction when they changed after preview', async () => {
    const first = await cat('First')
    const second = await cat('Second')
    const item = await problem('Combination Sum', [first.id])

    const preview = await categoriesService.previewCategoryDeletion(first.id)
    expect(preview.deletableProblems).toBe(1)

    // The problem becomes shared after the preview was prepared.
    await problemsService.addProblemToCategory({ problemId: item.id, categoryId: second.id })

    const result = await categoriesService.deleteCategory({
      id: first.id,
      deleteProblems: true
    })
    expect(result.deletedProblems).toBe(0)
    const kept = await problemsService.getProblem(item.id)
    expect(kept.categories.map((category) => category.id)).toEqual([second.id])
  })

  it('rolls back the whole deletion when the transaction fails', async () => {
    const category = await cat('Rollback')
    const item = await problem('Palindrome Partitioning', [category.id])
    const pool = getPool()
    await pool.query(
      `CREATE OR REPLACE FUNCTION algotrack_test_fail_category_delete() RETURNS trigger AS $$
       BEGIN RAISE EXCEPTION 'forced category delete failure'; END; $$ LANGUAGE plpgsql`
    )
    await pool.query(
      `CREATE TRIGGER algotrack_test_fail_category_delete
       BEFORE DELETE ON categories FOR EACH ROW
       EXECUTE FUNCTION algotrack_test_fail_category_delete()`
    )
    try {
      await expect(
        categoriesService.deleteCategory({ id: category.id, deleteProblems: true })
      ).rejects.toThrow(/forced category delete failure/)
    } finally {
      await pool.query('DROP TRIGGER IF EXISTS algotrack_test_fail_category_delete ON categories')
      await pool.query('DROP FUNCTION IF EXISTS algotrack_test_fail_category_delete()')
    }
    expect(await categoriesRepo.getCategoryById(category.id)).not.toBeNull()
    const stored = await problemsService.getProblem(item.id)
    expect(stored.categories.map((c) => c.id)).toEqual([category.id])
  })

  it('clears stale resume category references when the category is deleted', async () => {
    const category = await cat('Resume')
    const item = await problem('Two Sum', [category.id])
    await practiceService.recordAttempt({ problemId: item.id, categoryId: category.id })
    expect((await practiceService.getResumeContext()).category?.id).toBe(category.id)

    await categoriesService.deleteCategory({ id: category.id, deleteProblems: false })

    const storedCategory = await getPool().query<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = 'practice.last_category_id'"
    )
    expect(storedCategory.rows).toHaveLength(0)
    const resume = await practiceService.getResumeContext()
    expect(resume.category).toBeNull()
    expect(resume.lastAttempted?.id).toBe(item.id)
    expect(resume.nextPending?.id).toBe(item.id)
  })
})
