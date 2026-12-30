import { withTransaction, type Queryable } from '../db/connection'
import { AppError } from '../errors'
import * as practiceRepo from '../repositories/practice'
import * as problemsRepo from '../repositories/problems'
import type { ProblemCategoryRef, ProblemWithRelations } from '../../shared/types/problem'
import type { PracticeNextPending, PracticeResume } from '../../shared/types/practice'
import type { GetNextPendingData, RecordAttemptData } from '../../shared/schemas/practice'

async function resolveExistingCategory(
  categoryId: string | null,
  db?: Queryable
): Promise<ProblemCategoryRef | null> {
  if (!categoryId) return null
  return practiceRepo.getCategoryRef(categoryId, db)
}

function pickNextInCategory(
  problemIds: string[],
  pendingIds: string[],
  anchorProblemId: string | null
): string | null {
  if (pendingIds.length === 0) return null
  if (anchorProblemId) {
    const anchorIndex = problemIds.indexOf(anchorProblemId)
    if (anchorIndex >= 0) {
      const pendingSet = new Set(pendingIds)
      // The first pending problem strictly after the anchor in category order.
      for (let index = anchorIndex + 1; index < problemIds.length; index += 1) {
        const candidate = problemIds[index]
        if (pendingSet.has(candidate)) return candidate
      }
    }
  }
  return pendingIds[0]
}

async function findNextPending(
  category: ProblemCategoryRef | null,
  anchorProblemId: string | null,
  db?: Queryable
): Promise<{ category: ProblemCategoryRef | null; problemId: string | null }> {
  if (category) {
    const [problemIds, pendingIds] = await Promise.all([
      practiceRepo.listCategoryProblemIds(category.id, db),
      practiceRepo.listCategoryPendingProblemIds(category.id, db)
    ])
    return {
      category,
      problemId: pickNextInCategory(problemIds, pendingIds, anchorProblemId)
    }
  }
  const [pendingIds, anchorPending] = await Promise.all([
    practiceRepo.listPendingProblemIdsOverall(db),
    anchorProblemId ? practiceRepo.isProblemPending(anchorProblemId, db) : Promise.resolve(null)
  ])
  const withoutAnchor = anchorProblemId
    ? pendingIds.filter((id) => id !== anchorProblemId)
    : pendingIds
  if (withoutAnchor.length > 0) {
    return { category: null, problemId: withoutAnchor[0] }
  }
  // Only the anchor remains pending: offer it again instead of returning nothing.
  if (anchorProblemId && anchorPending === true) {
    return { category: null, problemId: anchorProblemId }
  }
  return { category: null, problemId: null }
}

async function loadProblem(
  id: string | null,
  db?: Queryable
): Promise<ProblemWithRelations | null> {
  if (!id) return null
  return problemsRepo.getProblemById(id, db)
}

/**
 * Record an explicit practice attempt.
 * Updates last_attempted_at only. It never changes solved state or solved_at.
 * A category context is verified and stored when provided; omitting it clears context.
 */
export async function recordAttempt(
  input: RecordAttemptData
): Promise<ProblemWithRelations> {
  return withTransaction(async (client) => {
    if (!(await problemsRepo.problemExists(input.problemId, client))) {
      throw new AppError('NOT_FOUND', 'Problem not found.')
    }
    if (input.categoryId) {
      const category = await practiceRepo.getCategoryRef(input.categoryId, client)
      if (!category) throw new AppError('NOT_FOUND', 'Category not found.')
      const belongs = await practiceRepo.problemBelongsToCategory(
        input.problemId,
        input.categoryId,
        client
      )
      if (!belongs) {
        throw new AppError('INVALID_INPUT', 'Problem is not in this category.')
      }
    }
    const touched = await practiceRepo.touchLastAttempted(input.problemId, client)
    if (!touched) throw new AppError('NOT_FOUND', 'Problem not found.')
    await practiceRepo.setStoredCategoryId(input.categoryId, client)
    const problem = await problemsRepo.getProblemById(input.problemId, client)
    if (!problem) throw new AppError('NOT_FOUND', 'Problem not found.')
    return problem
  })
}

/** Resume context: last attempted problem, recorded category, and next pending problem. */
export async function getResumeContext(): Promise<PracticeResume> {
  const lastAttemptedId = await practiceRepo.getLastAttemptedProblemId()
  const storedCategoryId = await practiceRepo.getStoredCategoryId()
  const category = await resolveExistingCategory(storedCategoryId)

  const [lastAttempted, next] = await Promise.all([
    loadProblem(lastAttemptedId),
    findNextPending(category, lastAttemptedId)
  ])
  const nextProblem = await loadProblem(next.problemId)

  return {
    lastAttempted,
    lastAttemptedAt: lastAttempted?.lastAttemptedAt ?? null,
    category,
    nextPending: nextProblem,
    nextPendingCategory: nextProblem ? next.category : null
  }
}

/**
 * Next pending problem for an explicit category, the stored category, or all problems.
 * Explicit category ids must exist. A deleted stored category falls back to all problems.
 */
export async function getNextPending(input: GetNextPendingData): Promise<PracticeNextPending> {
  let category: ProblemCategoryRef | null

  if (input.categoryId) {
    category = await practiceRepo.getCategoryRef(input.categoryId)
    if (!category) throw new AppError('NOT_FOUND', 'Category not found.')
  } else {
    const storedCategoryId = await practiceRepo.getStoredCategoryId()
    category = await resolveExistingCategory(storedCategoryId)
  }

  const anchorId =
    input.afterProblemId ?? (await practiceRepo.getLastAttemptedProblemId())
  const next = await findNextPending(category, anchorId)
  const problem = await loadProblem(next.problemId)
  return { category: problem ? category : null, problem }
}
