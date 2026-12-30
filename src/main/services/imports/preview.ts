import { randomUUID } from 'node:crypto'
import { getPool, type Queryable } from '../../db/connection'
import { AppError } from '../../errors'
import * as categoriesRepo from '../../repositories/categories'
import * as playlistsRepo from '../../repositories/playlists'
import * as problemsRepo from '../../repositories/problems'
import * as sourcesRepo from '../../repositories/problem-sources'
import { fetchPlaylist } from '../youtube/playlists'
import type { YouTubeClientLike } from '../youtube/client'
import { parseYouTubePlaylistUrl } from '../../../shared/youtube'
import { matchPlaylistEntry } from './matcher'
import { rankExplicitProblemLinks } from '../../../shared/problem-candidate'
import { isRetainedApiDataExpired } from './retention'
import { ImportPreviewStore } from './preview-store'
import type { ProblemWithRelations } from '../../../shared/types/problem'
import type { YouTubePlaylistEntry, YouTubePlaylistResult } from '../../../shared/types/youtube'
import type {
  ExistingProblemSummary,
  ImportConflictDetails,
  ImportMode,
  ImportPreview,
  ImportPreviewEntry,
  RemovedPlaylistSource
} from '../../../shared/types/import'
import type { PrepareImportData, PrepareResyncData } from '../../../shared/schemas/import'

export interface PreviewContextEntry {
  entryId: string
  source: YouTubePlaylistEntry
}

/** Trusted main-process context for one preview. Never supplied by the renderer. */
export interface PreviewContext {
  mode: ImportMode
  savePlaylist: boolean
  importProblems: boolean
  categoryId: string | null
  youtubePlaylistId: string
  playlistUrl: string
  title: string | null
  fetchedAt: Date
  existingPlaylistId: string | null
  entries: PreviewContextEntry[]
  removedSources: RemovedPlaylistSource[]
}

const previewStore = new ImportPreviewStore<PreviewContext>()

export function getImportPreviewStore(): ImportPreviewStore<PreviewContext> {
  return previewStore
}

/** Clear all previews. Called on app close. */
export function clearImportPreviews(): void {
  previewStore.clear()
}

export interface PrepareImportOptions {
  /** Inject a YouTube client for tests. No network or API key is needed then. */
  client?: YouTubeClientLike
  now?: () => Date
  db?: Queryable
  maxPages?: number
}

function toExistingProblemSummary(problem: ProblemWithRelations): ExistingProblemSummary {
  return {
    id: problem.id,
    title: problem.title,
    platform: problem.platform,
    difficulty: problem.difficulty,
    problemUrl: problem.problemUrl,
    isSolved: problem.isSolved,
    solvedAt: problem.solvedAt,
    categories: problem.categories
  }
}

function computeRemovedSources(
  sourceRows: sourcesRepo.PlaylistProblemSourceRow[],
  items: YouTubePlaylistEntry[]
): RemovedPlaylistSource[] {
  const currentVideoIds = new Set(
    items.map((item) => item.videoId).filter((id): id is string => Boolean(id))
  )
  return sourceRows
    .filter((row) => row.youtube_video_id === null || !currentVideoIds.has(row.youtube_video_id))
    .map((row) => ({
      videoId: row.youtube_video_id,
      videoUrl: row.video_url,
      problemId: row.problem_id,
      problemTitle: row.problem_title
    }))
}

interface PreviewBuildArgs {
  mode: ImportMode
  savePlaylist: boolean
  importProblems: boolean
  categoryId: string | null
  retrieval: YouTubePlaylistResult
  existingPlaylist: playlistsRepo.PlaylistRecord | null
  db: Queryable
  now: Date
}

/** Read-only preview construction. Does not mutate the database. */
async function createPreviewFromRetrieval(args: PreviewBuildArgs): Promise<ImportPreview> {
  const { mode, savePlaylist, importProblems, categoryId, retrieval, existingPlaylist, db, now } =
    args

  const existingSourceRows = existingPlaylist
    ? await sourcesRepo.listPlaylistProblemSources(existingPlaylist.id, db)
    : []
  const liveSourceRows = existingSourceRows.filter(
    (row) => !isRetainedApiDataExpired(row.api_refreshed_at, now)
  )
  const removedSources =
    mode === 'resync' ? computeRemovedSources(liveSourceRows, retrieval.items) : []

  const contextEntries: PreviewContextEntry[] = []
  const draftEntries: Array<{
    entry: YouTubePlaylistEntry
    entryId: string
    match: Awaited<ReturnType<typeof matchPlaylistEntry>>
  }> = []

  for (const entry of retrieval.items) {
    const entryId = randomUUID()
    // Playlist-only previews do not need problem matching or title review.
    const match = importProblems
      ? await matchPlaylistEntry(entry, existingPlaylist?.id ?? null, db, now)
      : {
          status:
            entry.availability === 'unavailable'
              ? ('unavailable' as const)
              : ('unresolved' as const),
          existingProblemId: null,
          conflictReason: null,
          conflictFields: [],
          existingSourceProblemId: null,
          referencedProblemIds: []
        }
    contextEntries.push({ entryId, source: entry })
    draftEntries.push({ entry, entryId, match })
  }

  // Distinct video ids that reference the same canonical problem URL within this preview.
  const linkVideoIds = new Map<string, string[]>()
  for (const { entry } of draftEntries) {
    if (entry.availability === 'unavailable' || !entry.videoId) continue
    for (const link of entry.explicitProblemLinks) {
      const list = linkVideoIds.get(link.canonicalUrl) ?? []
      if (!list.includes(entry.videoId)) list.push(entry.videoId)
      linkVideoIds.set(link.canonicalUrl, list)
    }
  }

  const problemIds = [
    ...new Set(
      draftEntries.flatMap(({ match }) =>
        [match.existingProblemId, ...match.referencedProblemIds].filter((id): id is string =>
          Boolean(id)
        )
      )
    )
  ]
  const problems = await problemsRepo.getProblemsWithRelationsByIds(problemIds, db)
  const problemMap = new Map(problems.map((problem) => [problem.id, problem]))

  const entries: ImportPreviewEntry[] = draftEntries.map(({ entry, entryId, match }) => {
    let resolutionStatus = match.status
    let existingProblem: ExistingProblemSummary | undefined
    // Among several explicit links, a unique strong title-to-slug match may
    // resolve an otherwise ambiguous entry to that single candidate. Local
    // matches and conflicts are never overridden by title evidence.
    let recommendedLink: ImportPreviewEntry['recommendedLink']
    if (importProblems && entry.explicitProblemLinks.length > 1) {
      const ranking = rankExplicitProblemLinks(entry.originalTitle, entry.explicitProblemLinks)
      if (ranking.recommendedUrl) {
        recommendedLink = entry.explicitProblemLinks.find(
          (link) => link.canonicalUrl === ranking.recommendedUrl
        )
        if (
          resolutionStatus === 'ambiguous' &&
          match.conflictReason === 'multiple_explicit_references' &&
          match.referencedProblemIds.length === 0 &&
          recommendedLink
        ) {
          resolutionStatus = 'explicit_reference'
        }
      }
    }
    if (resolutionStatus === 'existing_problem') {
      const problem = match.existingProblemId ? problemMap.get(match.existingProblemId) : undefined
      if (problem) {
        existingProblem = toExistingProblemSummary(problem)
      } else {
        resolutionStatus = 'unresolved'
      }
    }

    const conflictDetails: ImportConflictDetails | undefined =
      resolutionStatus === 'conflict'
        ? {
            reason: match.conflictReason ?? 'conflict',
            conflictFields: match.conflictFields,
            existingProblems: match.referencedProblemIds
              .map((id) => problemMap.get(id))
              .filter((problem): problem is ProblemWithRelations => Boolean(problem))
              .map((problem) => ({
                id: problem.id,
                title: problem.title,
                platform: problem.platform,
                difficulty: problem.difficulty,
                problemUrl: problem.problemUrl,
                isSolved: problem.isSolved
              })),
            existingSourceProblemId: match.existingSourceProblemId
          }
        : undefined

    const sharedReferences = entry.explicitProblemLinks
      .map((link) => ({
        canonicalUrl: link.canonicalUrl,
        videoIds: linkVideoIds.get(link.canonicalUrl) ?? []
      }))
      .filter((reference) => reference.videoIds.length > 1)

    return {
      entryId,
      playlistItemId: entry.playlistItemId,
      videoId: entry.videoId,
      videoUrl: entry.videoUrl,
      originalTitle: entry.originalTitle,
      position: entry.position,
      availability: entry.availability,
      unavailableReason: entry.unavailableReason,
      resolutionStatus,
      explicitProblemLinks: entry.explicitProblemLinks,
      ...(recommendedLink ? { recommendedLink } : {}),
      ...(sharedReferences.length > 0 ? { sharedReferences } : {}),
      ...(existingProblem ? { existingProblem } : {}),
      ...(conflictDetails ? { conflictDetails } : {})
    }
  })

  const previewData: Omit<ImportPreview, 'previewId' | 'expiresAt'> = {
    mode,
    savePlaylist,
    importProblems,
    categoryId,
    playlist: {
      id: existingPlaylist?.id ?? null,
      youtubePlaylistId: retrieval.playlistId,
      playlistUrl: retrieval.playlistUrl,
      title: retrieval.title
    },
    fetchedAt: retrieval.fetchedAt,
    isComplete: retrieval.isComplete,
    incompleteReason: retrieval.incompleteReason,
    canConfirm: retrieval.isComplete,
    entries,
    removedSources
  }

  const context: PreviewContext = {
    mode,
    savePlaylist,
    importProblems,
    categoryId,
    youtubePlaylistId: retrieval.playlistId,
    playlistUrl: retrieval.playlistUrl,
    title: retrieval.title,
    fetchedAt: new Date(retrieval.fetchedAt),
    existingPlaylistId: existingPlaylist?.id ?? null,
    entries: contextEntries,
    removedSources
  }

  return previewStore.create(previewData, context, now)
}

/**
 * Prepare an import preview for a playlist URL or a saved playlist.
 * Read-only: no database rows are inserted, updated, or deleted.
 */
export async function prepareImport(
  input: PrepareImportData,
  options: PrepareImportOptions = {}
): Promise<ImportPreview> {
  const nowFn = options.now ?? (() => new Date())
  const db = options.db ?? getPool()

  if (input.importProblems && input.categoryId) {
    if (!(await categoriesRepo.categoryExists(input.categoryId, db))) {
      throw new AppError('NOT_FOUND', 'Category not found.')
    }
  }

  let existingPlaylist: playlistsRepo.PlaylistRecord | null
  let playlistUrl: string

  if (input.playlistId) {
    existingPlaylist = await playlistsRepo.getPlaylistById(input.playlistId, db)
    if (!existingPlaylist) {
      throw new AppError('NOT_FOUND', 'Playlist not found.')
    }
    playlistUrl = existingPlaylist.playlistUrl
  } else {
    const parsed = parseYouTubePlaylistUrl(input.playlistUrl ?? '')
    if (!parsed) {
      throw new AppError('INVALID_INPUT', 'Enter a valid YouTube playlist URL.')
    }
    playlistUrl = parsed.playlistUrl
    existingPlaylist = await playlistsRepo.findPlaylistByYouTubeId(parsed.playlistId, db)
  }

  const retrieval = await fetchPlaylist(playlistUrl, {
    client: options.client,
    now: nowFn,
    maxPages: options.maxPages
  })

  return createPreviewFromRetrieval({
    mode: 'import',
    savePlaylist: input.savePlaylist,
    importProblems: input.importProblems,
    categoryId: input.importProblems ? (input.categoryId ?? null) : null,
    retrieval,
    existingPlaylist,
    db,
    now: nowFn()
  })
}

/**
 * Prepare a resync preview for a saved playlist.
 * Resync refreshes playlist membership and metadata only. It never imports
 * coding problems or requires a category.
 * Read-only: no database rows are inserted, updated, or deleted.
 */
export async function preparePlaylistResync(
  input: PrepareResyncData,
  options: PrepareImportOptions = {}
): Promise<ImportPreview> {
  const nowFn = options.now ?? (() => new Date())
  const db = options.db ?? getPool()

  const playlist = await playlistsRepo.getPlaylistById(input.playlistId, db)
  if (!playlist) {
    throw new AppError('NOT_FOUND', 'Playlist not found.')
  }

  const retrieval = await fetchPlaylist(playlist.playlistUrl, {
    client: options.client,
    now: nowFn,
    maxPages: options.maxPages
  })

  return createPreviewFromRetrieval({
    mode: 'resync',
    savePlaylist: true,
    importProblems: false,
    categoryId: null,
    retrieval,
    existingPlaylist: playlist,
    db,
    now: nowFn()
  })
}

export async function cancelImportPreview(
  previewId: string,
  options: { now?: () => Date } = {}
): Promise<null> {
  const now = (options.now ?? (() => new Date()))()
  const result = previewStore.cancel(previewId, now)
  switch (result) {
    case 'cancelled':
      return null
    case 'expired':
      throw new AppError('IMPORT_PREVIEW_EXPIRED', 'The import preview has expired.')
    case 'completed':
      throw new AppError('IMPORT_PREVIEW_COMPLETED', 'This import preview was already confirmed.')
    case 'confirming':
      throw new AppError(
        'CONFLICT',
        'This import preview is being confirmed and cannot be cancelled.'
      )
    default:
      throw new AppError('NOT_FOUND', 'Import preview not found.')
  }
}
