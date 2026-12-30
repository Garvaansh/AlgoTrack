import { withTransaction, type Queryable } from '../../db/connection'
import { AppError, pgErrorCode } from '../../errors'
import * as categoriesRepo from '../../repositories/categories'
import * as playlistsRepo from '../../repositories/playlists'
import * as problemsRepo from '../../repositories/problems'
import * as sourcesRepo from '../../repositories/problem-sources'
import { buildConflictError, findProblemConflicts, resolveProblemIdentity } from '../problems'
import { cleanupExpiredYouTubeData } from './retention'
import { getImportPreviewStore, type PreviewContext } from './preview'
import { toProblemConflictRef } from './matcher'
import type { ImportDecision, ConfirmImportData } from '../../../shared/schemas/import'
import type { ImportResult } from '../../../shared/types/import'

export interface ConfirmImportOptions {
  now?: () => Date
}

function normalizePosition(position: number | null, fallback: number): number {
  if (typeof position === 'number' && Number.isInteger(position) && position >= 0) {
    return position
  }
  return fallback
}

/**
 * Confirm a prepared import preview.
 * Only this operation persists playlist records, associations, problems, and sources.
 * Everything runs in one database transaction. A failure rolls back all changes.
 */
export async function confirmImport(
  input: ConfirmImportData,
  options: ConfirmImportOptions = {}
): Promise<ImportResult> {
  const store = getImportPreviewStore()
  const nowFn = options.now ?? (() => new Date())
  const lookup = store.lookup(input.previewId, nowFn())

  if (lookup.status === 'expired') {
    throw new AppError(
      'IMPORT_PREVIEW_EXPIRED',
      'The import preview has expired. Prepare the import again.'
    )
  }
  if (lookup.status === 'completed') {
    throw new AppError('IMPORT_PREVIEW_COMPLETED', 'This import preview was already confirmed.')
  }
  if (lookup.status === 'confirming') {
    throw new AppError('CONFLICT', 'This import preview is already being confirmed.')
  }
  if (lookup.status === 'missing') {
    throw new AppError('NOT_FOUND', 'Import preview not found. Prepare the import again.')
  }

  const { preview, context } = lookup
  if (!preview.isComplete || !preview.canConfirm) {
    throw new AppError(
      'IMPORT_PREVIEW_INCOMPLETE',
      'The playlist was not fully retrieved. Retry retrieval before importing.'
    )
  }

  const entryById = new Map(preview.entries.map((entry) => [entry.entryId, entry]))
  const decisionByEntryId = new Map<string, ImportDecision>()
  for (const decision of input.decisions) {
    if (decisionByEntryId.has(decision.entryId)) {
      throw new AppError('INVALID_INPUT', 'Each preview entry can have only one decision.')
    }
    const entry = entryById.get(decision.entryId)
    if (!entry) {
      throw new AppError('INVALID_INPUT', 'A decision refers to an unknown preview entry.')
    }
    if (decision.action !== 'skip') {
      if (!preview.importProblems) {
        throw new AppError('INVALID_INPUT', 'This preview does not import coding problems.')
      }
      if (entry.availability === 'unavailable' || !entry.videoId) {
        throw new AppError('INVALID_INPUT', 'Unavailable playlist entries can only be skipped.')
      }
    }
    decisionByEntryId.set(decision.entryId, decision)
  }

  // Mark before any await so concurrent confirmations of the same preview are rejected.
  if (!store.markConfirming(preview.previewId)) {
    throw new AppError('CONFLICT', 'This import preview is already being confirmed.')
  }

  let result: ImportResult
  try {
    result = await withTransaction(async (client) => {
      const committedAt = nowFn()
      await cleanupExpiredYouTubeData({ now: committedAt, db: client })

      const categoryId = context.importProblems ? context.categoryId : null
      if (categoryId && !(await categoriesRepo.categoryExists(categoryId, client))) {
        throw new AppError('NOT_FOUND', 'Category not found.')
      }

      const playlistRecord = await resolvePlaylistForConfirmation(context, client)
      const newPlaylistCategoryAssociation =
        playlistRecord && categoryId
          ? await playlistsRepo.addPlaylistToCategory(playlistRecord.id, categoryId, client)
          : false

      const contextEntries = new Map(context.entries.map((item) => [item.entryId, item.source]))
      const createdProblemIds = new Set<string>()
      const reusedProblemIds = new Set<string>()
      // Problems created earlier in this same transaction, keyed by canonical identity.
      // Distinct videos that intentionally resolve to one new problem share this record.
      const createdProblemsByIdentity = new Map<string, string>()
      const createdSourceIds = new Set<string>()
      const refreshedSourceIds = new Set<string>()
      const processedVideoIds = new Set<string>()
      const problemByEntryId = new Map<string, string>()
      let newCategoryAssociations = 0
      let newTutorialAssociations = 0
      let selectedEntries = 0

      if (context.importProblems) {
        for (let index = 0; index < preview.entries.length; index += 1) {
          const previewEntry = preview.entries[index]
          const decision = decisionByEntryId.get(previewEntry.entryId)
          if (!decision || decision.action === 'skip') continue

          const trusted = contextEntries.get(previewEntry.entryId)
          if (!trusted || !trusted.videoId) {
            throw new AppError('INVALID_INPUT', 'A selected preview entry is not valid for import.')
          }
          selectedEntries += 1

          let problemId: string
          if (decision.action === 'use_existing') {
            const existing = await problemsRepo.getProblemById(decision.problemId, client)
            if (!existing) {
              throw new AppError('NOT_FOUND', 'A selected existing problem was not found.')
            }
            problemId = existing.id
            reusedProblemIds.add(problemId)
          } else {
            const identity = resolveProblemIdentity({
              title: decision.problem.title,
              platform: decision.problem.platform,
              platformProblemId: decision.problem.platformProblemId,
              problemUrl: decision.problem.problemUrl
            })
            const identityKeys = [
              identity.problemUrl ? `url:${identity.problemUrl}` : null,
              identity.platformProblemId
                ? `id:${identity.platform}:${identity.platformProblemId}`
                : null
            ].filter((key): key is string => key !== null)
            const groupedProblemId = identityKeys
              .map((key) => createdProblemsByIdentity.get(key))
              .find((id): id is string => Boolean(id))

            if (groupedProblemId) {
              problemId = groupedProblemId
            } else {
              const conflicts = await findProblemConflicts(client, {
                problemUrl: identity.problemUrl,
                platform: identity.platform,
                platformProblemId: identity.platformProblemId
              })
              if (conflicts.fields.length > 0) throw buildConflictError(conflicts)

              const row = await problemsRepo.createProblemRow(
                {
                  title: identity.title,
                  normalizedTitle: identity.normalizedTitle,
                  platform: identity.platform,
                  platformProblemId: identity.platformProblemId,
                  slug: identity.slug,
                  problemUrl: identity.problemUrl,
                  difficulty: decision.problem.difficulty,
                  isSolved: false,
                  provenance: 'playlist_import'
                },
                client
              )
              problemId = row.id
              createdProblemIds.add(problemId)
              for (const key of identityKeys) createdProblemsByIdentity.set(key, problemId)
            }
          }

          problemByEntryId.set(previewEntry.entryId, problemId)
          const position = normalizePosition(trusted.position, index)
          const firstSelectedOccurrence = !processedVideoIds.has(trusted.videoId)
          processedVideoIds.add(trusted.videoId)
          const videoUrl = trusted.videoUrl ?? `https://www.youtube.com/watch?v=${trusted.videoId}`

          const sourceOutcome = playlistRecord
            ? await associatePlaylistVideo(client, {
                playlistId: playlistRecord.id,
                videoId: trusted.videoId,
                videoUrl,
                position,
                refreshPosition: firstSelectedOccurrence ? position : null,
                problemId,
                refreshedAt: context.fetchedAt
              })
            : await associateYouTubeImportVideo(client, {
                problemId,
                videoId: trusted.videoId,
                videoUrl,
                refreshedAt: context.fetchedAt
              })

          if (sourceOutcome.created) {
            newTutorialAssociations += 1
            createdSourceIds.add(sourceOutcome.sourceId)
          } else if (!createdSourceIds.has(sourceOutcome.sourceId)) {
            refreshedSourceIds.add(sourceOutcome.sourceId)
          }

          if (categoryId) {
            const insertedCategory = await problemsRepo.insertCategoryProblem(
              problemId,
              categoryId,
              client
            )
            if (insertedCategory) newCategoryAssociations += 1
          }
        }
      }

      let removedTutorialAssociations = 0
      if (context.mode === 'resync' && playlistRecord) {
        const keptVideoIds = [
          ...new Set(
            context.entries
              .map((item) => item.source.videoId)
              .filter((id): id is string => Boolean(id))
          )
        ]
        removedTutorialAssociations = await sourcesRepo.deleteStalePlaylistSources(
          playlistRecord.id,
          keptVideoIds,
          client
        )
        // Refresh API metadata on existing playlist-managed sources for videos
        // that are still listed. No new problem associations are created.
        const refreshedVideos = new Set<string>()
        for (const item of context.entries) {
          const videoId = item.source.videoId
          if (!videoId || refreshedVideos.has(videoId)) continue
          refreshedVideos.add(videoId)
          const existingSource = await sourcesRepo.findPlaylistSourceByVideo(
            playlistRecord.id,
            videoId,
            client
          )
          if (!existingSource) continue
          const position = normalizePosition(item.source.position, 0)
          await sourcesRepo.updatePlaylistSourceRefreshedAt(
            existingSource.id,
            context.fetchedAt,
            position,
            client
          )
          if (!createdSourceIds.has(existingSource.id)) refreshedSourceIds.add(existingSource.id)
        }
      }

      // Persist complete playlist membership only when the playlist destination is active.
      // Local watched state is preserved by the repository.
      let savedPlaylistEntries = 0
      if (playlistRecord) {
        const entryPositionByEntryId = new Map(
          preview.entries.map((item, itemIndex) => [
            item.entryId,
            normalizePosition(item.position, itemIndex)
          ])
        )
        const membershipItems: playlistsRepo.PlaylistEntrySyncItem[] = []
        for (const item of context.entries) {
          const videoId = item.source.videoId
          if (!videoId) continue
          const position = entryPositionByEntryId.get(item.entryId) ?? item.source.position ?? 0
          membershipItems.push({
            videoId,
            videoUrl: item.source.videoUrl ?? `https://www.youtube.com/watch?v=${videoId}`,
            title: item.source.originalTitle,
            position,
            problemId: problemByEntryId.get(item.entryId) ?? null
          })
        }
        await playlistsRepo.syncPlaylistEntries(
          playlistRecord.id,
          membershipItems,
          context.fetchedAt,
          client
        )
        savedPlaylistEntries = membershipItems.length
        await playlistsRepo.updateLastSyncedAt(playlistRecord.id, nowFn(), client)
      }

      return {
        playlistId: playlistRecord?.id ?? null,
        categoryId,
        savedPlaylist: context.savePlaylist,
        savedPlaylistEntries,
        selectedEntries,
        createdProblems: createdProblemIds.size,
        reusedProblems: reusedProblemIds.size,
        newCategoryAssociations,
        newPlaylistCategoryAssociation,
        newTutorialAssociations,
        refreshedTutorialAssociations: refreshedSourceIds.size,
        removedTutorialAssociations,
        skippedEntries: preview.entries.length - selectedEntries
      } satisfies ImportResult
    })
  } catch (error) {
    store.releaseConfirming(preview.previewId)
    if (error instanceof AppError) throw error
    if (pgErrorCode(error) === '23505') {
      throw new AppError(
        'CONFLICT',
        'The import conflicted with another change. Prepare the import again.'
      )
    }
    if (pgErrorCode(error) === '23503') {
      throw new AppError(
        'NOT_FOUND',
        'A related record does not exist anymore. Prepare the import again.'
      )
    }
    throw error
  }

  store.complete(preview.previewId)
  return result
}

async function resolvePlaylistForConfirmation(
  context: PreviewContext,
  client: Queryable
): Promise<playlistsRepo.PlaylistRecord | null> {
  if (context.mode === 'resync') {
    if (!context.existingPlaylistId) {
      throw new AppError('NOT_FOUND', 'Playlist not found.')
    }
    const existing = await playlistsRepo.getPlaylistById(context.existingPlaylistId, client)
    if (!existing) throw new AppError('NOT_FOUND', 'Playlist not found.')
    const updated = await playlistsRepo.updatePlaylistMetadata(
      existing.id,
      context.title,
      context.fetchedAt,
      client
    )
    return updated ?? existing
  }
  if (!context.savePlaylist) {
    // Problem-only import never creates, updates, or links a saved playlist row.
    return null
  }
  const { playlist } = await playlistsRepo.createOrGetPlaylist(
    {
      youtubePlaylistId: context.youtubePlaylistId,
      playlistUrl: context.playlistUrl,
      title: context.title,
      metadataRefreshedAt: context.fetchedAt
    },
    client
  )
  return playlist
}

async function associatePlaylistVideo(
  client: Queryable,
  input: {
    playlistId: string
    videoId: string
    videoUrl: string
    position: number
    /** Position to store on an existing source. Null keeps the stored position. */
    refreshPosition: number | null
    problemId: string
    refreshedAt: Date
  }
): Promise<{ sourceId: string; created: boolean }> {
  const existing = await sourcesRepo.findPlaylistSourceByVideo(
    input.playlistId,
    input.videoId,
    client
  )
  if (existing) {
    if (existing.problem_id !== input.problemId) {
      await throwSourceConflict(existing.problem_id, input.problemId, client)
    }
    await sourcesRepo.updatePlaylistSourceRefreshedAt(
      existing.id,
      input.refreshedAt,
      input.refreshPosition,
      client
    )
    return { sourceId: existing.id, created: false }
  }

  const inserted = await sourcesRepo.insertPlaylistProblemSource(
    {
      problemId: input.problemId,
      playlistId: input.playlistId,
      youtubeVideoId: input.videoId,
      videoUrl: input.videoUrl,
      position: input.position,
      apiRefreshedAt: input.refreshedAt
    },
    client
  )
  if (inserted) return { sourceId: inserted.id, created: true }

  const raced = await sourcesRepo.findPlaylistSourceByVideo(input.playlistId, input.videoId, client)
  if (!raced || raced.problem_id !== input.problemId) {
    await throwSourceConflict(raced?.problem_id ?? null, input.problemId, client)
  }
  if (raced) {
    await sourcesRepo.updatePlaylistSourceRefreshedAt(
      raced.id,
      input.refreshedAt,
      input.refreshPosition,
      client
    )
    return { sourceId: raced.id, created: false }
  }
  throw new AppError('CONFLICT', 'This playlist video is already linked to a different problem.')
}

/**
 * Attach a tutorial source extracted during a problem-only import. No saved
 * playlist row is created. The source has origin 'youtube_import' and expires
 * with the 30-day YouTube metadata retention window.
 */
async function associateYouTubeImportVideo(
  client: Queryable,
  input: {
    problemId: string
    videoId: string
    videoUrl: string
    refreshedAt: Date
  }
): Promise<{ sourceId: string; created: boolean }> {
  const existing = await sourcesRepo.findYouTubeImportSource(input.problemId, input.videoId, client)
  if (existing) {
    await sourcesRepo.updateYouTubeImportSourceRefreshedAt(
      existing.id,
      input.videoUrl,
      input.refreshedAt,
      client
    )
    return { sourceId: existing.id, created: false }
  }
  const inserted = await sourcesRepo.insertYouTubeImportSource(
    {
      problemId: input.problemId,
      youtubeVideoId: input.videoId,
      videoUrl: input.videoUrl,
      apiRefreshedAt: input.refreshedAt
    },
    client
  )
  if (inserted) return { sourceId: inserted.id, created: true }

  const raced = await sourcesRepo.findYouTubeImportSource(input.problemId, input.videoId, client)
  if (raced) {
    await sourcesRepo.updateYouTubeImportSourceRefreshedAt(
      raced.id,
      input.videoUrl,
      input.refreshedAt,
      client
    )
    return { sourceId: raced.id, created: false }
  }
  throw new AppError('CONFLICT', 'This tutorial video could not be linked to the problem.')
}

async function throwSourceConflict(
  existingProblemId: string | null,
  proposedProblemId: string,
  client: Queryable
): Promise<never> {
  const ids = [existingProblemId, proposedProblemId].filter((id): id is string => Boolean(id))
  const rows = await problemsRepo.getProblemRowsByIds(ids, client)
  throw new AppError('CONFLICT', 'This playlist video is already linked to a different problem.', {
    conflictFields: ['existingSource'],
    existingSourceProblemId: existingProblemId,
    existingProblems: rows.map(toProblemConflictRef)
  })
}
