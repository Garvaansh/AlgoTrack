import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AppError } from '../../src/main/errors'
import * as categoriesRepo from '../../src/main/repositories/categories'
import * as problemsService from '../../src/main/services/problems'
import * as practiceService from '../../src/main/services/practice'
import { createCategoryInputSchema } from '../../src/shared/schemas/category'
import { createProblemInputSchema } from '../../src/shared/schemas/problem'
import {
  getNextPendingInputSchema,
  recordAttemptInputSchema
} from '../../src/shared/schemas/practice'
import {
  resetTestDatabase,
  setupTestDatabase,
  teardownTestDatabase,
  testDbEnabled
} from './helpers'

const MISSING_ID = '00000000-0000-4000-8000-000000000099'

const createCat = (name: string): ReturnType<typeof categoriesRepo.createCategory> =>
  categoriesRepo.createCategory(createCategoryInputSchema.parse({ name }))
const createProblem = (
  input: Record<string, unknown>
): ReturnType<typeof problemsService.createProblem> =>
  problemsService.createProblem(createProblemInputSchema.parse(input))
const recordAttempt = (
  problemId: string,
  categoryId?: string | null
): ReturnType<typeof practiceService.recordAttempt> =>
  practiceService.recordAttempt(recordAttemptInputSchema.parse({ problemId, categoryId }))
const nextPending = (
  input: Record<string, unknown> = {}
): ReturnType<typeof practiceService.getNextPending> =>
  practiceService.getNextPending(getNextPendingInputSchema.parse(input))

async function expectAppError(promise: Promise<unknown>, code: string): Promise<AppError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(AppError)
    expect((error as AppError).code).toBe(code)
    return error as AppError
  }
  throw new Error(`Expected AppError ${code}, but the call succeeded.`)
}

describe.skipIf(!testDbEnabled)('practice integration', () => {
  beforeAll(async () => {
    await setupTestDatabase()
  })

  afterAll(async () => {
    await teardownTestDatabase()
  })

  beforeEach(async () => {
    await resetTestDatabase()
  })

  it('records an attempt without changing solved state and keeps the original solved_at', async () => {
    const problem = await createProblem({ title: 'Two Sum' })
    const attempted = await recordAttempt(problem.id)
    expect(attempted.isSolved).toBe(false)
    expect(attempted.solvedAt).toBeNull()
    expect(attempted.lastAttemptedAt).not.toBeNull()

    await problemsService.setProblemSolved({ id: problem.id, isSolved: true })
    const solved = await problemsService.getProblem(problem.id)
    expect(solved.isSolved).toBe(true)
    expect(solved.solvedAt).not.toBeNull()

    const afterAttempt = await recordAttempt(problem.id)
    expect(afterAttempt.isSolved).toBe(true)
    expect(afterAttempt.solvedAt).toBe(solved.solvedAt)
  })

  it('validates problem, category, and membership', async () => {
    const graphs = await createCat('Graphs')
    const trees = await createCat('Trees')
    const problem = await createProblem({ title: 'Two Sum', categoryIds: [graphs.id] })

    await expectAppError(recordAttempt(MISSING_ID), 'NOT_FOUND')
    await expectAppError(recordAttempt(problem.id, MISSING_ID), 'NOT_FOUND')
    await expectAppError(recordAttempt(problem.id, trees.id), 'INVALID_INPUT')

    const attempted = await recordAttempt(problem.id, graphs.id)
    expect(attempted.id).toBe(problem.id)
    const resume = await practiceService.getResumeContext()
    expect(resume.category).toEqual({ id: graphs.id, name: 'Graphs' })
  })

  it('returns resume context with the last attempted problem and next pending in category order', async () => {
    const graphs = await createCat('Graphs')
    const first = await createProblem({ title: 'First', categoryIds: [graphs.id] })
    const second = await createProblem({ title: 'Second', categoryIds: [graphs.id] })
    const third = await createProblem({ title: 'Third', categoryIds: [graphs.id] })

    const emptyResume = await practiceService.getResumeContext()
    expect(emptyResume.lastAttempted).toBeNull()
    expect(emptyResume.nextPending?.id).toBe(first.id)
    expect(emptyResume.nextPendingCategory).toBeNull()

    await recordAttempt(second.id, graphs.id)
    const resume = await practiceService.getResumeContext()
    expect(resume.lastAttempted?.id).toBe(second.id)
    expect(resume.lastAttemptedAt).not.toBeNull()
    expect(resume.category?.name).toBe('Graphs')
    expect(resume.nextPending?.id).toBe(third.id)
    expect(resume.nextPendingCategory?.name).toBe('Graphs')

    // The final pending problem wraps back to the first pending problem.
    await recordAttempt(third.id, graphs.id)
    const wrapped = await practiceService.getResumeContext()
    expect(wrapped.nextPending?.id).toBe(first.id)

    // Solved anchors advance to the next pending problem.
    await recordAttempt(first.id, graphs.id)
    await problemsService.setProblemSolved({ id: first.id, isSolved: true })
    const afterSolved = await practiceService.getResumeContext()
    expect(afterSolved.nextPending?.id).toBe(second.id)
    expect(second.id).not.toBe(third.id)
  })

  it('returns no next pending problem when all problems are solved or the category is empty', async () => {
    const emptyCategory = await createCat('Empty')
    const graphs = await createCat('Graphs')
    const problem = await createProblem({
      title: 'Solved',
      categoryIds: [graphs.id],
      isSolved: true
    })

    const emptyNext = await nextPending({ categoryId: emptyCategory.id })
    expect(emptyNext.problem).toBeNull()

    await recordAttempt(problem.id, graphs.id)
    const resume = await practiceService.getResumeContext()
    expect(resume.lastAttempted?.id).toBe(problem.id)
    expect(resume.nextPending).toBeNull()
  })

  it('handles deleted categories and deleted problems gracefully', async () => {
    const graphs = await createCat('Graphs')
    const other = await createCat('Other')
    const victim = await createProblem({ title: 'Victim', categoryIds: [graphs.id] })
    const remaining = await createProblem({ title: 'Remaining', categoryIds: [graphs.id] })
    await createProblem({ title: 'Elsewhere', categoryIds: [other.id] })

    await recordAttempt(victim.id, graphs.id)
    await problemsService.deleteProblem(victim.id)
    const afterProblemDelete = await practiceService.getResumeContext()
    expect(afterProblemDelete.lastAttempted).toBeNull()
    expect(afterProblemDelete.category?.id).toBe(graphs.id)
    expect(afterProblemDelete.nextPending?.id).toBe(remaining.id)

    await recordAttempt(remaining.id, graphs.id)
    await categoriesRepo.deleteCategory(graphs.id)
    const afterCategoryDelete = await practiceService.getResumeContext()
    expect(afterCategoryDelete.category).toBeNull()
    expect(afterCategoryDelete.lastAttempted?.id).toBe(remaining.id)
    expect(afterCategoryDelete.nextPending?.id).not.toBe(remaining.id)
    expect(afterCategoryDelete.nextPending).not.toBeNull()

    await expectAppError(nextPending({ categoryId: graphs.id }), 'NOT_FOUND')
  })

  it('supports overall next pending ordering and explicit anchors', async () => {
    const first = await createProblem({ title: 'First' })
    const second = await createProblem({ title: 'Second' })
    const third = await createProblem({ title: 'Third' })

    const initial = await nextPending({})
    expect(initial.problem?.id).toBe(first.id)
    expect(initial.category).toBeNull()

    await recordAttempt(first.id)
    const afterFirst = await nextPending({})
    expect(afterFirst.problem?.id).toBe(second.id)

    await recordAttempt(second.id)
    const anchored = await nextPending({ afterProblemId: first.id })
    expect(anchored.problem?.id).toBe(third.id)

    await problemsService.setProblemSolved({ id: third.id, isSolved: true })
    // Pending problems: first (attempted earlier) and second (last attempted).
    // The overall order is least recently attempted first, so first comes next.
    const pendingOnly = await nextPending({})
    expect(pendingOnly.problem?.id).toBe(first.id)
  })
})
