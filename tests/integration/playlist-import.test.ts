import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../src/main/errors'
import { getPool } from '../../src/main/db/connection'
import * as categoriesRepo from '../../src/main/repositories/categories'
import * as problemsService from '../../src/main/services/problems'
import * as playlistsService from '../../src/main/services/playlists'
import * as importsService from '../../src/main/services/imports'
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
import { removePlaylistFromCategoryInputSchema } from '../../src/shared/schemas/playlist'
import type {
  YouTubeClientLike,
  YouTubePlaylistItem,
  YouTubePlaylistItemPage,
  YouTubePlaylistMetadata,
  YouTubeVideoMetadata
} from '../../src/main/services/youtube/client'
import {
  resetTestDatabase,
  setupTestDatabase,
  teardownTestDatabase,
  testDbEnabled
} from './helpers'

const MISSING_ID = '00000000-0000-4000-8000-000000000001'
const DAY_MS = 24 * 60 * 60 * 1000
const BASE_TIME = new Date()

const VID_TWO_SUM = 'vid00000001'
const VID_WORD_SEARCH = 'vid00000002'
const VID_N_QUEENS = 'vid00000003'
const VID_PRIVATE = 'priv0000001'

const TWO_SUM_URL = 'https://leetcode.com/problems/two-sum/'
const WORD_SEARCH_URL = 'https://leetcode.com/problems/word-search/'
const N_QUEENS_URL = 'https://leetcode.com/problems/n-queens/'
const PLAYLIST_URL = 'https://www.youtube.com/playlist?list=PLExample123'

function makeClock(start: Date = BASE_TIME): {
  now: () => Date
  set: (value: Date) => void
  advanceDays: (days: number) => void
} {
  let current = new Date(start.getTime())
  return {
    now: () => new Date(current.getTime()),
    set: (value: Date) => {
      current = new Date(value.getTime())
    },
    advanceDays: (days: number) => {
      current = new Date(current.getTime() + days * DAY_MS)
    }
  }
}

const desc = (...slugs: string[]): string =>
  `Problem links:\n${slugs.map((slug) => `https://leetcode.com/problems/${slug}/`).join('\n')}`

interface FakeVideo {
  videoId: string
  title?: string | null
  description?: string | null
  privacyStatus?: string | null
  uploadStatus?: string | null
  playlistItemId?: string
  position?: number | null
  playlistItemPrivacyStatus?: string | null
  omitMetadata?: boolean
}

function createClient(
  videos: FakeVideo[],
  playlistOptions: { title?: string | null; itemCount?: number } = {}
): {
  client: YouTubeClientLike
  getPlaylist: ReturnType<typeof vi.fn>
  listPlaylistItems: ReturnType<typeof vi.fn>
  getVideos: ReturnType<typeof vi.fn>
  rawItems: YouTubePlaylistItem[]
} {
  const rawItems: YouTubePlaylistItem[] = videos.map((video, index) => ({
    playlistItemId: video.playlistItemId ?? `item-${index + 1}`,
    videoId: video.videoId,
    title: video.title === undefined ? `YouTube Title ${video.videoId}` : video.title,
    description: video.description ?? null,
    position: video.position === undefined ? index : video.position,
    privacyStatus: video.playlistItemPrivacyStatus ?? video.privacyStatus ?? 'public'
  }))

  const metadata = new Map<string, YouTubeVideoMetadata>()
  for (const video of videos) {
    if (video.omitMetadata || metadata.has(video.videoId)) continue
    metadata.set(video.videoId, {
      id: video.videoId,
      title: video.title === undefined ? `YouTube Title ${video.videoId}` : video.title,
      description: video.description ?? null,
      privacyStatus: video.privacyStatus === undefined ? 'public' : video.privacyStatus,
      uploadStatus: video.uploadStatus ?? 'processed'
    })
  }

  const getPlaylist = vi.fn(async (playlistId: string): Promise<YouTubePlaylistMetadata> => ({
    id: playlistId,
    title: playlistOptions.title === undefined ? 'DSA Playlist' : playlistOptions.title,
    itemCount: playlistOptions.itemCount ?? rawItems.length
  }))
  const listPlaylistItems = vi.fn(async (): Promise<YouTubePlaylistItemPage> => ({
    items: rawItems,
    nextPageToken: null
  }))
  const getVideos = vi.fn(async (videoIds: string[]): Promise<YouTubeVideoMetadata[]> =>
    videoIds
      .map((id) => metadata.get(id))
      .filter((video): video is YouTubeVideoMetadata => Boolean(video))
  )
  const client: YouTubeClientLike = { getPlaylist, listPlaylistItems, getVideos }
  return { client, getPlaylist, listPlaylistItems, getVideos, rawItems }
}

function createPagedClient(videoIds: string[]): YouTubeClientLike {
  const items: YouTubePlaylistItem[] = videoIds.map((videoId, index) => ({
    playlistItemId: `page-item-${index + 1}`,
    videoId,
    title: `Video ${index + 1}`,
    description: null,
    position: index,
    privacyStatus: 'public'
  }))
  const pages: YouTubePlaylistItemPage[] = [
    { items: [items[0]], nextPageToken: 'page-2' },
    { items: [items[1]], nextPageToken: null }
  ]
  let pageIndex = 0
  return {
    getPlaylist: async (playlistId) => ({ id: playlistId, title: 'Paged', itemCount: 2 }),
    listPlaylistItems: async () => pages[pageIndex++] ?? { items: [], nextPageToken: null },
    getVideos: async (ids) =>
      ids.map((id) => ({
        id,
        title: `Title ${id}`,
        description: null,
        privacyStatus: 'public',
        uploadStatus: 'processed'
      }))
  }
}

function createFailingClient(): YouTubeClientLike {
  return {
    getPlaylist: vi.fn(async () => {
      throw new AppError('YOUTUBE_NETWORK_ERROR', 'Could not connect to YouTube.')
    }),
    listPlaylistItems: vi.fn(async () => ({ items: [], nextPageToken: null })),
    getVideos: vi.fn(async () => [])
  }
}

const createCategory = (name: string): ReturnType<typeof categoriesRepo.createCategory> =>
  categoriesRepo.createCategory(createCategoryInputSchema.parse({ name }))

const createProblem = (
  input: Record<string, unknown>
): ReturnType<typeof problemsService.createProblem> =>
  problemsService.createProblem(createProblemInputSchema.parse(input))

const listProblems = (
  filters: Record<string, unknown> = {}
): ReturnType<typeof problemsService.listProblems> =>
  problemsService.listProblems(problemListFiltersSchema.parse(filters))

const draft = (
  title: string,
  problemUrl: string,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> => ({
  title,
  platform: 'leetcode',
  problemUrl,
  ...overrides
})
const use = (entryId: string, problemId: string): Record<string, unknown> => ({
  entryId,
  action: 'use_existing' as const,
  problemId
})
const create = (entryId: string, problem: Record<string, unknown>): Record<string, unknown> => ({
  entryId,
  action: 'create_problem' as const,
  problem
})
const skip = (entryId: string): Record<string, unknown> => ({ entryId, action: 'skip' as const })

async function prepare(
  input: Record<string, unknown>,
  client: YouTubeClientLike,
  clock: { now: () => Date },
  options: { maxPages?: number } = {}
): ReturnType<typeof importsService.prepareImport> {
  return importsService.prepareImport(prepareImportInputSchema.parse(input), {
    client,
    now: clock.now,
    ...options
  })
}

async function prepareResync(
  input: Record<string, unknown>,
  client: YouTubeClientLike,
  clock: { now: () => Date }
): ReturnType<typeof importsService.preparePlaylistResync> {
  return importsService.preparePlaylistResync(prepareResyncInputSchema.parse(input), {
    client,
    now: clock.now
  })
}

async function confirm(
  previewId: string,
  decisions: Array<Record<string, unknown>>,
  clock: { now: () => Date }
): ReturnType<typeof importsService.confirmImport> {
  return importsService.confirmImport(confirmImportInputSchema.parse({ previewId, decisions }), {
    now: clock.now
  })
}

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

async function countRows(
  table:
    | 'playlists'
    | 'problems'
    | 'category_problems'
    | 'category_playlists'
    | 'problem_sources'
    | 'app_settings'
): Promise<number> {
  const result = await getPool().query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM ${table}`
  )
  return result.rows[0].count
}

async function categoryProblemRows(categoryId: string): Promise<
  Array<{
    problem_id: string
    title: string
    position: number
    added_at: Date
  }>
> {
  const result = await getPool().query<{
    problem_id: string
    title: string
    position: number
    added_at: Date
  }>(
    `SELECT cp.problem_id, p.title, cp.position, cp.added_at
     FROM category_problems cp
     JOIN problems p ON p.id = cp.problem_id
     WHERE cp.category_id = $1
     ORDER BY cp.position ASC`,
    [categoryId]
  )
  return result.rows
}

async function playlistSourceRows(playlistId: string): Promise<
  Array<{
    youtube_video_id: string
    video_url: string
    position: number
    problem_id: string
    title: string
    api_refreshed_at: Date
  }>
> {
  const result = await getPool().query<{
    youtube_video_id: string
    video_url: string
    position: number
    problem_id: string
    title: string
    api_refreshed_at: Date
  }>(
    `SELECT ps.youtube_video_id, ps.video_url, ps.position, ps.problem_id, p.title, ps.api_refreshed_at
     FROM problem_sources ps
     JOIN problems p ON p.id = ps.problem_id
     WHERE ps.playlist_id = $1
     ORDER BY ps.position ASC`,
    [playlistId]
  )
  return result.rows
}

describe.skipIf(!testDbEnabled)('playlist import backend integration', () => {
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

  it('Scenario A — prepares without mutating the database, then imports confirmed entries in order', async () => {
    const category = await createCategory('Backtracking')
    const clock = makeClock()
    const client = createClient([
      {
        videoId: VID_TWO_SUM,
        title: 'YouTube Two Sum Lesson',
        description: desc('two-sum'),
        position: 0
      },
      {
        videoId: VID_WORD_SEARCH,
        title: 'YouTube Word Search Lesson',
        description: desc('word-search'),
        position: 1
      },
      {
        videoId: VID_N_QUEENS,
        title: 'YouTube N Queens Lesson',
        description: desc('n-queens'),
        position: 2
      }
    ]).client

    const preview = await prepare(
      { categoryId: category.id, playlistUrl: PLAYLIST_URL },
      client,
      clock
    )

    expect(preview.mode).toBe('import')
    expect(preview.playlist).toEqual({
      id: null,
      youtubePlaylistId: 'PLExample123',
      playlistUrl: PLAYLIST_URL,
      title: 'DSA Playlist'
    })
    expect(preview.isComplete).toBe(true)
    expect(preview.canConfirm).toBe(true)
    expect(preview.incompleteReason).toBeNull()
    expect(preview.expiresAt).toBe(new Date(BASE_TIME.getTime() + 15 * 60 * 1000).toISOString())
    expect(preview.removedSources).toEqual([])
    expect(preview.entries.map((entry) => entry.resolutionStatus)).toEqual([
      'explicit_reference',
      'explicit_reference',
      'explicit_reference'
    ])
    expect(preview.entries.map((entry) => entry.position)).toEqual([0, 1, 2])
    expect(preview.entries.map((entry) => entry.originalTitle)).toEqual([
      'YouTube Two Sum Lesson',
      'YouTube Word Search Lesson',
      'YouTube N Queens Lesson'
    ])

    for (const table of [
      'playlists',
      'problems',
      'category_problems',
      'category_playlists',
      'problem_sources'
    ] as const) {
      expect(await countRows(table)).toBe(0)
    }

    const result = await confirm(
      preview.previewId,
      preview.entries.map((entry, index) =>
        create(
          entry.entryId,
          draft(
            ['Two Sum', 'Word Search', 'N-Queens'][index],
            [TWO_SUM_URL, WORD_SEARCH_URL, N_QUEENS_URL][index]
          )
        )
      ),
      clock
    )

    expect(result).toEqual({
      playlistId: expect.any(String),
      categoryId: category.id,
      savedPlaylist: true,
      savedPlaylistEntries: 3,
      selectedEntries: 3,
      createdProblems: 3,
      reusedProblems: 0,
      newCategoryAssociations: 3,
      newPlaylistCategoryAssociation: true,
      newTutorialAssociations: 3,
      refreshedTutorialAssociations: 0,
      removedTutorialAssociations: 0,
      skippedEntries: 0
    })

    expect(await countRows('playlists')).toBe(1)
    expect(await countRows('problems')).toBe(3)
    expect(await countRows('category_problems')).toBe(3)
    expect(await countRows('category_playlists')).toBe(1)
    expect(await countRows('problem_sources')).toBe(3)
    expect(await countRows('app_settings')).toBe(0)

    const playlistRow = (
      await getPool().query<{
        id: string
        youtube_playlist_id: string
        youtube_title: string | null
        metadata_refreshed_at: Date | null
        last_synced_at: Date | null
        playlist_url: string
      }>(
        'SELECT id, youtube_playlist_id, youtube_title, metadata_refreshed_at, last_synced_at, playlist_url FROM playlists'
      )
    ).rows[0]
    expect(playlistRow).toMatchObject({
      id: result.playlistId!,
      youtube_playlist_id: 'PLExample123',
      youtube_title: 'DSA Playlist',
      playlist_url: PLAYLIST_URL
    })
    expect(playlistRow.metadata_refreshed_at?.toISOString()).toBe(clock.now().toISOString())
    expect(playlistRow.last_synced_at?.toISOString()).toBe(clock.now().toISOString())

    const problems = await getPool().query<{
      title: string
      provenance: string
      problem_url: string
      is_solved: boolean
    }>('SELECT title, provenance, problem_url, is_solved FROM problems')
    expect(problems.rows.map((row) => row.title).sort()).toEqual([
      'N-Queens',
      'Two Sum',
      'Word Search'
    ])
    expect(problems.rows.every((row) => row.provenance === 'playlist_import')).toBe(true)
    expect(problems.rows.every((row) => row.is_solved === false)).toBe(true)
    expect(problems.rows.some((row) => row.title.includes('YouTube'))).toBe(false)

    const associations = await categoryProblemRows(category.id)
    expect(associations.map((row) => row.title)).toEqual(['Two Sum', 'Word Search', 'N-Queens'])
    expect(associations.map((row) => row.position)).toEqual([0, 1, 2])

    const sources = await playlistSourceRows(result.playlistId!)
    expect(sources.map((row) => [row.youtube_video_id, row.title, row.position])).toEqual([
      [VID_TWO_SUM, 'Two Sum', 0],
      [VID_WORD_SEARCH, 'Word Search', 1],
      [VID_N_QUEENS, 'N-Queens', 2]
    ])
    expect(sources.map((row) => row.video_url)).toEqual([
      `https://www.youtube.com/watch?v=${VID_TWO_SUM}`,
      `https://www.youtube.com/watch?v=${VID_WORD_SEARCH}`,
      `https://www.youtube.com/watch?v=${VID_N_QUEENS}`
    ])
    expect(
      sources.every((row) => row.api_refreshed_at.toISOString() === clock.now().toISOString())
    ).toBe(true)
  })

  it('Scenario B — reuses an existing solved problem and preserves progress, positions, and manual sources', async () => {
    const backtracking = await createCategory('Backtracking')
    const graphs = await createCategory('Graphs')
    const wordSearch = await createProblem({
      title: 'Word Search',
      platform: 'leetcode',
      problemUrl: WORD_SEARCH_URL,
      difficulty: 'medium',
      categoryIds: [backtracking.id],
      tutorialUrl: 'https://www.youtube.com/watch?v=manual00001'
    })
    const solved = await problemsService.setProblemSolved({ id: wordSearch.id, isSolved: true })
    const beforeAssociation = await categoryProblemRows(backtracking.id)

    const clock = makeClock()
    const client = createClient([
      {
        videoId: VID_WORD_SEARCH,
        title: 'YouTube Word Search',
        description: desc('word-search'),
        position: 0
      }
    ]).client
    const preview = await prepare(
      { categoryId: graphs.id, playlistUrl: 'https://www.youtube.com/playlist?list=PLExisting' },
      client,
      clock
    )

    const entry = preview.entries[0]
    expect(entry.resolutionStatus).toBe('existing_problem')
    expect(entry.existingProblem).toMatchObject({
      id: wordSearch.id,
      title: 'Word Search',
      isSolved: true,
      solvedAt: solved.solvedAt,
      categories: [{ id: backtracking.id, name: 'Backtracking' }]
    })

    const result = await confirm(preview.previewId, [use(entry.entryId, wordSearch.id)], clock)
    expect(result).toMatchObject({
      selectedEntries: 1,
      createdProblems: 0,
      reusedProblems: 1,
      newCategoryAssociations: 1,
      newPlaylistCategoryAssociation: true,
      newTutorialAssociations: 1,
      refreshedTutorialAssociations: 0,
      skippedEntries: 0
    })

    expect(await countRows('problems')).toBe(1)
    const stored = await problemsService.getProblem(wordSearch.id)
    expect(stored.isSolved).toBe(true)
    expect(stored.solvedAt).toBe(solved.solvedAt)
    expect(stored.title).toBe('Word Search')
    expect(stored.problemUrl).toBe(WORD_SEARCH_URL)
    expect(stored.categories.map((category) => category.id).sort()).toEqual(
      [backtracking.id, graphs.id].sort()
    )
    expect(stored.sources).toHaveLength(2)
    expect(stored.sources.filter((source) => source.playlistId! === null)).toHaveLength(1)
    expect(
      stored.sources.filter((source) => source.playlistId! === result.playlistId!)
    ).toHaveLength(1)

    expect(await categoryProblemRows(backtracking.id)).toEqual(beforeAssociation)
    const graphAssociations = await categoryProblemRows(graphs.id)
    expect(graphAssociations.map((row) => [row.title, row.position])).toEqual([['Word Search', 0]])
  })

  it('Scenario C — repeated import is idempotent, refreshes sources, and does not reset progress', async () => {
    const category = await createCategory('Repeated')
    const clock = makeClock()
    const videos: FakeVideo[] = [
      { videoId: VID_TWO_SUM, description: desc('two-sum'), position: 0 },
      { videoId: VID_WORD_SEARCH, description: desc('word-search'), position: 1 }
    ]
    const firstPreview = await prepare(
      { categoryId: category.id, playlistUrl: 'https://www.youtube.com/playlist?list=PLRepeat123' },
      createClient(videos).client,
      clock
    )
    const firstResult = await confirm(
      firstPreview.previewId,
      firstPreview.entries.map((entry, index) =>
        create(
          entry.entryId,
          draft(['Two Sum', 'Word Search'][index], [TWO_SUM_URL, WORD_SEARCH_URL][index])
        )
      ),
      clock
    )

    const all = await listProblems()
    const twoSum = all.find((problem) => problem.title === 'Two Sum')
    expect(twoSum).toBeDefined()
    if (!twoSum) throw new Error('Two Sum was not created.')
    const solved = await problemsService.setProblemSolved({ id: twoSum.id, isSolved: true })

    clock.advanceDays(1)
    const secondPreview = await prepare(
      { categoryId: category.id, playlistUrl: 'https://www.youtube.com/playlist?list=PLRepeat123' },
      createClient(videos).client,
      clock
    )
    expect(secondPreview.playlist.id).toBe(firstResult.playlistId!)
    expect(secondPreview.entries.map((entry) => entry.resolutionStatus)).toEqual([
      'existing_problem',
      'existing_problem'
    ])

    const secondResult = await confirm(
      secondPreview.previewId,
      secondPreview.entries.map((entry) => {
        const problem = entry.existingProblem
        if (!problem) throw new Error('Existing problem was not present.')
        return use(entry.entryId, problem.id)
      }),
      clock
    )

    expect(secondResult).toMatchObject({
      playlistId: firstResult.playlistId!,
      selectedEntries: 2,
      createdProblems: 0,
      reusedProblems: 2,
      newCategoryAssociations: 0,
      newPlaylistCategoryAssociation: false,
      newTutorialAssociations: 0,
      refreshedTutorialAssociations: 2,
      removedTutorialAssociations: 0,
      skippedEntries: 0
    })

    expect(await countRows('playlists')).toBe(1)
    expect(await countRows('problems')).toBe(2)
    expect(await countRows('category_problems')).toBe(2)
    expect(await countRows('category_playlists')).toBe(1)
    expect(await countRows('problem_sources')).toBe(2)

    const stored = await problemsService.getProblem(twoSum.id)
    expect(stored.isSolved).toBe(true)
    expect(stored.solvedAt).toBe(solved.solvedAt)

    const playlistRow = (
      await getPool().query<{ last_synced_at: Date; metadata_refreshed_at: Date }>(
        'SELECT last_synced_at, metadata_refreshed_at FROM playlists WHERE id = $1',
        [firstResult.playlistId!]
      )
    ).rows[0]
    expect(playlistRow.last_synced_at.toISOString()).toBe(clock.now().toISOString())
    expect(playlistRow.metadata_refreshed_at.toISOString()).toBe(clock.now().toISOString())

    const sources = await playlistSourceRows(firstResult.playlistId!)
    expect(
      sources.every((row) => row.api_refreshed_at.toISOString() === clock.now().toISOString())
    ).toBe(true)

    await expectAppError(
      confirm(secondPreview.previewId, [skip(secondPreview.entries[0].entryId)], clock),
      'IMPORT_PREVIEW_COMPLETED'
    )
    expect(await countRows('problems')).toBe(2)
    expect(await countRows('problem_sources')).toBe(2)
  })

  it('Scenario D — overlapping playlists share canonical problems and append only new problems', async () => {
    const category = await createCategory('Merged')
    const clock = makeClock()

    const firstPreview = await prepare(
      { categoryId: category.id, playlistUrl: 'https://www.youtube.com/playlist?list=PLMergeA' },
      createClient([
        { videoId: VID_TWO_SUM, description: desc('two-sum'), position: 0 },
        { videoId: VID_WORD_SEARCH, description: desc('word-search'), position: 1 }
      ]).client,
      clock
    )
    await confirm(
      firstPreview.previewId,
      firstPreview.entries.map((entry, index) =>
        create(
          entry.entryId,
          draft(['Two Sum', 'Word Search'][index], [TWO_SUM_URL, WORD_SEARCH_URL][index])
        )
      ),
      clock
    )
    const before = await categoryProblemRows(category.id)

    const secondPreview = await prepare(
      { categoryId: category.id, playlistUrl: 'https://www.youtube.com/playlist?list=PLMergeB' },
      createClient([
        { videoId: VID_WORD_SEARCH, description: desc('word-search'), position: 0 },
        { videoId: VID_N_QUEENS, description: desc('n-queens'), position: 1 }
      ]).client,
      clock
    )
    expect(secondPreview.entries.map((entry) => entry.resolutionStatus)).toEqual([
      'existing_problem',
      'explicit_reference'
    ])
    const wordSearchEntry = secondPreview.entries[0]
    const sharedProblem = wordSearchEntry.existingProblem
    if (!sharedProblem) throw new Error('Shared problem was not matched.')

    const result = await confirm(
      secondPreview.previewId,
      [
        use(wordSearchEntry.entryId, sharedProblem.id),
        create(secondPreview.entries[1].entryId, draft('N-Queens', N_QUEENS_URL))
      ],
      clock
    )
    expect(result).toMatchObject({
      createdProblems: 1,
      reusedProblems: 1,
      newCategoryAssociations: 1,
      newPlaylistCategoryAssociation: true,
      newTutorialAssociations: 2,
      skippedEntries: 0
    })

    expect(await countRows('playlists')).toBe(2)
    expect(await countRows('problems')).toBe(3)
    expect(await countRows('category_problems')).toBe(3)
    expect(await countRows('category_playlists')).toBe(2)
    expect(await countRows('problem_sources')).toBe(4)

    const after = await categoryProblemRows(category.id)
    expect(after.map((row) => row.title)).toEqual(['Two Sum', 'Word Search', 'N-Queens'])
    expect(after[0]).toMatchObject({
      problem_id: before[0].problem_id,
      position: before[0].position
    })
    expect(after[1]).toMatchObject({
      problem_id: before[1].problem_id,
      position: before[1].position
    })
    expect(after[1].added_at.toISOString()).toBe(before[1].added_at.toISOString())
  })

  it('keeps repeated playlist occurrences visible and records one source at the earliest selected occurrence', async () => {
    const category = await createCategory('Repeats')
    const existing = await createProblem({
      title: 'Two Sum',
      platform: 'leetcode',
      problemUrl: TWO_SUM_URL
    })
    const clock = makeClock()

    const repeatedPreview = await prepare(
      {
        categoryId: category.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLRepeatOccurrence'
      },
      createClient([
        {
          videoId: VID_TWO_SUM,
          playlistItemId: 'item-a',
          title: 'First occurrence',
          description: desc('two-sum'),
          position: 0
        },
        {
          videoId: VID_TWO_SUM,
          playlistItemId: 'item-b',
          title: 'Second occurrence',
          description: desc('two-sum'),
          position: 3
        }
      ]).client,
      clock
    )

    expect(repeatedPreview.entries).toHaveLength(2)
    expect(repeatedPreview.entries.map((entry) => entry.playlistItemId)).toEqual([
      'item-a',
      'item-b'
    ])
    expect(repeatedPreview.entries.map((entry) => entry.videoId)).toEqual([
      VID_TWO_SUM,
      VID_TWO_SUM
    ])
    expect(repeatedPreview.entries.map((entry) => entry.position)).toEqual([0, 3])
    expect(
      repeatedPreview.entries.every(
        (entry) =>
          entry.resolutionStatus === 'existing_problem' && entry.existingProblem?.id === existing.id
      )
    ).toBe(true)

    const bothSelected = await confirm(
      repeatedPreview.previewId,
      repeatedPreview.entries.map((entry) => use(entry.entryId, existing.id)),
      clock
    )
    expect(bothSelected).toMatchObject({
      selectedEntries: 2,
      createdProblems: 0,
      reusedProblems: 1,
      newCategoryAssociations: 1,
      newTutorialAssociations: 1,
      refreshedTutorialAssociations: 0,
      skippedEntries: 0
    })
    const sources = await playlistSourceRows(bothSelected.playlistId!)
    expect(sources).toHaveLength(1)
    expect(sources[0]).toMatchObject({
      youtube_video_id: VID_TWO_SUM,
      problem_id: existing.id,
      position: 0
    })

    // When the earliest occurrence is skipped, the first selected occurrence decides the position.
    const secondCategory = await createCategory('Repeats 2')
    const preview = await prepare(
      {
        categoryId: secondCategory.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLRepeatSkip'
      },
      createClient([
        {
          videoId: VID_TWO_SUM,
          playlistItemId: 'skip-a',
          description: desc('two-sum'),
          position: 1
        },
        {
          videoId: VID_TWO_SUM,
          playlistItemId: 'take-b',
          description: desc('two-sum'),
          position: 2
        }
      ]).client,
      clock
    )
    const selected = await confirm(
      preview.previewId,
      [skip(preview.entries[0].entryId), use(preview.entries[1].entryId, existing.id)],
      clock
    )
    expect(selected).toMatchObject({
      selectedEntries: 1,
      skippedEntries: 1,
      newTutorialAssociations: 1,
      newCategoryAssociations: 1,
      reusedProblems: 1
    })
    const skippedFirstSources = await playlistSourceRows(selected.playlistId!)
    expect(skippedFirstSources).toHaveLength(1)
    expect(skippedFirstSources[0].position).toBe(2)
  })

  it('Scenario E — keeps multiple references ambiguous and associates only the explicit user selection', async () => {
    const category = await createCategory('Ambiguous')
    const twoSum = await createProblem({
      title: 'Two Sum',
      platform: 'leetcode',
      problemUrl: TWO_SUM_URL
    })
    const wordSearch = await createProblem({
      title: 'Word Search',
      platform: 'leetcode',
      problemUrl: WORD_SEARCH_URL
    })
    const clock = makeClock()

    const preview = await prepare(
      { categoryId: category.id, playlistUrl: 'https://www.youtube.com/playlist?list=PLAmbiguous' },
      createClient([
        {
          videoId: VID_TWO_SUM,
          description: desc('two-sum', 'word-search'),
          position: 0
        },
        {
          videoId: VID_WORD_SEARCH,
          title: 'Lesson without links',
          description: 'No problem links here.',
          position: 1
        }
      ]).client,
      clock
    )

    expect(preview.entries.map((entry) => entry.resolutionStatus)).toEqual([
      'ambiguous',
      'unresolved'
    ])
    expect(preview.entries[0].existingProblem).toBeUndefined()
    expect(preview.entries[0].explicitProblemLinks.map((link) => link.canonicalUrl).sort()).toEqual(
      [TWO_SUM_URL, WORD_SEARCH_URL].sort()
    )
    expect(preview.entries[1].explicitProblemLinks).toEqual([])

    const result = await confirm(
      preview.previewId,
      [use(preview.entries[0].entryId, twoSum.id)],
      clock
    )
    expect(result).toMatchObject({
      selectedEntries: 1,
      skippedEntries: 1,
      createdProblems: 0,
      reusedProblems: 1,
      newCategoryAssociations: 1,
      newTutorialAssociations: 1
    })

    const storedTwoSum = await problemsService.getProblem(twoSum.id)
    expect(storedTwoSum.categories.map((item) => item.id)).toEqual([category.id])
    expect(storedTwoSum.sources).toHaveLength(1)
    expect(storedTwoSum.sources[0]).toMatchObject({
      playlistId: result.playlistId!,
      youtubeVideoId: VID_TWO_SUM
    })

    const storedWordSearch = await problemsService.getProblem(wordSearch.id)
    expect(storedWordSearch.categories).toEqual([])
    expect(storedWordSearch.sources).toEqual([])
  })

  it('matches by canonical identity only: same titles on different platforms stay separate', async () => {
    await createProblem({
      title: 'Two Sum',
      platform: 'leetcode',
      problemUrl: TWO_SUM_URL
    })
    await createProblem({
      title: 'Two Sum',
      platform: 'geeksforgeeks',
      problemUrl: 'https://www.geeksforgeeks.org/problems/two-sum/1'
    })
    const code360 = await createProblem({
      title: 'Code360 Target',
      platform: 'code360',
      platformProblemId: '673154'
    })
    const category = await createCategory('Identity')
    const clock = makeClock()

    const leetcodePreview = await prepare(
      { categoryId: category.id, playlistUrl: 'https://www.youtube.com/playlist?list=PLIdentityA' },
      createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }]).client,
      clock
    )
    expect(leetcodePreview.entries[0].resolutionStatus).toBe('existing_problem')
    expect(leetcodePreview.entries[0].existingProblem).toMatchObject({
      title: 'Two Sum',
      platform: 'leetcode',
      problemUrl: TWO_SUM_URL
    })

    // The Code360 URL slug differs, but the platform identifier matches reliably.
    const code360Preview = await prepare(
      { categoryId: category.id, playlistUrl: 'https://www.youtube.com/playlist?list=PLIdentityB' },
      createClient([
        {
          videoId: VID_WORD_SEARCH,
          description: 'https://www.naukri.com/code360/problems/different-slug_673154'
        }
      ]).client,
      clock
    )
    expect(code360Preview.entries[0].resolutionStatus).toBe('existing_problem')
    expect(code360Preview.entries[0].existingProblem).toMatchObject({
      id: code360.id,
      title: 'Code360 Target',
      platform: 'code360'
    })
  })

  it('flags conflicting URL and platform identifier identities for the same reference', async () => {
    const urlOwner = await createProblem({
      title: 'URL Owner',
      platform: 'code360',
      platformProblemId: '999',
      problemUrl: 'https://www.naukri.com/code360/problems/two-sum_100'
    })
    const idOwner = await createProblem({
      title: 'ID Owner',
      platform: 'code360',
      platformProblemId: '100',
      problemUrl: 'https://www.naukri.com/code360/problems/other-problem_100'
    })
    const category = await createCategory('Conflict Identity')
    const clock = makeClock()

    const preview = await prepare(
      {
        categoryId: category.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLIdentityConflict'
      },
      createClient([
        {
          videoId: VID_TWO_SUM,
          description: 'https://www.naukri.com/code360/problems/two-sum_100'
        }
      ]).client,
      clock
    )
    const entry = preview.entries[0]
    expect(entry.resolutionStatus).toBe('conflict')
    expect(entry.existingProblem).toBeUndefined()
    expect(entry.conflictDetails).toMatchObject({
      reason: 'identity_mismatch',
      conflictFields: ['problemUrl', 'platformProblemId']
    })
    expect(entry.conflictDetails?.existingProblems.map((item) => item.id).sort()).toEqual(
      [urlOwner.id, idOwner.id].sort()
    )

    // An explicit user selection resolves the conflict for this entry only.
    const resolved = await confirm(preview.previewId, [use(entry.entryId, urlOwner.id)], clock)
    expect(resolved).toMatchObject({
      selectedEntries: 1,
      createdProblems: 0,
      reusedProblems: 1,
      newTutorialAssociations: 1,
      newCategoryAssociations: 1
    })
    const storedUrlOwner = await problemsService.getProblem(urlOwner.id)
    expect(storedUrlOwner.sources).toHaveLength(1)
    const storedIdOwner = await problemsService.getProblem(idOwner.id)
    expect(storedIdOwner.sources).toEqual([])
    expect(storedIdOwner.categories).toEqual([])
  })

  it('Scenario F — rolls back all changes when a selected existing problem disappears before confirmation', async () => {
    const category = await createCategory('Rollback')
    const stable = await createProblem({
      title: 'Stable Solved',
      platform: 'leetcode',
      problemUrl: N_QUEENS_URL,
      categoryIds: [category.id]
    })
    const solved = await problemsService.setProblemSolved({ id: stable.id, isSolved: true })
    const temporary = await createProblem({
      title: 'Temporary Target',
      platform: 'leetcode',
      problemUrl: WORD_SEARCH_URL
    })
    const clock = makeClock()
    const preview = await prepare(
      {
        categoryId: category.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLRollback'
      },
      createClient([
        { videoId: VID_TWO_SUM, description: desc('two-sum'), position: 0 },
        { videoId: VID_WORD_SEARCH, description: desc('word-search'), position: 1 }
      ]).client,
      clock
    )

    await problemsService.deleteProblem(temporary.id)

    await expectAppError(
      confirm(
        preview.previewId,
        [
          create(preview.entries[0].entryId, draft('Would Be Created', TWO_SUM_URL)),
          use(preview.entries[1].entryId, temporary.id)
        ],
        clock
      ),
      'NOT_FOUND'
    )

    expect(await countRows('problems')).toBe(1)
    expect(await countRows('playlists')).toBe(0)
    expect(await countRows('problem_sources')).toBe(0)
    expect(await countRows('category_problems')).toBe(1)
    expect(await countRows('category_playlists')).toBe(0)

    const stored = await problemsService.getProblem(stable.id)
    expect(stored.title).toBe('Stable Solved')
    expect(stored.isSolved).toBe(true)
    expect(stored.solvedAt).toBe(solved.solvedAt)
  })

  it('revalidates stale previews, rejects duplicate identities, and allows retry after a conflict', async () => {
    const category = await createCategory('Stale')
    const clock = makeClock()
    const preview = await prepare(
      { categoryId: category.id, playlistUrl: 'https://www.youtube.com/playlist?list=PLStale' },
      createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }]).client,
      clock
    )
    expect(preview.entries[0].resolutionStatus).toBe('explicit_reference')

    const existing = await createProblem({
      title: 'Two Sum',
      platform: 'leetcode',
      problemUrl: TWO_SUM_URL
    })

    const error = await expectAppError(
      confirm(
        preview.previewId,
        [create(preview.entries[0].entryId, draft('Duplicate Two Sum', TWO_SUM_URL))],
        clock
      ),
      'CONFLICT'
    )
    expect(error.details).toMatchObject({
      conflictFields: ['problemUrl'],
      existingProblems: [{ id: existing.id, title: 'Two Sum' }]
    })
    expect(await countRows('problems')).toBe(1)
    expect(await countRows('playlists')).toBe(0)
    expect(await countRows('problem_sources')).toBe(0)

    const retry = await confirm(
      preview.previewId,
      [use(preview.entries[0].entryId, existing.id)],
      clock
    )
    expect(retry).toMatchObject({
      selectedEntries: 1,
      createdProblems: 0,
      reusedProblems: 1,
      newTutorialAssociations: 1,
      newCategoryAssociations: 1,
      skippedEntries: 0
    })
    expect(await countRows('problems')).toBe(1)
  })

  it('treats a conflicting existing source association as a conflict and never reassigns silently', async () => {
    const category = await createCategory('Source Conflict')
    const problemA = await createProblem({
      title: 'Problem A',
      platform: 'leetcode',
      problemUrl: TWO_SUM_URL
    })
    const clock = makeClock()
    const playlistUrl = 'https://www.youtube.com/playlist?list=PLSourceConflict'

    const firstPreview = await prepare(
      { categoryId: category.id, playlistUrl },
      createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }]).client,
      clock
    )
    const firstResult = await confirm(
      firstPreview.previewId,
      [use(firstPreview.entries[0].entryId, problemA.id)],
      clock
    )

    const problemB = await createProblem({
      title: 'Problem B',
      platform: 'leetcode',
      problemUrl: WORD_SEARCH_URL
    })
    const secondPreview = await prepare(
      { categoryId: category.id, playlistUrl },
      createClient([{ videoId: VID_TWO_SUM, description: desc('word-search') }]).client,
      clock
    )
    const entry = secondPreview.entries[0]
    expect(entry.resolutionStatus).toBe('conflict')
    expect(entry.conflictDetails).toMatchObject({
      reason: 'source_association_mismatch',
      conflictFields: ['existingSource'],
      existingSourceProblemId: problemA.id
    })
    expect(entry.conflictDetails?.existingProblems.map((item) => item.id).sort()).toEqual(
      [problemA.id, problemB.id].sort()
    )

    await expectAppError(
      confirm(secondPreview.previewId, [use(entry.entryId, problemB.id)], clock),
      'CONFLICT'
    )
    let sources = await playlistSourceRows(firstResult.playlistId!)
    expect(sources).toHaveLength(1)
    expect(sources[0].problem_id).toBe(problemA.id)

    // Selecting the problem that already owns the source is consistent and refreshes it.
    const resolved = await confirm(
      secondPreview.previewId,
      [use(entry.entryId, problemA.id)],
      clock
    )
    expect(resolved).toMatchObject({
      selectedEntries: 1,
      createdProblems: 0,
      reusedProblems: 1,
      newTutorialAssociations: 0,
      refreshedTutorialAssociations: 1,
      skippedEntries: 0
    })
    sources = await playlistSourceRows(firstResult.playlistId!)
    expect(sources).toHaveLength(1)
    expect(sources[0].problem_id).toBe(problemA.id)
    expect(await countRows('problems')).toBe(2)
  })

  it('rejects non-skip decisions for unavailable entries and unknown preview entries', async () => {
    const category = await createCategory('Unavailable')
    const clock = makeClock()
    const preview = await prepare(
      {
        categoryId: category.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLUnavailable'
      },
      createClient([
        {
          videoId: VID_PRIVATE,
          title: 'Private video',
          description: null,
          privacyStatus: 'private',
          position: 0
        },
        {
          videoId: VID_TWO_SUM,
          title: 'Lesson without links',
          description: 'No links.',
          position: 1
        }
      ]).client,
      clock
    )
    const unavailable = preview.entries[0]
    expect(unavailable).toMatchObject({
      availability: 'unavailable',
      unavailableReason: 'private',
      resolutionStatus: 'unavailable',
      videoId: VID_PRIVATE
    })
    expect(preview.entries[1].resolutionStatus).toBe('unresolved')

    await expectAppError(
      confirm(
        preview.previewId,
        [create(unavailable.entryId, draft('Two Sum', TWO_SUM_URL))],
        clock
      ),
      'INVALID_INPUT'
    )
    await expectAppError(
      confirm(
        preview.previewId,
        [create(unavailable.entryId, draft('Two Sum', TWO_SUM_URL)), use(MISSING_ID, MISSING_ID)],
        clock
      ),
      'INVALID_INPUT'
    )
    expect(await countRows('playlists')).toBe(0)
    expect(await countRows('problems')).toBe(0)

    const skipped = await confirm(preview.previewId, [skip(unavailable.entryId)], clock)
    expect(skipped).toMatchObject({
      selectedEntries: 0,
      skippedEntries: 2,
      createdProblems: 0,
      reusedProblems: 0,
      newTutorialAssociations: 0,
      newCategoryAssociations: 0
    })
    expect(await countRows('problems')).toBe(0)
    expect(await countRows('problem_sources')).toBe(0)
    expect(await countRows('playlists')).toBe(1)
  })

  it('supports preview cancellation, expiration, unknown ids, and rejects incomplete previews', async () => {
    const category = await createCategory('Lifecycle')
    const clock = makeClock()
    const client = createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }]).client

    const cancelled = await prepare(
      {
        categoryId: category.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLLifecycleA'
      },
      client,
      clock
    )
    await expect(
      importsService.cancelImportPreview(cancelled.previewId, { now: clock.now })
    ).resolves.toBeNull()
    await expectAppError(confirm(cancelled.previewId, [], clock), 'NOT_FOUND')
    await expectAppError(
      importsService.cancelImportPreview(cancelled.previewId, { now: clock.now }),
      'NOT_FOUND'
    )

    const expiring = await prepare(
      {
        categoryId: category.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLLifecycleB'
      },
      client,
      clock
    )
    clock.set(new Date(clock.now().getTime() + 16 * 60 * 1000))
    await expectAppError(confirm(expiring.previewId, [], clock), 'IMPORT_PREVIEW_EXPIRED')
    await expectAppError(
      importsService.cancelImportPreview(expiring.previewId, { now: clock.now }),
      'IMPORT_PREVIEW_EXPIRED'
    )

    await expectAppError(confirm(MISSING_ID, [], clock), 'NOT_FOUND')
    await expectAppError(
      importsService.cancelImportPreview(MISSING_ID, { now: clock.now }),
      'NOT_FOUND'
    )

    const incomplete = await importsService.prepareImport(
      prepareImportInputSchema.parse({
        categoryId: category.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLLifecycleC'
      }),
      { client: createPagedClient([VID_TWO_SUM, VID_WORD_SEARCH]), now: clock.now, maxPages: 1 }
    )
    expect(incomplete.isComplete).toBe(false)
    expect(incomplete.incompleteReason).toBe('MAX_PAGES_REACHED')
    expect(incomplete.canConfirm).toBe(false)
    expect(incomplete.entries).toHaveLength(1)
    await expectAppError(confirm(incomplete.previewId, [], clock), 'IMPORT_PREVIEW_INCOMPLETE')
    expect(await countRows('playlists')).toBe(0)
    expect(await countRows('problems')).toBe(0)
  })

  it('rejects missing categories and playlists without calling YouTube when possible', async () => {
    const category = await createCategory('Validation')
    const clock = makeClock()
    const client = createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }])

    await expectAppError(
      prepare({ categoryId: MISSING_ID, playlistUrl: PLAYLIST_URL }, client.client, clock),
      'NOT_FOUND'
    )
    expect(client.getPlaylist).not.toHaveBeenCalled()

    await expectAppError(
      prepare({ categoryId: category.id, playlistId: MISSING_ID }, client.client, clock),
      'NOT_FOUND'
    )
    expect(client.getPlaylist).not.toHaveBeenCalled()

    await expectAppError(
      prepareResync({ playlistId: MISSING_ID, categoryId: category.id }, client.client, clock),
      'NOT_FOUND'
    )
    await expectAppError(
      prepareResync({ playlistId: MISSING_ID, categoryId: MISSING_ID }, client.client, clock),
      'NOT_FOUND'
    )
    expect(client.getPlaylist).not.toHaveBeenCalled()
  })

  it('prevents concurrent confirmation of the same preview', async () => {
    const category = await createCategory('Concurrent Same Preview')
    const clock = makeClock()
    const preview = await prepare(
      {
        categoryId: category.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLConcurrentA'
      },
      createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }]).client,
      clock
    )
    const entry = preview.entries[0]
    const decisions = [create(entry.entryId, draft('Two Sum', TWO_SUM_URL))]

    const results = await Promise.allSettled([
      confirm(preview.previewId, decisions, clock),
      confirm(preview.previewId, decisions, clock)
    ])
    const fulfilled = results.filter((result) => result.status === 'fulfilled')
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    )
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(rejected[0].reason).toBeInstanceOf(AppError)
    expect((rejected[0].reason as AppError).code).toBe('CONFLICT')

    expect(await countRows('playlists')).toBe(1)
    expect(await countRows('problems')).toBe(1)
    expect(await countRows('category_problems')).toBe(1)
    expect(await countRows('problem_sources')).toBe(1)
  })

  it('handles concurrent imports of separate previews without duplicate records', async () => {
    const category = await createCategory('Concurrent Previews')
    const clock = makeClock()
    const playlistUrl = 'https://www.youtube.com/playlist?list=PLConcurrentB'
    const client = createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }]).client

    const previewA = await prepare({ categoryId: category.id, playlistUrl }, client, clock)
    const previewB = await prepare({ categoryId: category.id, playlistUrl }, client, clock)
    const decisionsA = [create(previewA.entries[0].entryId, draft('Two Sum', TWO_SUM_URL))]
    const decisionsB = [create(previewB.entries[0].entryId, draft('Two Sum', TWO_SUM_URL))]

    const results = await Promise.allSettled([
      confirm(previewA.previewId, decisionsA, clock),
      confirm(previewB.previewId, decisionsB, clock)
    ])
    const fulfilled = results.filter((result) => result.status === 'fulfilled')
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    )
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(rejected[0].reason).toBeInstanceOf(AppError)
    expect((rejected[0].reason as AppError).code).toBe('CONFLICT')

    expect(await countRows('playlists')).toBe(1)
    expect(await countRows('problems')).toBe(1)
    expect(await countRows('category_problems')).toBe(1)
    expect(await countRows('category_playlists')).toBe(1)
    expect(await countRows('problem_sources')).toBe(1)
  })

  it('Scenario G — resync adds new entries, keeps removed problems, preserves progress, and updates only the target category', async () => {
    const primary = await createCategory('Primary')
    const secondary = await createCategory('Secondary')
    const playlistUrl = 'https://www.youtube.com/playlist?list=PLResync123'
    const clock = makeClock()
    const initialVideos: FakeVideo[] = [
      { videoId: VID_TWO_SUM, description: desc('two-sum'), position: 0 },
      { videoId: VID_WORD_SEARCH, description: desc('word-search'), position: 1 }
    ]

    const initialPreview = await prepare(
      { categoryId: primary.id, playlistUrl },
      createClient(initialVideos).client,
      clock
    )
    const initialResult = await confirm(
      initialPreview.previewId,
      initialPreview.entries.map((entry, index) =>
        create(
          entry.entryId,
          draft(['Two Sum', 'Word Search'][index], [TWO_SUM_URL, WORD_SEARCH_URL][index])
        )
      ),
      clock
    )

    const secondaryPreview = await prepare(
      { categoryId: secondary.id, playlistUrl },
      createClient(initialVideos).client,
      clock
    )
    const secondaryResult = await confirm(
      secondaryPreview.previewId,
      secondaryPreview.entries.map((entry) => {
        const problem = entry.existingProblem
        if (!problem) throw new Error('Existing problem was not matched.')
        return use(entry.entryId, problem.id)
      }),
      clock
    )
    expect(secondaryResult).toMatchObject({
      createdProblems: 0,
      reusedProblems: 2,
      newCategoryAssociations: 2,
      newPlaylistCategoryAssociation: true
    })

    const problems = await listProblems()
    const twoSum = problems.find((problem) => problem.title === 'Two Sum')
    const wordSearch = problems.find((problem) => problem.title === 'Word Search')
    if (!twoSum || !wordSearch) throw new Error('Initial problems were not created.')
    const solvedTwoSum = await problemsService.setProblemSolved({ id: twoSum.id, isSolved: true })
    const solvedWordSearch = await problemsService.setProblemSolved({
      id: wordSearch.id,
      isSolved: true
    })

    clock.advanceDays(2)
    const resyncClient = createClient([
      { videoId: VID_WORD_SEARCH, description: desc('word-search'), position: 0 },
      { videoId: VID_N_QUEENS, description: desc('n-queens'), position: 1 }
    ]).client

    const resyncPreview = await prepareResync(
      { playlistId: initialResult.playlistId!, categoryId: primary.id },
      resyncClient,
      clock
    )
    expect(resyncPreview.mode).toBe('resync')
    expect(resyncPreview.savePlaylist).toBe(true)
    expect(resyncPreview.importProblems).toBe(false)
    expect(resyncPreview.categoryId).toBeNull()
    expect(resyncPreview.entries.map((entry) => entry.resolutionStatus)).toEqual([
      'unresolved',
      'unresolved'
    ])
    expect(resyncPreview.removedSources).toEqual([
      {
        videoId: VID_TWO_SUM,
        videoUrl: `https://www.youtube.com/watch?v=${VID_TWO_SUM}`,
        problemId: twoSum.id,
        problemTitle: 'Two Sum'
      }
    ])

    // Resync never creates problems or category links and needs no decisions.
    const resyncResult = await confirm(resyncPreview.previewId, [], clock)
    expect(resyncResult).toMatchObject({
      playlistId: initialResult.playlistId!,
      categoryId: null,
      savedPlaylist: true,
      savedPlaylistEntries: 2,
      selectedEntries: 0,
      skippedEntries: 2,
      createdProblems: 0,
      reusedProblems: 0,
      newCategoryAssociations: 0,
      newPlaylistCategoryAssociation: false,
      newTutorialAssociations: 0,
      refreshedTutorialAssociations: 1,
      removedTutorialAssociations: 1
    })

    expect(await countRows('playlists')).toBe(1)
    expect(await countRows('problems')).toBe(2)
    expect((await categoryProblemRows(primary.id)).map((row) => row.title)).toEqual([
      'Two Sum',
      'Word Search'
    ])
    // No problems are added to other categories by resync.
    expect((await categoryProblemRows(secondary.id)).map((row) => row.title)).toEqual([
      'Two Sum',
      'Word Search'
    ])

    const storedTwoSum = await problemsService.getProblem(twoSum.id)
    expect(storedTwoSum.isSolved).toBe(true)
    expect(storedTwoSum.solvedAt).toBe(solvedTwoSum.solvedAt)
    expect(storedTwoSum.categories.map((category) => category.id).sort()).toEqual(
      [primary.id, secondary.id].sort()
    )
    expect(storedTwoSum.sources).toEqual([])

    const storedWordSearch = await problemsService.getProblem(wordSearch.id)
    expect(storedWordSearch.isSolved).toBe(true)
    expect(storedWordSearch.solvedAt).toBe(solvedWordSearch.solvedAt)

    const sources = await playlistSourceRows(initialResult.playlistId!)
    expect(sources.map((row) => [row.youtube_video_id, row.title, row.position])).toEqual([
      [VID_WORD_SEARCH, 'Word Search', 0]
    ])
    expect(
      sources.every((row) => row.api_refreshed_at.toISOString() === clock.now().toISOString())
    ).toBe(true)

    const playlistRow = (
      await getPool().query<{ last_synced_at: Date; metadata_refreshed_at: Date }>(
        'SELECT last_synced_at, metadata_refreshed_at FROM playlists WHERE id = $1',
        [initialResult.playlistId!]
      )
    ).rows[0]
    expect(playlistRow.last_synced_at.toISOString()).toBe(clock.now().toISOString())
    expect(playlistRow.metadata_refreshed_at.toISOString()).toBe(clock.now().toISOString())
  })

  it('keeps an existing source during resync when a still-listed video becomes unavailable', async () => {
    const category = await createCategory('Unavailable Resync')
    const clock = makeClock()
    const playlistUrl = 'https://www.youtube.com/playlist?list=PLResyncUnavailable'
    const initialPreview = await prepare(
      { categoryId: category.id, playlistUrl },
      createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }]).client,
      clock
    )
    const initialResult = await confirm(
      initialPreview.previewId,
      [create(initialPreview.entries[0].entryId, draft('Two Sum', TWO_SUM_URL))],
      clock
    )
    const createdProblem = (await listProblems()).find(
      (problem) => problem.problemUrl === TWO_SUM_URL
    )
    if (!createdProblem) throw new Error('Problem was not created.')
    await problemsService.setProblemSolved({ id: createdProblem.id, isSolved: true })

    const unavailableClient = createClient([
      {
        videoId: VID_TWO_SUM,
        title: 'Private video',
        description: null,
        privacyStatus: 'private',
        position: 0
      }
    ]).client
    const preview = await prepareResync(
      { playlistId: initialResult.playlistId!, categoryId: category.id },
      unavailableClient,
      clock
    )
    expect(preview.entries[0]).toMatchObject({
      availability: 'unavailable',
      unavailableReason: 'private',
      resolutionStatus: 'unavailable',
      videoId: VID_TWO_SUM
    })
    expect(preview.removedSources).toEqual([])

    const result = await confirm(preview.previewId, [skip(preview.entries[0].entryId)], clock)
    expect(result).toMatchObject({
      selectedEntries: 0,
      skippedEntries: 1,
      createdProblems: 0,
      reusedProblems: 0,
      newTutorialAssociations: 0,
      removedTutorialAssociations: 0
    })
    expect(await playlistSourceRows(initialResult.playlistId!)).toHaveLength(1)
    const stored = await problemsService.getProblem(createdProblem.id)
    expect(stored.isSolved).toBe(true)
  })

  it('Scenario H — offline expiry cleanup removes API data but keeps user problems, progress, and manual sources', async () => {
    const base = new Date()
    const clock = makeClock(base)
    const category = await createCategory('Retention')
    const manual = await createProblem({
      title: 'Two Sum',
      platform: 'leetcode',
      problemUrl: TWO_SUM_URL,
      categoryIds: [category.id],
      tutorialUrl: 'https://www.youtube.com/watch?v=manual00001'
    })
    const solved = await problemsService.setProblemSolved({ id: manual.id, isSolved: true })
    const playlistUrl = 'https://www.youtube.com/playlist?list=PLRetention123'
    const preview = await prepare(
      { categoryId: category.id, playlistUrl },
      createClient([
        { videoId: VID_TWO_SUM, description: desc('two-sum'), title: 'YouTube Two Sum' }
      ]).client,
      clock
    )
    const result = await confirm(
      preview.previewId,
      [use(preview.entries[0].entryId, manual.id)],
      clock
    )
    expect(await countRows('problem_sources')).toBe(2)

    // No network client is passed: cleanup works offline with a controlled clock.
    const cleanup = await importsService.cleanupExpiredYouTubeData({
      now: new Date(base.getTime() + 31 * DAY_MS),
      db: getPool()
    })
    expect(cleanup).toEqual({ expiredPlaylistTitles: 1, removedPlaylistSources: 1 })

    const playlistRow = (
      await getPool().query<{
        youtube_title: string | null
        metadata_refreshed_at: Date | null
        last_synced_at: Date
      }>(
        'SELECT youtube_title, metadata_refreshed_at, last_synced_at FROM playlists WHERE id = $1',
        [result.playlistId!]
      )
    ).rows[0]
    expect(playlistRow.youtube_title).toBeNull()
    expect(playlistRow.metadata_refreshed_at).toBeNull()
    expect(playlistRow.last_synced_at.toISOString()).toBe(base.toISOString())

    expect(await countRows('playlists')).toBe(1)
    expect(await countRows('problems')).toBe(1)
    expect(await countRows('category_problems')).toBe(1)
    expect(await countRows('category_playlists')).toBe(1)
    expect(await countRows('problem_sources')).toBe(1)

    const stored = await problemsService.getProblem(manual.id)
    expect(stored.isSolved).toBe(true)
    expect(stored.solvedAt).toBe(solved.solvedAt)
    expect(stored.categories).toEqual([{ id: category.id, name: 'Retention' }])
    expect(stored.sources).toHaveLength(1)
    expect(stored.sources[0].playlistId!).toBeNull()

    const list = await playlistsService.listPlaylists()
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      id: result.playlistId!,
      title: null,
      metadataRefreshedAt: null,
      metadataExpiresAt: null,
      categoryIds: [category.id]
    })
    expect(list[0].lastSyncedAt).toBe(base.toISOString())
  })

  it('hides expired metadata and cleans it on playlist reads without touching problems', async () => {
    const clock = makeClock()
    const category = await createCategory('Read Expiry')
    const preview = await prepare(
      {
        categoryId: category.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLReadExpiry'
      },
      createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }]).client,
      clock
    )
    const result = await confirm(
      preview.previewId,
      [create(preview.entries[0].entryId, draft('Two Sum', TWO_SUM_URL))],
      clock
    )

    const pool = getPool()
    await pool.query("UPDATE playlists SET metadata_refreshed_at = now() - interval '31 days'")
    await pool.query(
      "UPDATE problem_sources SET api_refreshed_at = now() - interval '31 days' WHERE playlist_id = $1",
      [result.playlistId!]
    )

    const list = await playlistsService.listPlaylists()
    expect(list[0]).toMatchObject({
      id: result.playlistId!,
      title: null,
      metadataRefreshedAt: null,
      metadataExpiresAt: null
    })
    expect(await countRows('problem_sources')).toBe(0)
    expect(await countRows('problems')).toBe(1)
    expect(await countRows('category_problems')).toBe(1)
    expect(await countRows('category_playlists')).toBe(1)
  })

  it('refreshes metadata on confirmed resync and leaves it unchanged after a failed refresh or confirmation', async () => {
    const base = new Date()
    const clock = makeClock(base)
    const category = await createCategory('Refresh')
    const playlistUrl = 'https://www.youtube.com/playlist?list=PLRefresh123'
    const initialPreview = await prepare(
      { categoryId: category.id, playlistUrl },
      createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }]).client,
      clock
    )
    const initialResult = await confirm(
      initialPreview.previewId,
      [create(initialPreview.entries[0].entryId, draft('Two Sum', TWO_SUM_URL))],
      clock
    )
    const problem = (await listProblems()).find((item) => item.problemUrl === TWO_SUM_URL)
    if (!problem) throw new Error('Problem was not created.')

    const readPlaylist = async (): Promise<{
      youtube_title: string | null
      metadata_refreshed_at: Date | null
      last_synced_at: Date | null
    }> =>
      (
        await getPool().query<{
          youtube_title: string | null
          metadata_refreshed_at: Date | null
          last_synced_at: Date | null
        }>(
          'SELECT youtube_title, metadata_refreshed_at, last_synced_at FROM playlists WHERE id = $1',
          [initialResult.playlistId!]
        )
      ).rows[0]

    clock.set(new Date(base.getTime() + 2 * DAY_MS))
    await expectAppError(
      prepareResync(
        { playlistId: initialResult.playlistId!, categoryId: category.id },
        createFailingClient(),
        clock
      ),
      'YOUTUBE_NETWORK_ERROR'
    )
    let row = await readPlaylist()
    expect(row.youtube_title).toBe('DSA Playlist')
    expect(row.metadata_refreshed_at?.toISOString()).toBe(base.toISOString())
    expect(row.last_synced_at?.toISOString()).toBe(base.toISOString())
    let sources = await playlistSourceRows(initialResult.playlistId!)
    expect(sources[0].api_refreshed_at.toISOString()).toBe(base.toISOString())

    const refreshedAt = new Date(base.getTime() + 5 * DAY_MS)
    clock.set(refreshedAt)
    const refreshedClient = createClient(
      [{ videoId: VID_TWO_SUM, description: desc('two-sum'), title: 'Refreshed video' }],
      { title: 'Refreshed Title' }
    ).client
    const resyncPreview = await prepareResync(
      { playlistId: initialResult.playlistId!, categoryId: category.id },
      refreshedClient,
      clock
    )
    expect(resyncPreview.playlist.title).toBe('Refreshed Title')
    const resyncResult = await confirm(resyncPreview.previewId, [], clock)
    expect(resyncResult).toMatchObject({
      savedPlaylist: true,
      createdProblems: 0,
      reusedProblems: 0,
      newTutorialAssociations: 0,
      refreshedTutorialAssociations: 1,
      skippedEntries: 1
    })
    row = await readPlaylist()
    expect(row.youtube_title).toBe('Refreshed Title')
    expect(row.metadata_refreshed_at?.toISOString()).toBe(refreshedAt.toISOString())
    expect(row.last_synced_at?.toISOString()).toBe(refreshedAt.toISOString())
    sources = await playlistSourceRows(initialResult.playlistId!)
    expect(sources[0].api_refreshed_at.toISOString()).toBe(refreshedAt.toISOString())

    const list = await playlistsService.listPlaylists()
    expect(list[0]).toMatchObject({
      title: 'Refreshed Title',
      metadataRefreshedAt: refreshedAt.toISOString(),
      metadataExpiresAt: new Date(refreshedAt.getTime() + 30 * DAY_MS).toISOString()
    })

    // A failed confirmation rolls back the metadata refresh and sync timestamp.
    const failedPreview = await prepareResync(
      { playlistId: initialResult.playlistId!, categoryId: category.id },
      refreshedClient,
      clock
    )
    await expectAppError(
      confirm(failedPreview.previewId, [use(failedPreview.entries[0].entryId, MISSING_ID)], clock),
      'INVALID_INPUT'
    )
    row = await readPlaylist()
    expect(row.youtube_title).toBe('Refreshed Title')
    expect(row.metadata_refreshed_at?.toISOString()).toBe(refreshedAt.toISOString())
    expect(row.last_synced_at?.toISOString()).toBe(refreshedAt.toISOString())
  })

  it('deletes local YouTube data for one playlist without deleting problems, progress, or manual sources', async () => {
    const category = await createCategory('Delete Local')
    const clock = makeClock()
    const manual = await createProblem({
      title: 'Two Sum',
      platform: 'leetcode',
      problemUrl: TWO_SUM_URL,
      categoryIds: [category.id],
      tutorialUrl: 'https://www.youtube.com/watch?v=manual00001'
    })
    const solved = await problemsService.setProblemSolved({ id: manual.id, isSolved: true })
    const preview = await prepare(
      {
        categoryId: category.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLDeleteLocal'
      },
      createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }]).client,
      clock
    )
    const result = await confirm(
      preview.previewId,
      [use(preview.entries[0].entryId, manual.id)],
      clock
    )
    expect(await countRows('problem_sources')).toBe(2)

    const deleted = await playlistsService.deletePlaylistLocalData(result.playlistId!)
    expect(deleted).toEqual({ removedTutorialAssociations: 1 })
    expect(await countRows('playlists')).toBe(0)
    expect(await countRows('category_playlists')).toBe(0)
    expect(await countRows('problem_sources')).toBe(1)
    expect(await countRows('problems')).toBe(1)
    expect(await countRows('category_problems')).toBe(1)

    const stored = await problemsService.getProblem(manual.id)
    expect(stored.isSolved).toBe(true)
    expect(stored.solvedAt).toBe(solved.solvedAt)
    expect(stored.categories.map((item) => item.id)).toEqual([category.id])
    expect(stored.sources).toHaveLength(1)
    expect(stored.sources[0].playlistId!).toBeNull()
    await expectAppError(playlistsService.deletePlaylistLocalData(result.playlistId!), 'NOT_FOUND')
  })

  it('removes one category-playlist association without deleting the playlist, problems, or sources', async () => {
    const categoryA = await createCategory('Playlist Category A')
    const categoryB = await createCategory('Playlist Category B')
    const clock = makeClock()
    const playlistUrl = 'https://www.youtube.com/playlist?list=PLRemoveAssociation'

    const firstPreview = await prepare(
      { categoryId: categoryA.id, playlistUrl },
      createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }]).client,
      clock
    )
    const first = await confirm(
      firstPreview.previewId,
      [create(firstPreview.entries[0].entryId, draft('Two Sum', TWO_SUM_URL))],
      clock
    )
    const secondPreview = await prepare(
      { categoryId: categoryB.id, playlistUrl },
      createClient([{ videoId: VID_TWO_SUM, description: desc('two-sum') }]).client,
      clock
    )
    const problem = secondPreview.entries[0].existingProblem
    if (!problem) throw new Error('Existing problem was not matched.')
    await confirm(
      secondPreview.previewId,
      [use(secondPreview.entries[0].entryId, problem.id)],
      clock
    )

    const summary = await playlistsService.getPlaylist(first.playlistId!)
    expect(summary.categoryIds.sort()).toEqual([categoryA.id, categoryB.id].sort())
    expect(
      (await playlistsService.listCategoryPlaylists(categoryA.id)).map((item) => item.id)
    ).toEqual([first.playlistId!])
    expect(
      (await playlistsService.listCategoryPlaylists(categoryB.id)).map((item) => item.id)
    ).toEqual([first.playlistId!])

    await playlistsService.removePlaylistFromCategory(
      removePlaylistFromCategoryInputSchema.parse({
        playlistId: first.playlistId!,
        categoryId: categoryA.id
      })
    )

    expect(await countRows('playlists')).toBe(1)
    expect(await countRows('category_playlists')).toBe(1)
    expect(await countRows('category_problems')).toBe(2)
    expect(await countRows('problems')).toBe(1)
    expect(await countRows('problem_sources')).toBe(1)
    expect((await playlistsService.getPlaylist(first.playlistId!)).categoryIds).toEqual([
      categoryB.id
    ])
    expect((await listProblems({ categoryId: categoryA.id })).map((item) => item.id)).toEqual([
      problem.id
    ])

    await expectAppError(
      playlistsService.removePlaylistFromCategory({
        playlistId: first.playlistId!,
        categoryId: categoryA.id
      }),
      'NOT_FOUND'
    )
    await expectAppError(
      playlistsService.removePlaylistFromCategory({
        playlistId: MISSING_ID,
        categoryId: categoryB.id
      }),
      'NOT_FOUND'
    )
    await expectAppError(
      playlistsService.removePlaylistFromCategory({
        playlistId: first.playlistId!,
        categoryId: MISSING_ID
      }),
      'NOT_FOUND'
    )
    await expectAppError(playlistsService.getPlaylist(MISSING_ID), 'NOT_FOUND')
    await expectAppError(playlistsService.listCategoryPlaylists(MISSING_ID), 'NOT_FOUND')
  })

  it('flags shared references from distinct videos and groups them into one canonical problem on confirm', async () => {
    const category = await createCategory('Shared References')
    const clock = makeClock()
    const preview = await prepare(
      {
        categoryId: category.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLSharedRefs'
      },
      createClient([
        {
          videoId: VID_TWO_SUM,
          playlistItemId: 'shared-a',
          title: 'K-th Symbol in Grammar',
          description: desc('word-search'),
          position: 0
        },
        {
          videoId: VID_N_QUEENS,
          playlistItemId: 'shared-b',
          title: 'Word Search',
          description: desc('word-search'),
          position: 1
        },
        {
          videoId: VID_WORD_SEARCH,
          playlistItemId: 'shared-c',
          title: 'Unrelated lesson',
          description: 'No links here.',
          position: 2
        },
        {
          videoId: VID_TWO_SUM,
          playlistItemId: 'shared-d',
          title: 'Repeated occurrence',
          description: desc('word-search'),
          position: 3
        }
      ]).client,
      clock
    )

    const [first, second, third, fourth] = preview.entries
    expect(first.resolutionStatus).toBe('explicit_reference')
    expect(first.sharedReferences).toEqual([
      { canonicalUrl: WORD_SEARCH_URL, videoIds: [VID_TWO_SUM, VID_N_QUEENS] }
    ])
    expect(second.sharedReferences?.[0].videoIds).toEqual([VID_TWO_SUM, VID_N_QUEENS])
    expect(fourth.sharedReferences?.[0].videoIds).toEqual([VID_TWO_SUM, VID_N_QUEENS])
    expect(third.sharedReferences).toBeUndefined()
    expect(third.resolutionStatus).toBe('unresolved')

    const repeatedPreview = await prepare(
      {
        categoryId: category.id,
        playlistUrl: 'https://www.youtube.com/playlist?list=PLSharedSameVideo'
      },
      createClient([
        {
          videoId: VID_TWO_SUM,
          playlistItemId: 'repeat-a',
          description: desc('word-search'),
          position: 0
        },
        {
          videoId: VID_TWO_SUM,
          playlistItemId: 'repeat-b',
          description: desc('word-search'),
          position: 1
        }
      ]).client,
      clock
    )
    expect(repeatedPreview.entries.every((entry) => entry.sharedReferences === undefined)).toBe(
      true
    )

    // Two distinct videos may intentionally describe the same new problem.
    const result = await confirm(
      preview.previewId,
      [
        create(first.entryId, draft('Word Search', WORD_SEARCH_URL)),
        create(second.entryId, draft('Word Search', WORD_SEARCH_URL)),
        skip(third.entryId),
        create(fourth.entryId, draft('Word Search', WORD_SEARCH_URL))
      ],
      clock
    )
    expect(result).toMatchObject({
      selectedEntries: 3,
      createdProblems: 1,
      reusedProblems: 0,
      newCategoryAssociations: 1,
      newTutorialAssociations: 2,
      removedTutorialAssociations: 0,
      skippedEntries: 1
    })
    expect(await countRows('problems')).toBe(1)
    expect(await countRows('problem_sources')).toBe(2)
    const sources = await playlistSourceRows(result.playlistId!)
    expect(sources.map((row) => row.youtube_video_id)).toEqual([VID_TWO_SUM, VID_N_QUEENS])
    expect(new Set(sources.map((row) => row.problem_id)).size).toBe(1)
    expect(sources.map((row) => row.position)).toEqual([0, 1])
  })
})
