import { withTransaction } from '../db/connection'
import { AppError, pgErrorCode } from '../errors'
import * as problemsRepo from '../repositories/problems'
import * as sourcesRepo from '../repositories/problem-sources'
import { normalizeTutorialUrl } from '../utils/normalization'
import type { TutorialSource } from '../../shared/types/problem'
import type {
  CreateProblemSourceInput,
  UpdateProblemSourceInput
} from '../../shared/schemas/problem-source'

const DUPLICATE_SOURCE_MESSAGE = 'This tutorial link is already attached to the problem.'

export async function listProblemSources(problemId: string): Promise<TutorialSource[]> {
  if (!(await problemsRepo.problemExists(problemId))) {
    throw new AppError('NOT_FOUND', 'Problem not found.')
  }
  return sourcesRepo.listProblemSources(problemId)
}

export async function addManualProblemSource(
  input: CreateProblemSourceInput
): Promise<TutorialSource> {
  const normalized = normalizeTutorialUrl(input.videoUrl)
  if (!normalized) {
    throw new AppError('INVALID_INPUT', 'Enter a valid http or https tutorial URL.')
  }
  try {
    return await withTransaction(async (client) => {
      if (!(await problemsRepo.problemExists(input.problemId, client))) {
        throw new AppError('NOT_FOUND', 'Problem not found.')
      }
      const existing = await sourcesRepo.findManualSourceConflict(
        input.problemId,
        normalized.url,
        normalized.youtubeVideoId,
        null,
        client
      )
      if (existing) throw new AppError('CONFLICT', DUPLICATE_SOURCE_MESSAGE)
      const row = await sourcesRepo.insertManualProblemSource(
        input.problemId,
        normalized.url,
        normalized.youtubeVideoId,
        client
      )
      return sourcesRepo.mapProblemSourceRow(row)
    })
  } catch (error) {
    if (error instanceof AppError) throw error
    if (pgErrorCode(error) === '23505') {
      throw new AppError('CONFLICT', DUPLICATE_SOURCE_MESSAGE)
    }
    throw error
  }
}

export async function updateManualProblemSource(
  input: UpdateProblemSourceInput
): Promise<TutorialSource> {
  const normalized = normalizeTutorialUrl(input.videoUrl)
  if (!normalized) {
    throw new AppError('INVALID_INPUT', 'Enter a valid http or https tutorial URL.')
  }
  try {
    return await withTransaction(async (client) => {
      const existing = await sourcesRepo.getProblemSourceRow(input.id, client)
      if (!existing) throw new AppError('NOT_FOUND', 'Tutorial source not found.')
      if (existing.playlist_id !== null) {
        throw new AppError(
          'CONFLICT',
          'Playlist-managed tutorial sources cannot be edited manually.'
        )
      }
      const conflict = await sourcesRepo.findManualSourceConflict(
        existing.problem_id,
        normalized.url,
        normalized.youtubeVideoId,
        input.id,
        client
      )
      if (conflict) throw new AppError('CONFLICT', DUPLICATE_SOURCE_MESSAGE)
      const row = await sourcesRepo.updateManualProblemSourceRow(
        input.id,
        normalized.url,
        normalized.youtubeVideoId,
        client
      )
      if (!row) throw new AppError('NOT_FOUND', 'Tutorial source not found.')
      return sourcesRepo.mapProblemSourceRow(row)
    })
  } catch (error) {
    if (error instanceof AppError) throw error
    if (pgErrorCode(error) === '23505') {
      throw new AppError('CONFLICT', DUPLICATE_SOURCE_MESSAGE)
    }
    throw error
  }
}

export async function removeManualProblemSource(sourceId: string): Promise<void> {
  await withTransaction(async (client) => {
    const existing = await sourcesRepo.getProblemSourceRow(sourceId, client)
    if (!existing) throw new AppError('NOT_FOUND', 'Tutorial source not found.')
    if (existing.playlist_id !== null) {
      throw new AppError(
        'CONFLICT',
        'Playlist-managed tutorial sources cannot be removed manually.'
      )
    }
    const deleted = await sourcesRepo.deleteManualProblemSourceRow(sourceId, client)
    if (!deleted) throw new AppError('NOT_FOUND', 'Tutorial source not found.')
  })
}
