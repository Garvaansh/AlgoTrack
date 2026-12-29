import { getPool, withTransaction, type Queryable } from '../db/connection'
import { AppError, pgErrorCode } from '../errors'
import * as categoriesRepo from '../repositories/categories'
import * as problemsRepo from '../repositories/problems'
import * as sourcesRepo from '../repositories/problem-sources'
import {
  normalizeProblemUrl,
  normalizeTitle,
  normalizeTutorialUrl
} from '../utils/normalization'
import { toProgressSummary } from '../../shared/types/category'
import type {
  ConflictField,
  ProblemConflictDetails,
  ProblemConflictRef,
  ProblemListFilters,
  ProblemPlatform,
  ProblemStats,
  ProblemWithRelations
} from '../../shared/types/problem'
import type {
  CreateProblemData,
  ProblemCategoryInput,
  ProblemListFiltersData,
  SetProblemCategoriesData,
  SetProblemSolvedInput,
  UpdateProblemData
} from '../../shared/schemas/problem'

export interface DuplicateCandidate {
  problemUrl: string | null
  platform: ProblemPlatform
  platformProblemId: string | null
  excludeId?: string
}

export interface ConflictSearchResult {
  fields: ConflictField[]
  refs: ProblemConflictRef[]
}

export interface ProblemIdentityInput {
  title: string
  platform: ProblemPlatform
  platformProblemId: string | null
  problemUrl: string | null
}

export interface ResolvedProblemIdentity {
  title: string
  normalizedTitle: string
  platform: ProblemPlatform
  platformProblemId: string | null
  slug: string | null
  problemUrl: string | null
}

/**
 * Normalize user-supplied problem metadata into canonical identity fields.
 * Shared by manual creation and playlist import confirmation.
 */
export function resolveProblemIdentity(input: ProblemIdentityInput): ResolvedProblemIdentity {
  const normalizedTitle = normalizeTitle(input.title)
  const urlInfo = input.problemUrl ? normalizeProblemUrl(input.problemUrl) : null
  if (input.problemUrl && !urlInfo) {
    throw new AppError('INVALID_INPUT', 'Enter a valid http or https URL.')
  }
  const platform: ProblemPlatform =
    input.platform !== 'unspecified' ? input.platform : (urlInfo?.platform ?? 'unspecified')
  const urlPlatformUsable =
    urlInfo !== null && (urlInfo.platform === platform || input.platform === 'unspecified')
  const platformProblemId =
    input.platformProblemId ?? (urlPlatformUsable ? (urlInfo?.platformProblemId ?? null) : null)
  return {
    title: input.title,
    normalizedTitle,
    platform,
    platformProblemId,
    slug: urlInfo?.slug ?? null,
    problemUrl: urlInfo?.url ?? null
  }
}

function toConflictRef(row: problemsRepo.ProblemRow): ProblemConflictRef {
  return {
    id: row.id,
    title: row.title,
    platform: row.platform,
    difficulty: row.difficulty,
    problemUrl: row.problem_url,
    isSolved: row.is_solved
  }
}

export async function findProblemConflicts(
  db: Queryable,
  candidate: DuplicateCandidate
): Promise<ConflictSearchResult> {
  const fields: ConflictField[] = []
  const refs = new Map<string, ProblemConflictRef>()

  if (candidate.problemUrl) {
    const row = await problemsRepo.findByCanonicalUrl(candidate.problemUrl, db)
    if (row && row.id !== candidate.excludeId) {
      fields.push('problemUrl')
      refs.set(row.id, toConflictRef(row))
    }
  }
  if (candidate.platformProblemId) {
    const row = await problemsRepo.findByPlatformIdentifier(
      candidate.platform,
      candidate.platformProblemId,
      db
    )
    if (row && row.id !== candidate.excludeId) {
      fields.push('platformProblemId')
      refs.set(row.id, toConflictRef(row))
    }
  }
  return { fields, refs: [...refs.values()] }
}

export function buildConflictError(result: ConflictSearchResult): AppError {
  if (result.fields.length === 0 || result.refs.length === 0) {
    return new AppError('CONFLICT', 'A conflicting problem already exists.')
  }
  const details: ProblemConflictDetails = {
    conflictFields: result.fields,
    existingProblems: result.refs
  }
  const message =
    result.refs.length === 1
      ? `A matching problem already exists: ${result.refs[0].title}.`
      : 'The problem URL and platform identifier match different existing problems.'
  return new AppError('CONFLICT', message, details)
}

/** Translate unique-constraint races into the same conflict response as the pre-check. */
async function rethrowWriteConflict(
  error: unknown,
  candidate: DuplicateCandidate | null
): Promise<never> {
  if (error instanceof AppError) throw error
  if (pgErrorCode(error) !== '23505') throw error
  if (candidate) {
    const conflicts = await findProblemConflicts(getPool(), candidate)
    if (conflicts.fields.length > 0) throw buildConflictError(conflicts)
  }
  throw new AppError('CONFLICT', 'A conflicting problem already exists.')
}

async function assertCategoriesExist(categoryIds: string[], db: Queryable): Promise<void> {
  if (categoryIds.length === 0) return
  const existing = await categoriesRepo.findExistingCategoryIds(categoryIds, db)
  const found = new Set(existing)
  if (categoryIds.some((id) => !found.has(id))) {
    throw new AppError(
      'NOT_FOUND',
      categoryIds.length === 1 ? 'Category not found.' : 'One or more categories were not found.'
    )
  }
}

async function requireProblem(id: string, db: Queryable): Promise<ProblemWithRelations> {
  const problem = await problemsRepo.getProblemById(id, db)
  if (!problem) throw new AppError('NOT_FOUND', 'Problem not found.')
  return problem
}

export async function listProblems(
  filters: ProblemListFiltersData
): Promise<ProblemWithRelations[]> {
  const normalizedFilters: ProblemListFilters = {
    search: filters.search,
    categoryId: filters.categoryId,
    uncategorized: filters.uncategorized,
    platform: filters.platform,
    difficulty: filters.difficulty,
    status: filters.status
  }
  return problemsRepo.listProblems(normalizedFilters)
}

export async function getProblem(id: string): Promise<ProblemWithRelations> {
  return requireProblem(id, getPool())
}

export async function getProblemStats(): Promise<ProblemStats> {
  const counts = await problemsRepo.getOverallCounts()
  return toProgressSummary(counts.total, counts.solved)
}

export async function createProblem(input: CreateProblemData): Promise<ProblemWithRelations> {
  const identity = resolveProblemIdentity(input)
  const { normalizedTitle, platform, platformProblemId, slug, problemUrl } = identity

  const tutorial = input.tutorialUrl ? normalizeTutorialUrl(input.tutorialUrl) : null
  if (input.tutorialUrl && !tutorial) {
    throw new AppError('INVALID_INPUT', 'Enter a valid http or https tutorial URL.')
  }

  const candidate: DuplicateCandidate = { problemUrl, platform, platformProblemId }
  try {
    return await withTransaction(async (client) => {
      const conflicts = await findProblemConflicts(client, candidate)
      if (conflicts.fields.length > 0) throw buildConflictError(conflicts)

      await assertCategoriesExist(input.categoryIds, client)

      const row = await problemsRepo.createProblemRow(
        {
          title: identity.title,
          normalizedTitle,
          platform,
          platformProblemId,
          slug,
          problemUrl,
          difficulty: input.difficulty,
          isSolved: input.isSolved
        },
        client
      )
      for (const categoryId of input.categoryIds) {
        await problemsRepo.insertCategoryProblem(row.id, categoryId, client)
      }
      if (tutorial) {
        await sourcesRepo.insertManualProblemSource(
          row.id,
          tutorial.url,
          tutorial.youtubeVideoId,
          client
        )
      }
      return requireProblem(row.id, client)
    })
  } catch (error) {
    return rethrowWriteConflict(error, candidate)
  }
}

export async function updateProblem(input: UpdateProblemData): Promise<ProblemWithRelations> {
  let candidate: DuplicateCandidate | null = null
  try {
    return await withTransaction(async (client) => {
      const existing = await problemsRepo.getProblemRowById(input.id, client)
      if (!existing) throw new AppError('NOT_FOUND', 'Problem not found.')

      const title = input.title !== undefined ? input.title : existing.title
      const normalizedTitle =
        input.title !== undefined ? normalizeTitle(input.title) : existing.normalized_title

      const urlProvided = input.problemUrl !== undefined
      const urlInfo = urlProvided && input.problemUrl ? normalizeProblemUrl(input.problemUrl) : null
      if (urlProvided && input.problemUrl && !urlInfo) {
        throw new AppError('INVALID_INPUT', 'Enter a valid http or https URL.')
      }

      const problemUrl = urlProvided ? (urlInfo?.url ?? null) : existing.problem_url
      const urlChanged = problemUrl !== existing.problem_url

      let platform: ProblemPlatform
      if (input.platform !== undefined) {
        platform = input.platform
      } else if (urlChanged && urlInfo) {
        platform = urlInfo.platform
      } else {
        platform = existing.platform
      }

      const platformProblemId =
        input.platformProblemId !== undefined
          ? input.platformProblemId
          : urlChanged
            ? urlInfo && urlInfo.platform === platform
              ? (urlInfo.platformProblemId ?? null)
              : null
            : existing.platform_problem_id

      const slug = urlChanged ? (urlInfo?.slug ?? null) : existing.slug
      const difficulty = input.difficulty !== undefined ? input.difficulty : existing.difficulty

      candidate = { problemUrl, platform, platformProblemId, excludeId: input.id }

      const conflicts = await findProblemConflicts(client, candidate)
      if (conflicts.fields.length > 0) throw buildConflictError(conflicts)

      if (input.categoryIds !== undefined) {
        await assertCategoriesExist(input.categoryIds, client)
      }

      const updated = await problemsRepo.updateProblemRow(
        input.id,
        {
          title,
          normalizedTitle,
          platform,
          platformProblemId,
          slug,
          problemUrl,
          difficulty
        },
        client
      )
      if (!updated) throw new AppError('NOT_FOUND', 'Problem not found.')

      if (input.categoryIds !== undefined) {
        await problemsRepo.replaceProblemCategories(input.id, input.categoryIds, client)
      }
      return requireProblem(input.id, client)
    })
  } catch (error) {
    return rethrowWriteConflict(error, candidate)
  }
}

export async function deleteProblem(id: string): Promise<void> {
  const deleted = await problemsRepo.deleteProblemRow(id)
  if (!deleted) throw new AppError('NOT_FOUND', 'Problem not found.')
}

export async function setProblemSolved(
  input: SetProblemSolvedInput
): Promise<ProblemWithRelations> {
  return withTransaction(async (client) => {
    const row = await problemsRepo.setProblemSolvedRow(input.id, input.isSolved, client)
    if (!row) throw new AppError('NOT_FOUND', 'Problem not found.')
    return requireProblem(input.id, client)
  })
}

export async function addProblemToCategory(
  input: ProblemCategoryInput
): Promise<ProblemWithRelations> {
  return withTransaction(async (client) => {
    if (!(await problemsRepo.problemExists(input.problemId, client))) {
      throw new AppError('NOT_FOUND', 'Problem not found.')
    }
    if (!(await categoriesRepo.categoryExists(input.categoryId, client))) {
      throw new AppError('NOT_FOUND', 'Category not found.')
    }
    await problemsRepo.insertCategoryProblem(input.problemId, input.categoryId, client)
    return requireProblem(input.problemId, client)
  })
}

export async function removeProblemFromCategory(
  input: ProblemCategoryInput
): Promise<ProblemWithRelations> {
  return withTransaction(async (client) => {
    if (!(await problemsRepo.problemExists(input.problemId, client))) {
      throw new AppError('NOT_FOUND', 'Problem not found.')
    }
    if (!(await categoriesRepo.categoryExists(input.categoryId, client))) {
      throw new AppError('NOT_FOUND', 'Category not found.')
    }
    const removed = await problemsRepo.removeCategoryProblem(
      input.problemId,
      input.categoryId,
      client
    )
    if (!removed) {
      throw new AppError('NOT_FOUND', 'Problem is not in this category.')
    }
    return requireProblem(input.problemId, client)
  })
}

export async function setProblemCategories(
  input: SetProblemCategoriesData
): Promise<ProblemWithRelations> {
  return withTransaction(async (client) => {
    if (!(await problemsRepo.problemExists(input.problemId, client))) {
      throw new AppError('NOT_FOUND', 'Problem not found.')
    }
    await assertCategoriesExist(input.categoryIds, client)
    await problemsRepo.replaceProblemCategories(input.problemId, input.categoryIds, client)
    return requireProblem(input.problemId, client)
  })
}
