import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AppError } from '../../src/main/errors'
import { getPool } from '../../src/main/db/connection'
import * as categoriesRepo from '../../src/main/repositories/categories'
import * as problemsService from '../../src/main/services/problems'
import * as sourcesService from '../../src/main/services/problem-sources'
import {
  createCategoryInputSchema,
  updateCategoryInputSchema
} from '../../src/shared/schemas/category'
import {
  createProblemInputSchema,
  problemListFiltersSchema,
  updateProblemInputSchema
} from '../../src/shared/schemas/problem'
import { createProblemSourceInputSchema } from '../../src/shared/schemas/problem-source'
import {
  resetTestDatabase,
  setupTestDatabase,
  teardownTestDatabase,
  testDbEnabled
} from './helpers'

const MISSING_ID = '00000000-0000-4000-8000-000000000001'

const createCat = (name: string): ReturnType<typeof createCategoryInputSchema.parse> =>
  createCategoryInputSchema.parse({ name })
const renameCat = (id: string, name: string): ReturnType<typeof updateCategoryInputSchema.parse> =>
  updateCategoryInputSchema.parse({ id, name })
const createProblem = (
  input: Record<string, unknown>
): ReturnType<typeof problemsService.createProblem> =>
  problemsService.createProblem(createProblemInputSchema.parse(input))
const updateProblem = (
  input: Record<string, unknown>
): ReturnType<typeof problemsService.updateProblem> =>
  problemsService.updateProblem(updateProblemInputSchema.parse(input))
const listProblems = (
  filters: Record<string, unknown> = {}
): ReturnType<typeof problemsService.listProblems> =>
  problemsService.listProblems(problemListFiltersSchema.parse(filters))

async function expectAppError(promise: Promise<unknown>, code: string): Promise<AppError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(AppError)
    const appError = error as AppError
    expect(appError.code).toBe(code)
    return appError
  }
  throw new Error(`Expected an AppError with code ${code}, but the call succeeded.`)
}

async function countRows(table: string): Promise<number> {
  const result = await getPool().query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM ${table}`
  )
  return result.rows[0].count
}

describe.skipIf(!testDbEnabled)('backend integration', () => {
  beforeAll(async () => {
    await setupTestDatabase()
  })

  afterAll(async () => {
    await teardownTestDatabase()
  })

  beforeEach(async () => {
    await resetTestDatabase()
  })

  describe('Scenario A — category lifecycle', () => {
    it('creates, renames, lists, and rejects duplicate names case-insensitively', async () => {
      const backtracking = await categoriesRepo.createCategory(createCat('  Backtracking  '))
      expect(backtracking.name).toBe('Backtracking')
      expect(backtracking.progress).toEqual({
        total: 0,
        solved: 0,
        pending: 0,
        completionPercentage: 0
      })

      const graphs = await categoriesRepo.createCategory(createCat('Graphs'))
      const renamed = await categoriesRepo.updateCategory(
        graphs.id,
        renameCat(graphs.id, 'Graph Algorithms')
      )
      expect(renamed.name).toBe('Graph Algorithms')
      expect(renamed.progress.total).toBe(0)

      const list = await categoriesRepo.listCategories()
      expect(list.map((category) => category.name)).toEqual(['Backtracking', 'Graph Algorithms'])

      await expectAppError(categoriesRepo.createCategory(createCat('backtracking')), 'CONFLICT')
      await expectAppError(
        categoriesRepo.updateCategory(renamed.id, renameCat(renamed.id, '  BACKTRACKING ')),
        'CONFLICT'
      )
      await expectAppError(
        categoriesRepo.getCategoryById(MISSING_ID).then((value) => {
          if (!value) throw new AppError('NOT_FOUND', 'Category not found.')
          return value
        }),
        'NOT_FOUND'
      )
      await expectAppError(
        categoriesRepo.updateCategory(MISSING_ID, renameCat(MISSING_ID, 'X')),
        'NOT_FOUND'
      )
      await expectAppError(categoriesRepo.deleteCategory(MISSING_ID), 'NOT_FOUND')
      expect(await categoriesRepo.getCategoryById(backtracking.id)).not.toBeNull()
    })

    it('allows renaming a category to a different capitalization of its own name', async () => {
      const created = await categoriesRepo.createCategory(createCat('graphs'))
      const renamed = await categoriesRepo.updateCategory(
        created.id,
        renameCat(created.id, 'Graphs')
      )
      expect(renamed.name).toBe('Graphs')
      expect((await categoriesRepo.getCategoryById(created.id))?.name).toBe('Graphs')
    })
  })

  describe('Scenario B — problem lifecycle', () => {
    it('creates a minimal problem with safe defaults and links a category', async () => {
      const category = await categoriesRepo.createCategory(createCat('Backtracking'))
      const problem = await createProblem({
        title: '  Word Search  ',
        platform: 'leetcode',
        platformProblemId: '',
        problemUrl: 'https://leetcode.com/problems/word-search/description/',
        difficulty: 'medium',
        tutorialUrl: 'https://youtu.be/dQw4w9WgXcQ',
        categoryIds: [category.id]
      })
      expect(problem).toMatchObject({
        title: 'Word Search',
        normalizedTitle: 'word search',
        platform: 'leetcode',
        slug: 'word-search',
        problemUrl: 'https://leetcode.com/problems/word-search/',
        difficulty: 'medium',
        isSolved: false,
        solvedAt: null
      })
      expect(problem.categories).toEqual([{ id: category.id, name: 'Backtracking' }])
      expect(problem.sources).toHaveLength(1)
      expect(problem.sources[0]).toMatchObject({
        playlistId: null,
        youtubeVideoId: 'dQw4w9WgXcQ',
        videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
      })

      const categoryAfter = await categoriesRepo.getCategoryById(category.id)
      expect(categoryAfter?.progress).toEqual({
        total: 1,
        solved: 0,
        pending: 1,
        completionPercentage: 0
      })
    })

    it('creates a title-only problem without URL, difficulty, platform id, or category', async () => {
      const problem = await createProblem({ title: 'Just A Title' })
      expect(problem).toMatchObject({
        title: 'Just A Title',
        platform: 'unspecified',
        platformProblemId: null,
        slug: null,
        problemUrl: null,
        difficulty: null,
        isSolved: false,
        categories: [],
        sources: []
      })
      expect(problem.solvedAt).toBeNull()
    })

    it('updates metadata without resetting completion state, sources, or positions', async () => {
      const backtracking = await categoriesRepo.createCategory(createCat('Backtracking'))
      const graphs = await categoriesRepo.createCategory(createCat('Graphs'))
      const problem = await createProblem({
        title: 'Word Search',
        platform: 'leetcode',
        problemUrl: 'https://leetcode.com/problems/word-search/',
        tutorialUrl: 'https://youtu.be/dQw4w9WgXcQ',
        categoryIds: [backtracking.id],
        isSolved: true
      })
      const solvedAt = problem.solvedAt
      expect(solvedAt).not.toBeNull()

      const pool = getPool()
      const before = await pool.query<{
        category_id: string
        position: number
        added_at: Date
      }>('SELECT category_id, position, added_at FROM category_problems WHERE problem_id = $1', [
        problem.id
      ])

      const updated = await updateProblem({
        id: problem.id,
        difficulty: 'hard',
        categoryIds: [backtracking.id, graphs.id]
      })
      expect(updated.difficulty).toBe('hard')
      expect(updated.title).toBe('Word Search')
      expect(updated.problemUrl).toBe('https://leetcode.com/problems/word-search/')
      expect(updated.slug).toBe('word-search')
      expect(updated.isSolved).toBe(true)
      expect(updated.solvedAt).toBe(solvedAt)
      expect(updated.sources).toHaveLength(1)
      expect(updated.categories.map((category) => category.name)).toEqual([
        'Backtracking',
        'Graphs'
      ])

      const after = await pool.query<{
        category_id: string
        position: number
        added_at: Date
      }>('SELECT category_id, position, added_at FROM category_problems WHERE problem_id = $1', [
        problem.id
      ])
      const retained = after.rows.find((row) => row.category_id === backtracking.id)
      const original = before.rows.find((row) => row.category_id === backtracking.id)
      expect(retained?.position).toBe(original?.position)
      expect(retained?.added_at.toISOString()).toBe(original?.added_at.toISOString())
    })

    it('recalculates derived fields when URL changes and clears them when cleared', async () => {
      const problem = await createProblem({
        title: 'Kadane',
        platform: 'geeksforgeeks',
        problemUrl: 'https://www.geeksforgeeks.org/problems/kadane/1'
      })
      expect(problem.platform).toBe('geeksforgeeks')
      expect(problem.slug).toBe('kadane')

      const moved = await updateProblem({
        id: problem.id,
        problemUrl: 'https://www.naukri.com/code360/problems/two-sum_673154'
      })
      expect(moved.platform).toBe('code360')
      expect(moved.slug).toBe('two-sum')
      expect(moved.platformProblemId).toBe('673154')
      expect(moved.problemUrl).toBe('https://www.naukri.com/code360/problems/two-sum_673154')

      const cleared = await updateProblem({ id: problem.id, problemUrl: null })
      expect(cleared.problemUrl).toBeNull()
      expect(cleared.slug).toBeNull()
      expect(cleared.platformProblemId).toBeNull()
      expect(cleared.platform).toBe('code360')
    })
  })

  describe('Scenario C — duplicate prevention', () => {
    it('rejects equivalent LeetCode URLs and returns the existing problem', async () => {
      const first = await createProblem({
        title: 'Two Sum',
        platform: 'leetcode',
        problemUrl: 'https://leetcode.com/problems/two-sum/description/'
      })
      const error = await expectAppError(
        createProblem({
          title: 'Two Sum Again',
          platform: 'leetcode',
          problemUrl: 'https://leetcode.com/problems/two-sum/'
        }),
        'CONFLICT'
      )
      expect(error.details).toMatchObject({
        conflictFields: ['problemUrl'],
        existingProblems: [{ id: first.id, title: 'Two Sum', isSolved: false }]
      })
      const all = await listProblems()
      expect(all).toHaveLength(1)
    })

    it('rejects duplicate platform identifiers', async () => {
      const first = await createProblem({
        title: 'Code360 Problem',
        platform: 'code360',
        platformProblemId: '673154'
      })
      const error = await expectAppError(
        createProblem({
          title: 'Other Title',
          platform: 'code360',
          platformProblemId: '673154'
        }),
        'CONFLICT'
      )
      expect(error.details).toMatchObject({
        conflictFields: ['platformProblemId'],
        existingProblems: [{ id: first.id }]
      })
    })

    it('reports both existing records when URL and identifier conflict with different problems', async () => {
      const urlOwner = await createProblem({
        title: 'URL Owner',
        platform: 'leetcode',
        platformProblemId: '100',
        problemUrl: 'https://leetcode.com/problems/url-owner/'
      })
      const idOwner = await createProblem({
        title: 'ID Owner',
        platform: 'leetcode',
        platformProblemId: '200',
        problemUrl: 'https://leetcode.com/problems/id-owner/'
      })
      const error = await expectAppError(
        createProblem({
          title: 'Ambiguous',
          platform: 'leetcode',
          platformProblemId: '200',
          problemUrl: 'https://leetcode.com/problems/url-owner/'
        }),
        'CONFLICT'
      )
      const details = error.details as {
        conflictFields: string[]
        existingProblems: Array<{ id: string }>
      }
      expect(details.conflictFields.sort()).toEqual(['platformProblemId', 'problemUrl'])
      expect(details.existingProblems.map((item) => item.id).sort()).toEqual(
        [urlOwner.id, idOwner.id].sort()
      )
    })

    it('rejects updates that conflict with another problem and leaves the record unchanged', async () => {
      const first = await createProblem({
        title: 'First',
        platform: 'leetcode',
        problemUrl: 'https://leetcode.com/problems/first/'
      })
      const second = await createProblem({
        title: 'Second',
        platform: 'leetcode',
        problemUrl: 'https://leetcode.com/problems/second/'
      })
      await expectAppError(
        updateProblem({
          id: second.id,
          problemUrl: 'https://leetcode.com/problems/first/description/'
        }),
        'CONFLICT'
      )
      const stored = await problemsService.getProblem(second.id)
      expect(stored.problemUrl).toBe('https://leetcode.com/problems/second/')
      expect(stored.title).toBe('Second')
      expect(first.title).toBe('First')
    })

    it('does not enforce uniqueness on normalized titles', async () => {
      const a = await createProblem({ title: 'Word Search' })
      const b = await createProblem({ title: 'word search' })
      expect(a.id).not.toBe(b.id)
      expect(a.normalizedTitle).toBe(b.normalizedTitle)
    })

    it('does not merge the same slug from different platforms automatically', async () => {
      const leetcode = await createProblem({
        title: 'Two Sum',
        platform: 'leetcode',
        problemUrl: 'https://leetcode.com/problems/two-sum/'
      })
      const gfg = await createProblem({
        title: 'Two Sum',
        platform: 'geeksforgeeks',
        problemUrl: 'https://www.geeksforgeeks.org/problems/two-sum/1'
      })
      expect(leetcode.id).not.toBe(gfg.id)
      expect(await countRows('problems')).toBe(2)
    })
  })

  describe('Scenario D — shared completion state', () => {
    it('shares solved state across categories and keeps solved_at on repeated solves', async () => {
      const backtracking = await categoriesRepo.createCategory(createCat('Backtracking'))
      const graphs = await categoriesRepo.createCategory(createCat('Graph Algorithms'))
      const problem = await createProblem({
        title: 'Word Search',
        categoryIds: [backtracking.id, graphs.id]
      })

      const solved = await problemsService.setProblemSolved({ id: problem.id, isSolved: true })
      expect(solved.isSolved).toBe(true)
      expect(solved.solvedAt).not.toBeNull()

      for (const categoryId of [backtracking.id, graphs.id]) {
        const category = await categoriesRepo.getCategoryById(categoryId)
        expect(category?.progress).toEqual({
          total: 1,
          solved: 1,
          pending: 0,
          completionPercentage: 100
        })
      }
      expect(await problemsService.getProblemStats()).toEqual({
        total: 1,
        solved: 1,
        pending: 0,
        completionPercentage: 100
      })

      const repeated = await problemsService.setProblemSolved({ id: problem.id, isSolved: true })
      expect(repeated.solvedAt).toBe(solved.solvedAt)
      expect(repeated.updatedAt).toBe(solved.updatedAt)

      const pending = await problemsService.setProblemSolved({ id: problem.id, isSolved: false })
      expect(pending.isSolved).toBe(false)
      expect(pending.solvedAt).toBeNull()

      for (const categoryId of [backtracking.id, graphs.id]) {
        const category = await categoriesRepo.getCategoryById(categoryId)
        expect(category?.progress.solved).toBe(0)
        expect(category?.progress.pending).toBe(1)
        expect(category?.progress.completionPercentage).toBe(0)
      }

      const repeatedPending = await problemsService.setProblemSolved({
        id: problem.id,
        isSolved: false
      })
      expect(repeatedPending.solvedAt).toBeNull()
      expect(repeatedPending.updatedAt).toBe(pending.updatedAt)

      await expectAppError(
        problemsService.setProblemSolved({ id: MISSING_ID, isSolved: true }),
        'NOT_FOUND'
      )
    })

    it('counts canonical problems once in overall stats, including uncategorized ones', async () => {
      const backtracking = await categoriesRepo.createCategory(createCat('Backtracking'))
      const graphs = await categoriesRepo.createCategory(createCat('Graphs'))
      const shared = await createProblem({
        title: 'Shared',
        tutorialUrl: 'https://youtu.be/dQw4w9WgXcQ',
        categoryIds: [backtracking.id, graphs.id]
      })
      await sourcesService.addManualProblemSource(
        createProblemSourceInputSchema.parse({
          problemId: shared.id,
          videoUrl: 'https://example.org/extra-tutorial'
        })
      )
      await createProblem({ title: 'Uncategorized' })
      await createProblem({ title: 'Solved', isSolved: true })

      expect(await problemsService.getProblemStats()).toEqual({
        total: 3,
        solved: 1,
        pending: 2,
        completionPercentage: 33
      })
      const backtrackingSummary = await categoriesRepo.getCategoryById(backtracking.id)
      expect(backtrackingSummary?.progress.total).toBe(1)
      expect(backtrackingSummary?.progress.completionPercentage).toBe(0)
    })
  })

  describe('Scenario E — safe deletion', () => {
    it('removes a problem from one category without affecting the problem or other categories', async () => {
      const backtracking = await categoriesRepo.createCategory(createCat('Backtracking'))
      const graphs = await categoriesRepo.createCategory(createCat('Graph Algorithms'))
      const problem = await createProblem({
        title: 'Word Search',
        categoryIds: [backtracking.id, graphs.id],
        tutorialUrl: 'https://youtu.be/dQw4w9WgXcQ'
      })

      const removed = await problemsService.removeProblemFromCategory({
        problemId: problem.id,
        categoryId: backtracking.id
      })
      expect(removed.categories.map((category) => category.id)).toEqual([graphs.id])

      await expectAppError(
        problemsService.removeProblemFromCategory({
          problemId: problem.id,
          categoryId: backtracking.id
        }),
        'NOT_FOUND'
      )

      const graphsAfter = await categoriesRepo.getCategoryById(graphs.id)
      expect(graphsAfter?.progress.total).toBe(1)
      const all = await listProblems()
      expect(all.map((item) => item.id)).toEqual([problem.id])
      expect(all[0].sources).toHaveLength(1)
    })

    it('deleting a category keeps canonical problems, sources, and playlists', async () => {
      const category = await categoriesRepo.createCategory(createCat('Graph Algorithms'))
      const problem = await createProblem({
        title: 'Word Search',
        categoryIds: [category.id],
        tutorialUrl: 'https://youtu.be/dQw4w9WgXcQ'
      })
      const pool = getPool()
      const playlist = await pool.query<{ id: string }>(
        `INSERT INTO playlists (youtube_playlist_id, playlist_url)
         VALUES ('PLtest123', 'https://www.youtube.com/playlist?list=PLtest123') RETURNING id`
      )
      await pool.query(
        'INSERT INTO category_playlists (category_id, playlist_id) VALUES ($1, $2)',
        [category.id, playlist.rows[0].id]
      )

      await categoriesRepo.deleteCategory(category.id)

      expect(await countRows('categories')).toBe(0)
      expect(await countRows('category_problems')).toBe(0)
      expect(await countRows('category_playlists')).toBe(0)
      expect(await countRows('playlists')).toBe(1)
      expect(await countRows('problems')).toBe(1)
      expect(await countRows('problem_sources')).toBe(1)

      const stored = await problemsService.getProblem(problem.id)
      expect(stored.categories).toEqual([])
      expect(stored.sources).toHaveLength(1)
    })

    it('deletes a problem globally with its associations and sources', async () => {
      const category = await categoriesRepo.createCategory(createCat('Backtracking'))
      const problem = await createProblem({
        title: 'Word Search',
        categoryIds: [category.id],
        tutorialUrl: 'https://youtu.be/dQw4w9WgXcQ'
      })
      await problemsService.deleteProblem(problem.id)

      expect(await countRows('problems')).toBe(0)
      expect(await countRows('category_problems')).toBe(0)
      expect(await countRows('problem_sources')).toBe(0)
      expect(await countRows('categories')).toBe(1)
      expect((await categoriesRepo.getCategoryById(category.id))?.progress.total).toBe(0)
      await expectAppError(problemsService.getProblem(problem.id), 'NOT_FOUND')
      await expectAppError(problemsService.deleteProblem(problem.id), 'NOT_FOUND')
    })
  })

  describe('category-problem relationships', () => {
    it('supports multiple categories, idempotent adds, deterministic order, and replacement', async () => {
      const backtracking = await categoriesRepo.createCategory(createCat('Backtracking'))
      const graphs = await categoriesRepo.createCategory(createCat('Graphs'))
      const first = await createProblem({ title: 'First' })
      const second = await createProblem({ title: 'Second' })
      const third = await createProblem({ title: 'Third' })

      await problemsService.addProblemToCategory({
        problemId: first.id,
        categoryId: backtracking.id
      })
      await problemsService.addProblemToCategory({
        problemId: second.id,
        categoryId: backtracking.id
      })
      await problemsService.addProblemToCategory({
        problemId: first.id,
        categoryId: backtracking.id
      })
      await problemsService.addProblemToCategory({
        problemId: third.id,
        categoryId: backtracking.id
      })

      const inCategory = await listProblems({ categoryId: backtracking.id })
      expect(inCategory.map((item) => item.title)).toEqual(['First', 'Second', 'Third'])
      expect(inCategory[0].categories.map((category) => category.name)).toEqual(['Backtracking'])

      await problemsService.addProblemToCategory({
        problemId: first.id,
        categoryId: graphs.id
      })
      const firstUpdated = await problemsService.getProblem(first.id)
      expect(firstUpdated.categories.map((category) => category.name).sort()).toEqual([
        'Backtracking',
        'Graphs'
      ])

      const replaced = await problemsService.setProblemCategories({
        problemId: first.id,
        categoryIds: [graphs.id]
      })
      expect(replaced.categories.map((category) => category.id)).toEqual([graphs.id])

      await expectAppError(
        problemsService.addProblemToCategory({ problemId: first.id, categoryId: MISSING_ID }),
        'NOT_FOUND'
      )
      await expectAppError(
        problemsService.addProblemToCategory({ problemId: MISSING_ID, categoryId: graphs.id }),
        'NOT_FOUND'
      )
    })

    it('clears all category associations when given an empty list', async () => {
      const category = await categoriesRepo.createCategory(createCat('Graphs'))
      const problem = await createProblem({ title: 'Word Search', categoryIds: [category.id] })
      const cleared = await problemsService.setProblemCategories({
        problemId: problem.id,
        categoryIds: []
      })
      expect(cleared.categories).toEqual([])
      expect((await listProblems({ uncategorized: true })).map((item) => item.id)).toEqual([
        problem.id
      ])
    })
  })

  describe('Scenario F — search and filtering', () => {
    it('supports combined filters, escaping of wildcards, and no duplicate rows', async () => {
      const backtracking = await categoriesRepo.createCategory(createCat('Backtracking'))
      const graphs = await categoriesRepo.createCategory(createCat('Graphs'))

      const twoSum = await createProblem({
        title: 'Two Sum',
        platform: 'leetcode',
        problemUrl: 'https://leetcode.com/problems/two-sum/',
        difficulty: 'easy',
        categoryIds: [backtracking.id, graphs.id],
        tutorialUrl: 'https://youtu.be/dQw4w9WgXcQ'
      })
      await sourcesService.addManualProblemSource(
        createProblemSourceInputSchema.parse({
          problemId: twoSum.id,
          videoUrl: 'https://example.org/tutorial'
        })
      )
      await problemsService.setProblemSolved({ id: twoSum.id, isSolved: true })

      const wordSearch = await createProblem({
        title: 'Word Search',
        platform: 'leetcode',
        problemUrl: 'https://leetcode.com/problems/word-search/',
        difficulty: 'medium',
        categoryIds: [backtracking.id, graphs.id]
      })
      await createProblem({
        title: "Kadane's Algorithm",
        platform: 'geeksforgeeks',
        problemUrl: 'https://www.geeksforgeeks.org/problems/kadane/1',
        difficulty: 'hard',
        categoryIds: [graphs.id]
      })
      await createProblem({ title: 'Mystery Problem' })
      const wildcard = await createProblem({
        title: '100% Match_Test',
        difficulty: 'hard',
        categoryIds: [backtracking.id]
      })
      await problemsService.setProblemSolved({ id: wildcard.id, isSolved: true })

      const titles = async (filters: Record<string, unknown>): Promise<string[]> =>
        (await listProblems(filters)).map((item) => item.title)

      expect(await titles({ search: '  WORD ' })).toEqual(['Word Search'])
      expect(await titles({ search: '%' })).toEqual(['100% Match_Test'])
      expect(await titles({ search: '_' })).toEqual(['100% Match_Test'])
      expect(await titles({ search: 'two' })).toEqual(['Two Sum'])

      expect(await titles({ categoryId: backtracking.id })).toEqual([
        'Two Sum',
        'Word Search',
        '100% Match_Test'
      ])
      expect(
        await titles({ categoryId: graphs.id, platform: 'leetcode', difficulty: 'medium' })
      ).toEqual(['Word Search'])
      expect(await titles({ platform: 'leetcode', status: 'solved' })).toEqual(['Two Sum'])
      expect(await titles({ difficulty: 'unknown' })).toEqual(['Mystery Problem'])
      expect(await titles({ uncategorized: true })).toEqual(['Mystery Problem'])
      expect(await titles({ categoryId: graphs.id, difficulty: 'unknown' })).toEqual([])
      expect(await titles({ status: 'pending', categoryId: graphs.id })).toEqual([
        'Word Search',
        "Kadane's Algorithm"
      ])

      const all = await listProblems()
      expect(new Set(all.map((item) => item.id)).size).toBe(all.length)
      const twoSumRow = all.find((item) => item.id === twoSum.id)
      expect(twoSumRow?.sources).toHaveLength(2)
      expect(twoSumRow?.categories).toHaveLength(2)
      expect(wordSearch.id).not.toBe(twoSum.id)

      const repeated = await listProblems({ categoryId: graphs.id })
      expect(repeated.map((item) => item.title)).toEqual([
        'Two Sum',
        'Word Search',
        "Kadane's Algorithm"
      ])
      expect(new Set(repeated.map((item) => item.id)).size).toBe(repeated.length)
      expect(wordSearch.id).not.toBe(twoSum.id)
    })
  })

  describe('Scenario G — manual tutorial sources', () => {
    it('adds, deduplicates, updates, and removes manual tutorial links', async () => {
      const problem = await createProblem({ title: 'Tutorial Target' })
      expect(await sourcesService.listProblemSources(problem.id)).toEqual([])

      const source = await sourcesService.addManualProblemSource(
        createProblemSourceInputSchema.parse({
          problemId: problem.id,
          videoUrl: 'https://youtu.be/dQw4w9WgXcQ'
        })
      )
      expect(source).toMatchObject({
        problemId: problem.id,
        playlistId: null,
        youtubeVideoId: 'dQw4w9WgXcQ',
        videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
      })

      await expectAppError(
        sourcesService.addManualProblemSource(
          createProblemSourceInputSchema.parse({
            problemId: problem.id,
            videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30'
          })
        ),
        'CONFLICT'
      )

      const second = await sourcesService.addManualProblemSource(
        createProblemSourceInputSchema.parse({
          problemId: problem.id,
          videoUrl: 'https://example.org/notes?lesson=1'
        })
      )
      expect(second.youtubeVideoId).toBeNull()
      expect(await countRows('problem_sources')).toBe(2)

      await expectAppError(
        sourcesService.updateManualProblemSource({
          id: source.id,
          videoUrl: 'https://example.org/notes?lesson=1'
        }),
        'CONFLICT'
      )

      const updated = await sourcesService.updateManualProblemSource({
        id: source.id,
        videoUrl: 'https://www.youtube.com/shorts/abcdefghijk'
      })
      expect(updated).toMatchObject({
        youtubeVideoId: 'abcdefghijk',
        videoUrl: 'https://www.youtube.com/watch?v=abcdefghijk'
      })

      await sourcesService.removeManualProblemSource(second.id)
      expect(await countRows('problem_sources')).toBe(1)
      await expectAppError(sourcesService.removeManualProblemSource(second.id), 'NOT_FOUND')
      await expectAppError(
        sourcesService.updateManualProblemSource({
          id: MISSING_ID,
          videoUrl: 'https://example.org'
        }),
        'NOT_FOUND'
      )
      await expectAppError(
        sourcesService.addManualProblemSource({
          problemId: MISSING_ID,
          videoUrl: 'https://example.org'
        }),
        'NOT_FOUND'
      )
      await expectAppError(
        sourcesService.addManualProblemSource({
          problemId: problem.id,
          videoUrl: 'ftp://example.org'
        }),
        'INVALID_INPUT'
      )

      const unchanged = await problemsService.getProblem(problem.id)
      expect(unchanged.title).toBe('Tutorial Target')
      expect(unchanged.isSolved).toBe(false)
      expect(unchanged.sources).toHaveLength(1)
    })

    it('does not allow manual operations to modify playlist-managed sources', async () => {
      const problem = await createProblem({ title: 'Playlist Target' })
      const pool = getPool()
      const playlist = await pool.query<{ id: string }>(
        `INSERT INTO playlists (youtube_playlist_id, playlist_url)
         VALUES ('PLmanaged', 'https://www.youtube.com/playlist?list=PLmanaged') RETURNING id`
      )
      const managed = await pool.query<{ id: string }>(
        `INSERT INTO problem_sources (problem_id, playlist_id, youtube_video_id, video_url, position)
         VALUES ($1, $2, 'zzzzzzzzzzz', 'https://www.youtube.com/watch?v=zzzzzzzzzzz', 0) RETURNING id`,
        [problem.id, playlist.rows[0].id]
      )

      const listed = await sourcesService.listProblemSources(problem.id)
      expect(listed).toHaveLength(1)
      expect(listed[0].playlistId).toBe(playlist.rows[0].id)

      await expectAppError(
        sourcesService.updateManualProblemSource({
          id: managed.rows[0].id,
          videoUrl: 'https://example.org/replacement'
        }),
        'CONFLICT'
      )
      await expectAppError(sourcesService.removeManualProblemSource(managed.rows[0].id), 'CONFLICT')
      expect(await countRows('problem_sources')).toBe(1)

      await expectAppError(sourcesService.listProblemSources(MISSING_ID), 'NOT_FOUND')
    })
  })

  describe('Scenario H — transaction rollback', () => {
    it('leaves no partial problem or association when creation fails', async () => {
      const category = await categoriesRepo.createCategory(createCat('Backtracking'))
      await expectAppError(
        createProblem({
          title: 'Broken',
          categoryIds: [category.id, MISSING_ID],
          tutorialUrl: 'https://youtu.be/dQw4w9WgXcQ'
        }),
        'NOT_FOUND'
      )
      expect(await countRows('problems')).toBe(0)
      expect(await countRows('category_problems')).toBe(0)
      expect(await countRows('problem_sources')).toBe(0)
    })

    it('leaves existing data unchanged when an update fails', async () => {
      const backtracking = await categoriesRepo.createCategory(createCat('Backtracking'))
      const graphs = await categoriesRepo.createCategory(createCat('Graphs'))
      const problem = await createProblem({
        title: 'Stable',
        difficulty: 'easy',
        categoryIds: [backtracking.id],
        tutorialUrl: 'https://youtu.be/dQw4w9WgXcQ'
      })

      await expectAppError(
        updateProblem({
          id: problem.id,
          title: 'Changed',
          difficulty: 'hard',
          categoryIds: [graphs.id, MISSING_ID]
        }),
        'NOT_FOUND'
      )

      const stored = await problemsService.getProblem(problem.id)
      expect(stored.title).toBe('Stable')
      expect(stored.difficulty).toBe('easy')
      expect(stored.categories.map((category) => category.id)).toEqual([backtracking.id])
      expect(stored.sources).toHaveLength(1)
    })
  })
})
