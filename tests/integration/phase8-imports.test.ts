import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { getPool } from '../../src/main/db/connection'
import * as categoriesRepo from '../../src/main/repositories/categories'
import * as categoriesService from '../../src/main/services/categories'
import * as importsService from '../../src/main/services/imports'
import * as playlistsService from '../../src/main/services/playlists'
import * as problemsService from '../../src/main/services/problems'
import { cleanupExpiredYouTubeData } from '../../src/main/services/imports/retention'
import { createCategoryInputSchema } from '../../src/shared/schemas/category'
import {
  createProblemInputSchema,
  problemListFiltersSchema
} from '../../src/shared/schemas/problem'
import {
  confirmImportInputSchema,
  prepareImportInputSchema,
  prepareResyncInputSchema
} from '../../src/shared/schemas/import'
import type { ImportPreview, ImportResult } from '../../src/shared/types/import'
import type {
  YouTubeClientLike,
  YouTubePlaylistItem,
  YouTubePlaylistMetadata,
  YouTubeVideoMetadata
} from '../../src/main/services/youtube/client'
import {
  resetTestDatabase,
  setupTestDatabase,
  teardownTestDatabase,
  testDbEnabled
} from './helpers'

const DAY_MS = 24 * 60 * 60 * 1000
const BASE_TIME = new Date('2026-12-29T10:00:00.000Z')
const PLAYLIST_URL = 'https://www.youtube.com/playlist?list=PLPhase8'
const TWO_SUM_URL = 'https://leetcode.com/problems/two-sum/'
const WORD_SEARCH_URL = 'https://leetcode.com/problems/word-search/'

interface FakeVideo {
  videoId: string
  title?: string
  description?: string | null
}

function createClient(videos: FakeVideo[], playlistTitle = 'Theory Playlist'): YouTubeClientLike {
  const rawItems: YouTubePlaylistItem[] = videos.map((video, index) => ({
    playlistItemId: `item-${index + 1}`,
    videoId: video.videoId,
    title: video.title ?? `Video ${video.videoId}`,
    description: video.description ?? null,
    position: index,
    privacyStatus: 'public'
  }))
  const metadata = new Map<string, YouTubeVideoMetadata>()
  for (const video of videos) {
    metadata.set(video.videoId, {
      id: video.videoId,
      title: video.title ?? `Video ${video.videoId}`,
      description: video.description ?? null,
      privacyStatus: 'public',
      uploadStatus: 'processed'
    })
  }
  return {
    getPlaylist: async (playlistId: string): Promise<YouTubePlaylistMetadata> => ({
      id: playlistId,
      title: playlistTitle,
      itemCount: rawItems.length
    }),
    listPlaylistItems: async () => ({ items: rawItems, nextPageToken: null }),
    getVideos: async (ids: string[]) =>
      ids.map((id) => metadata.get(id)).filter((v): v is YouTubeVideoMetadata => Boolean(v))
  }
}

function clockAt(start: Date = BASE_TIME): {
  now: () => Date
  advanceDays: (days: number) => void
} {
  let current = new Date(start.getTime())
  return {
    now: () => new Date(current.getTime()),
    advanceDays: (days: number) => {
      current = new Date(current.getTime() + days * DAY_MS)
    }
  }
}

const listProblems = (
  filters: Record<string, unknown> = {}
): ReturnType<typeof problemsService.listProblems> =>
  problemsService.listProblems(problemListFiltersSchema.parse(filters))

const desc = (...slugs: string[]): string =>
  slugs.map((slug) => `https://leetcode.com/problems/${slug}/`).join('\n')

const create = (entryId: string, title: string, problemUrl: string): Record<string, unknown> => ({
  entryId,
  action: 'create_problem',
  problem: { title, platform: 'leetcode', problemUrl }
})
const use = (entryId: string, problemId: string): Record<string, unknown> => ({
  entryId,
  action: 'use_existing',
  problemId
})

async function prepare(
  input: Record<string, unknown>,
  client: YouTubeClientLike,
  clock: { now: () => Date }
): Promise<ImportPreview> {
  return importsService.prepareImport(prepareImportInputSchema.parse(input), {
    client,
    now: clock.now
  })
}

async function confirm(
  previewId: string,
  decisions: Array<Record<string, unknown>>,
  clock: { now: () => Date }
): Promise<ImportResult> {
  return importsService.confirmImport(confirmImportInputSchema.parse({ previewId, decisions }), {
    now: clock.now
  })
}

async function count(
  table:
    | 'playlists'
    | 'problems'
    | 'problem_sources'
    | 'playlist_entries'
    | 'category_problems'
    | 'category_playlists'
): Promise<number> {
  const result = await getPool().query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM ${table}`
  )
  return result.rows[0].count
}

describe.skipIf(!testDbEnabled)('independent playlist and problem imports', () => {
  beforeAll(async () => {
    await setupTestDatabase()
  })
  afterAll(async () => {
    await teardownTestDatabase()
  })
  beforeEach(async () => {
    importsService.clearImportPreviews()
    await resetTestDatabase()
  })

  it('saves a conceptual playlist without a category, problems, or problem links', async () => {
    const clock = clockAt()
    const preview = await prepare(
      {
        playlistUrl: PLAYLIST_URL,
        savePlaylist: true,
        importProblems: false
      },
      createClient([
        { videoId: 'vid00000001', title: 'Big O theory' },
        { videoId: 'vid00000002', title: 'Recursion lecture' },
        { videoId: 'vid00000001', title: 'Big O repeated' }
      ]),
      clock
    )
    expect(preview.savePlaylist).toBe(true)
    expect(preview.importProblems).toBe(false)
    expect(preview.categoryId).toBeNull()

    const result = await confirm(preview.previewId, [], clock)
    expect(result).toMatchObject({
      playlistId: expect.any(String),
      categoryId: null,
      savedPlaylist: true,
      savedPlaylistEntries: 3,
      selectedEntries: 0,
      createdProblems: 0,
      reusedProblems: 0,
      newCategoryAssociations: 0,
      newPlaylistCategoryAssociation: false
    })
    expect(await count('playlists')).toBe(1)
    expect(await count('playlist_entries')).toBe(3)
    expect(await count('problems')).toBe(0)
    expect(await count('category_problems')).toBe(0)
    expect(await count('problem_sources')).toBe(0)

    const detail = await playlistsService.getPlaylistDetail(result.playlistId as string)
    expect(detail.entries.map((entry) => [entry.position, entry.videoId])).toEqual([
      [0, 'vid00000001'],
      [1, 'vid00000002'],
      [2, 'vid00000001']
    ])
    expect(detail.entries.every((entry) => entry.problemId === null)).toBe(true)
    await playlistsService.setPlaylistEntryWatched({ entryId: detail.entries[1].id, watched: true })
    const after = await playlistsService.getPlaylistDetail(result.playlistId as string)
    expect(after.playlist.study).toMatchObject({ entryCount: 3, watchedCount: 1, problemCount: 0 })
  })

  it('imports problems only without creating a saved playlist and expires imported sources', async () => {
    const clock = clockAt()
    const preview = await prepare(
      {
        playlistUrl: PLAYLIST_URL,
        savePlaylist: false,
        importProblems: true
      },
      createClient([
        { videoId: 'vid00000001', description: desc('two-sum') },
        { videoId: 'vid00000002', description: 'No problem link' }
      ]),
      clock
    )
    expect(preview.savePlaylist).toBe(false)
    expect(preview.importProblems).toBe(true)

    const result = await confirm(
      preview.previewId,
      [create(preview.entries[0].entryId, 'Two Sum', TWO_SUM_URL)],
      clock
    )
    expect(result).toMatchObject({
      playlistId: null,
      categoryId: null,
      savedPlaylist: false,
      savedPlaylistEntries: 0,
      selectedEntries: 1,
      createdProblems: 1,
      newCategoryAssociations: 0,
      newTutorialAssociations: 1,
      skippedEntries: 1
    })
    expect(await count('playlists')).toBe(0)
    expect(await count('playlist_entries')).toBe(0)
    expect(await count('problems')).toBe(1)
    expect(await count('problem_sources')).toBe(1)

    const problems = await listProblems({ uncategorized: true })
    expect(problems).toHaveLength(1)
    expect(problems[0].categories).toEqual([])
    expect(problems[0].sources[0]).toMatchObject({
      playlistId: null,
      youtubeVideoId: 'vid00000001'
    })
    const origin = await getPool().query<{ origin: string; api_refreshed_at: Date }>(
      'SELECT origin, api_refreshed_at FROM problem_sources'
    )
    expect(origin.rows[0].origin).toBe('youtube_import')
    expect(origin.rows[0].api_refreshed_at.toISOString()).toBe(BASE_TIME.toISOString())

    // API-derived tutorial source expires after 30 days; the problem stays.
    clock.advanceDays(31)
    await cleanupExpiredYouTubeData({ now: clock.now() })
    expect(await count('problem_sources')).toBe(0)
    expect(await count('problems')).toBe(1)
  })

  it('imports problems into an existing category and supports explicit combined imports', async () => {
    const category = await categoriesRepo.createCategory(
      createCategoryInputSchema.parse({ name: 'Arrays' })
    )
    const clock = clockAt()
    const videos = [
      { videoId: 'vid00000001', description: desc('two-sum') },
      { videoId: 'vid00000002', description: 'Theory' }
    ]
    const preview = await prepare(
      {
        playlistUrl: PLAYLIST_URL,
        categoryId: category.id,
        savePlaylist: true,
        importProblems: true
      },
      createClient(videos),
      clock
    )
    const result = await confirm(
      preview.previewId,
      [create(preview.entries[0].entryId, 'Two Sum', TWO_SUM_URL)],
      clock
    )
    expect(result).toMatchObject({
      playlistId: expect.any(String),
      categoryId: category.id,
      savedPlaylist: true,
      savedPlaylistEntries: 2,
      selectedEntries: 1,
      createdProblems: 1,
      newCategoryAssociations: 1,
      newPlaylistCategoryAssociation: true,
      newTutorialAssociations: 1
    })
    expect(await count('playlists')).toBe(1)
    expect(await count('playlist_entries')).toBe(2)
    expect(await count('problems')).toBe(1)
    expect(await count('category_problems')).toBe(1)
    expect(await count('category_playlists')).toBe(1)
    expect(await count('problem_sources')).toBe(1)

    // Problem-only import from the saved playlist does not save the playlist again.
    clock.advanceDays(1)
    const existing = (await listProblems()).find(
      (problem) => problem.problemUrl === WORD_SEARCH_URL
    )
    expect(existing).toBeUndefined()
    const problemOnly = await prepare(
      {
        playlistId: result.playlistId,
        savePlaylist: false,
        importProblems: true
      },
      createClient([
        { videoId: 'vid00000001', description: desc('two-sum') },
        { videoId: 'vid00000003', description: desc('word-search') }
      ]),
      clock
    )
    expect(problemOnly.playlist.id).toBe(result.playlistId)
    const problemResult = await confirm(
      problemOnly.previewId,
      [create(problemOnly.entries[1].entryId, 'Word Search', WORD_SEARCH_URL)],
      clock
    )
    expect(problemResult).toMatchObject({
      playlistId: null,
      savedPlaylist: false,
      savedPlaylistEntries: 0,
      createdProblems: 1
    })
    expect(await count('playlists')).toBe(1)
    expect(await count('problems')).toBe(2)
    expect(await count('playlist_entries')).toBe(2)

    // Ordinary resync refreshes membership only and never creates problems.
    clock.advanceDays(1)
    const resyncPreview = await importsService.preparePlaylistResync(
      prepareResyncInputSchema.parse({ playlistId: result.playlistId }),
      {
        client: createClient([
          { videoId: 'vid00000002', description: 'Theory' },
          { videoId: 'vid00000004', description: desc('n-queens') }
        ]),
        now: clock.now
      }
    )
    const resyncResult = await confirm(resyncPreview.previewId, [], clock)
    expect(resyncResult).toMatchObject({
      savedPlaylist: true,
      savedPlaylistEntries: 2,
      createdProblems: 0,
      newCategoryAssociations: 0
    })
    expect(await count('problems')).toBe(2)
  })

  it('protects only problems actively linked to saved playlists during category deletion', async () => {
    const category = await categoriesRepo.createCategory(
      createCategoryInputSchema.parse({ name: 'Theory' })
    )
    const manual = await problemsService.createProblem(
      createProblemInputSchema.parse({
        title: 'Manual Tutorial Problem',
        categoryIds: [category.id],
        tutorialUrl: 'https://www.youtube.com/watch?v=manual00001'
      })
    )
    const imported = await problemsService.createProblem(
      createProblemInputSchema.parse({ title: 'Standalone Import', categoryIds: [category.id] })
    )
    const linked = await problemsService.createProblem(
      createProblemInputSchema.parse({ title: 'Playlist Linked', categoryIds: [category.id] })
    )
    const pool = getPool()
    await pool.query(
      `INSERT INTO problem_sources (problem_id, youtube_video_id, video_url, origin, api_refreshed_at)
       VALUES ($1, 'vid00000009', 'https://www.youtube.com/watch?v=vid00000009', 'youtube_import', now())`,
      [imported.id]
    )
    const playlist = await pool.query<{ id: string }>(
      `INSERT INTO playlists (youtube_playlist_id, playlist_url)
       VALUES ('PLProtect8', 'https://www.youtube.com/playlist?list=PLProtect8') RETURNING id`
    )
    await pool.query(
      `INSERT INTO problem_sources (problem_id, playlist_id, youtube_video_id, video_url, origin, api_refreshed_at)
       VALUES ($1, $2, 'vid00000008', 'https://www.youtube.com/watch?v=vid00000008', 'playlist', now())`,
      [linked.id, playlist.rows[0].id]
    )

    const preview = await categoriesService.previewCategoryDeletion(category.id)
    expect(preview).toMatchObject({
      totalProblems: 3,
      exclusiveProblems: 3,
      deletableProblems: 2,
      protectedProblems: 1
    })
    const result = await categoriesService.deleteCategory({
      id: category.id,
      deleteProblems: true
    })
    expect(result).toMatchObject({ deletedProblems: 2, keptProtectedProblems: 1 })
    // Standalone manual and imported tutorial links do not make a problem undeletable.
    expect(await problemsService.getProblem(manual.id).catch(() => null)).toBeNull()
    expect(await problemsService.getProblem(imported.id).catch(() => null)).toBeNull()
    expect(await problemsService.getProblem(linked.id)).toBeTruthy()
  })

  it('keeps video entries and watched state when their problem is deleted, and keeps problems when a playlist is deleted', async () => {
    const category = await categoriesRepo.createCategory(
      createCategoryInputSchema.parse({ name: 'Deletion' })
    )
    const clock = clockAt()
    const preview = await prepare(
      {
        playlistUrl: PLAYLIST_URL,
        categoryId: category.id,
        savePlaylist: true,
        importProblems: true
      },
      createClient([{ videoId: 'vid00000001', description: desc('two-sum') }]),
      clock
    )
    const result = await confirm(
      preview.previewId,
      [create(preview.entries[0].entryId, 'Two Sum', TWO_SUM_URL)],
      clock
    )
    const problems = await listProblems()
    const problem = problems[0]
    await problemsService.setProblemSolved({ id: problem.id, isSolved: true })
    const detail = await playlistsService.getPlaylistDetail(result.playlistId as string)
    await playlistsService.setPlaylistEntryWatched({ entryId: detail.entries[0].id, watched: true })

    const solvedBefore = await playlistsService.getPlaylistDetail(result.playlistId as string)
    expect(solvedBefore.playlist.study).toMatchObject({ problemCount: 1, solvedCount: 1 })

    await problemsService.deleteProblem(problem.id)
    expect(await count('problems')).toBe(0)
    expect(await count('playlist_entries')).toBe(1)
    expect(await count('problem_sources')).toBe(0)
    const afterProblemDelete = await playlistsService.getPlaylistDetail(result.playlistId as string)
    expect(afterProblemDelete.entries[0]).toMatchObject({
      videoId: 'vid00000001',
      problemId: null,
      isWatched: true
    })
    expect(afterProblemDelete.playlist.study).toMatchObject({
      entryCount: 1,
      watchedCount: 1,
      problemCount: 0,
      solvedCount: 0
    })

    // Deleting the playlist keeps categories and independent problem data.
    const kept = await problemsService.createProblem(
      createProblemInputSchema.parse({
        title: 'Independent Problem',
        categoryIds: [category.id],
        tutorialUrl: 'https://www.youtube.com/watch?v=manual00001'
      })
    )
    await problemsService.setProblemSolved({ id: kept.id, isSolved: true })
    await playlistsService.deletePlaylistLocalData(result.playlistId as string)
    expect(await count('playlists')).toBe(0)
    expect(await count('playlist_entries')).toBe(0)
    expect(await count('category_playlists')).toBe(0)
    expect(await count('problems')).toBe(1)
    expect(await count('category_problems')).toBe(1)
    expect((await categoriesRepo.getCategoryById(category.id))?.id).toBe(category.id)
    const storedKept = await problemsService.getProblem(kept.id)
    expect(storedKept.isSolved).toBe(true)
    expect(storedKept.sources).toHaveLength(1)
    expect(storedKept.sources[0].playlistId).toBeNull()
  })

  it('allows a problem-only import to reuse an existing solved problem without resetting progress', async () => {
    const existing = await problemsService.createProblem(
      createProblemInputSchema.parse({
        title: 'Two Sum',
        platform: 'leetcode',
        problemUrl: TWO_SUM_URL
      })
    )
    const solved = await problemsService.setProblemSolved({ id: existing.id, isSolved: true })
    const clock = clockAt()
    const preview = await prepare(
      { playlistUrl: PLAYLIST_URL, savePlaylist: false, importProblems: true },
      createClient([
        { videoId: 'vid00000001', description: desc('two-sum') },
        { videoId: 'vid00000002', description: desc('two-sum') }
      ]),
      clock
    )
    const result = await confirm(
      preview.previewId,
      preview.entries.map((entry) => use(entry.entryId, existing.id)),
      clock
    )
    expect(result).toMatchObject({
      savedPlaylist: false,
      reusedProblems: 1,
      newTutorialAssociations: 2,
      refreshedTutorialAssociations: 0
    })
    expect(await count('problem_sources')).toBe(2)
    const stored = await problemsService.getProblem(existing.id)
    expect(stored.isSolved).toBe(true)
    expect(stored.solvedAt).toBe(solved.solvedAt)
  })
})
