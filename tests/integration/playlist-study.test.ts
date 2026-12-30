import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { getPool } from '../../src/main/db/connection'
import * as categoriesRepo from '../../src/main/repositories/categories'
import * as importsService from '../../src/main/services/imports'
import * as playlistsService from '../../src/main/services/playlists'
import * as problemsService from '../../src/main/services/problems'
import * as preferencesService from '../../src/main/services/preferences'
import { cleanupExpiredYouTubeData } from '../../src/main/services/imports/retention'
import { createCategoryInputSchema } from '../../src/shared/schemas/category'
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
const PLAYLIST_URL = 'https://www.youtube.com/playlist?list=PLStudy123'
const TWO_SUM_URL = 'https://leetcode.com/problems/two-sum/'
const WORD_SEARCH_URL = 'https://leetcode.com/problems/word-search/'

interface FakeVideo {
  videoId: string
  title?: string | null
  description?: string | null
  position?: number
}

function createClient(videos: FakeVideo[]): YouTubeClientLike {
  const rawItems: YouTubePlaylistItem[] = videos.map((video, index) => ({
    playlistItemId: `item-${index + 1}`,
    videoId: video.videoId,
    title: video.title === undefined ? `Video ${video.videoId}` : video.title,
    description: video.description ?? null,
    position: video.position ?? index,
    privacyStatus: 'public'
  }))
  const metadata = new Map<string, YouTubeVideoMetadata>()
  for (const video of videos) {
    metadata.set(video.videoId, {
      id: video.videoId,
      title: video.title === undefined ? `Video ${video.videoId}` : video.title,
      description: video.description ?? null,
      privacyStatus: 'public',
      uploadStatus: 'processed'
    })
  }
  return {
    getPlaylist: async (playlistId: string): Promise<YouTubePlaylistMetadata> => ({
      id: playlistId,
      title: 'Study Playlist',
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

const desc = (...slugs: string[]): string =>
  slugs.map((slug) => `https://leetcode.com/problems/${slug}/`).join('\n')

async function prepare(
  categoryId: string,
  client: YouTubeClientLike,
  now: () => Date
): Promise<ImportPreview> {
  return importsService.prepareImport(
    prepareImportInputSchema.parse({ categoryId, playlistUrl: PLAYLIST_URL }),
    { client, now }
  )
}

async function confirm(
  previewId: string,
  decisions: Array<Record<string, unknown>>,
  now: () => Date
): Promise<ImportResult> {
  return importsService.confirmImport(confirmImportInputSchema.parse({ previewId, decisions }), {
    now
  })
}

const create = (entryId: string, title: string, problemUrl: string): Record<string, unknown> => ({
  entryId,
  action: 'create_problem',
  problem: { title, platform: 'leetcode', problemUrl }
})
const skip = (entryId: string): Record<string, unknown> => ({ entryId, action: 'skip' })

describe.skipIf(!testDbEnabled)('playlist study tracking integration', () => {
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

  it('stores complete membership and keeps watched and solved states independent', async () => {
    const category = await categoriesRepo.createCategory(
      createCategoryInputSchema.parse({ name: 'Track' })
    )
    const clock = clockAt()
    const client = createClient([
      { videoId: 'vid00000001', title: 'Two Sum lesson', description: desc('two-sum') },
      { videoId: 'vid00000002', title: 'Concept lecture', description: 'No problem links' },
      { videoId: 'vid00000003', title: 'Word Search lesson', description: desc('word-search') },
      { videoId: 'vid00000001', title: 'Two Sum repeated', description: desc('two-sum') }
    ])
    const preview = await prepare(category.id, client, clock.now)
    const [first, lecture, second, repeated] = preview.entries
    const result = await confirm(
      preview.previewId,
      [
        create(first.entryId, 'Two Sum', TWO_SUM_URL),
        skip(lecture.entryId),
        create(second.entryId, 'Word Search', WORD_SEARCH_URL),
        skip(repeated.entryId)
      ],
      clock.now
    )
    expect(result).toMatchObject({ selectedEntries: 2, skippedEntries: 2 })

    const detail = await playlistsService.getPlaylistDetail(result.playlistId!)
    expect(detail.hasEntries).toBe(true)
    expect(detail.entries.map((entry) => [entry.position, entry.videoId])).toEqual([
      [0, 'vid00000001'],
      [1, 'vid00000002'],
      [2, 'vid00000003'],
      [3, 'vid00000001']
    ])
    expect(detail.entries[1]).toMatchObject({
      problemId: null,
      problemTitle: null,
      isSolved: null
    })
    expect(detail.playlist.study).toMatchObject({
      entryCount: 4,
      watchedCount: 0,
      problemCount: 2,
      solvedCount: 0
    })

    const lectureWatched = await playlistsService.setPlaylistEntryWatched({
      entryId: detail.entries[1].id,
      watched: true
    })
    expect(lectureWatched.isWatched).toBe(true)

    const twoSumEntry = detail.entries[0]
    await playlistsService.setPlaylistEntryWatched({ entryId: twoSumEntry.id, watched: true })
    const afterWatch = await playlistsService.getPlaylistDetail(result.playlistId!)
    expect(afterWatch.entries[0].isWatched).toBe(true)
    expect(afterWatch.entries[0].isSolved).toBe(false)
    expect(afterWatch.entries[1].isWatched).toBe(true)

    // Solving the canonical problem updates every entry for that problem but never watched state.
    await problemsService.setProblemSolved({ id: twoSumEntry.problemId as string, isSolved: true })
    const afterSolve = await playlistsService.getPlaylistDetail(result.playlistId!)
    expect(afterSolve.entries[0]).toMatchObject({ isWatched: true, isSolved: true })
    expect(afterSolve.entries[1]).toMatchObject({ isWatched: true, isSolved: null })
    expect(afterSolve.playlist.study).toMatchObject({
      entryCount: 4,
      watchedCount: 2,
      problemCount: 2,
      solvedCount: 1
    })

    // Unmarking watched does not change solved state.
    await playlistsService.setPlaylistEntryWatched({ entryId: twoSumEntry.id, watched: false })
    const afterUnwatch = await playlistsService.getPlaylistDetail(result.playlistId!)
    expect(afterUnwatch.entries[0]).toMatchObject({ isWatched: false, isSolved: true })
    // Marking another problem solved does not mark its video watched.
    const wordEntry = afterUnwatch.entries[2]
    await problemsService.setProblemSolved({ id: wordEntry.problemId as string, isSolved: true })
    const finalDetail = await playlistsService.getPlaylistDetail(result.playlistId!)
    expect(finalDetail.entries[2]).toMatchObject({ isWatched: false, isSolved: true })
  })

  it('resync preserves watched state, updates order, adds new videos, and hides removed ones', async () => {
    const category = await categoriesRepo.createCategory(
      createCategoryInputSchema.parse({ name: 'Resync' })
    )
    const clock = clockAt()
    const firstClient = createClient([
      { videoId: 'vid00000001', title: 'Lesson One', description: desc('two-sum') },
      { videoId: 'vid00000002', title: 'Lesson Two', description: desc('word-search') },
      { videoId: 'vid00000003', title: 'Concept', description: 'Theory' }
    ])
    const preview = await prepare(category.id, firstClient, clock.now)
    const result = await confirm(
      preview.previewId,
      [
        create(preview.entries[0].entryId, 'Two Sum', TWO_SUM_URL),
        create(preview.entries[1].entryId, 'Word Search', WORD_SEARCH_URL),
        skip(preview.entries[2].entryId)
      ],
      clock.now
    )
    const before = await playlistsService.getPlaylistDetail(result.playlistId!)
    const watchedEntry = before.entries.find((entry) => entry.videoId === 'vid00000002')
    await playlistsService.setPlaylistEntryWatched({
      entryId: watchedEntry!.id,
      watched: true
    })

    clock.advanceDays(1)
    const resyncClient = createClient([
      { videoId: 'vid00000002', title: 'Lesson Two refreshed', description: desc('word-search') },
      { videoId: 'vid00000004', title: 'New lesson', description: desc('n-queens') }
    ])
    const resyncPreview = await importsService.preparePlaylistResync(
      prepareResyncInputSchema.parse({ playlistId: result.playlistId! }),
      { client: resyncClient, now: clock.now }
    )
    expect(resyncPreview.importProblems).toBe(false)
    expect(resyncPreview.entries.map((entry) => entry.resolutionStatus)).toEqual([
      'unresolved',
      'unresolved'
    ])
    await confirm(resyncPreview.previewId, [], clock.now)

    const after = await playlistsService.getPlaylistDetail(result.playlistId!)
    expect(after.entries.map((entry) => [entry.position, entry.videoId, entry.isWatched])).toEqual([
      [0, 'vid00000002', true],
      [1, 'vid00000004', false]
    ])
    expect(after.entries[0].title).toBe('Lesson Two refreshed')
    // Existing problem links stay; resync never creates new problems or links.
    expect(after.playlist.study).toMatchObject({ entryCount: 2, watchedCount: 1, problemCount: 1 })

    // Removed entries are kept as history, not shown as current members.
    const removedRows = await getPool().query<{
      youtube_video_id: string | null
      removed_at: Date | null
      is_watched: boolean
    }>(
      `SELECT youtube_video_id, removed_at, is_watched FROM playlist_entries
       WHERE playlist_id = $1 AND removed_at IS NOT NULL`,
      [result.playlistId!]
    )
    expect(removedRows.rows).toHaveLength(2)
    expect(removedRows.rows.every((row) => row.youtube_video_id === null)).toBe(true)
  })

  it('retention clears expired API fields but keeps local progress, and resync does not transfer it by position', async () => {
    const category = await categoriesRepo.createCategory(
      createCategoryInputSchema.parse({ name: 'Retention' })
    )
    const clock = clockAt()
    const videos = [
      { videoId: 'vid00000001', title: 'Lesson One', description: desc('two-sum') },
      { videoId: 'vid00000002', title: 'Lesson Two', description: desc('word-search') }
    ]
    const preview = await prepare(category.id, createClient(videos), clock.now)
    const result = await confirm(
      preview.previewId,
      [
        create(preview.entries[0].entryId, 'Two Sum', TWO_SUM_URL),
        create(preview.entries[1].entryId, 'Word Search', WORD_SEARCH_URL)
      ],
      clock.now
    )
    const detail = await playlistsService.getPlaylistDetail(result.playlistId!)
    await playlistsService.setPlaylistEntryWatched({ entryId: detail.entries[1].id, watched: true })

    clock.advanceDays(31)
    await cleanupExpiredYouTubeData({ now: clock.now() })

    const expired = await playlistsService.getPlaylistDetail(result.playlistId!)
    expect(expired.entries).toHaveLength(2)
    for (const entry of expired.entries) {
      expect(entry.videoId).toBeNull()
      expect(entry.videoUrl).toBeNull()
      expect(entry.title).toBeNull()
      expect(entry.detailsAvailable).toBe(false)
      expect(entry.problemId).not.toBeNull()
    }
    expect(expired.entries[1].isWatched).toBe(true)

    clock.advanceDays(1)
    const resyncPreview = await importsService.preparePlaylistResync(
      prepareResyncInputSchema.parse({ playlistId: result.playlistId! }),
      { client: createClient(videos), now: clock.now }
    )
    await confirm(resyncPreview.previewId, [], clock.now)
    const recovered = await playlistsService.getPlaylistDetail(result.playlistId!)
    // Expired rows have no valid video id, so their watched state stays on the
    // historical rows and is not applied to any video by position.
    expect(recovered.entries.map((entry) => [entry.videoId, entry.isWatched])).toEqual([
      ['vid00000001', false],
      ['vid00000002', false]
    ])
    const history = await getPool().query<{ is_watched: boolean; removed_at: Date | null }>(
      `SELECT is_watched, removed_at FROM playlist_entries
       WHERE playlist_id = $1 AND removed_at IS NOT NULL`,
      [result.playlistId!]
    )
    expect(history.rows).toHaveLength(2)
    expect(history.rows.filter((row) => row.is_watched)).toHaveLength(1)
  })

  it('never transfers watched state to another video when expired metadata is resynced in a new order', async () => {
    const category = await categoriesRepo.createCategory(
      createCategoryInputSchema.parse({ name: 'Reorder Retention' })
    )
    const clock = clockAt()
    const initialVideos = [
      { videoId: 'vid00000001', title: 'Lesson One', description: desc('two-sum') },
      { videoId: 'vid00000002', title: 'Lesson Two', description: desc('word-search') }
    ]
    const preview = await prepare(category.id, createClient(initialVideos), clock.now)
    const result = await confirm(
      preview.previewId,
      [
        create(preview.entries[0].entryId, 'Two Sum', TWO_SUM_URL),
        create(preview.entries[1].entryId, 'Word Search', WORD_SEARCH_URL)
      ],
      clock.now
    )
    const detail = await playlistsService.getPlaylistDetail(result.playlistId!)
    await playlistsService.setPlaylistEntryWatched({ entryId: detail.entries[1].id, watched: true })

    clock.advanceDays(31)
    await cleanupExpiredYouTubeData({ now: clock.now() })
    // Refresh with a different order and an added video.
    const resyncPreview = await importsService.preparePlaylistResync(
      prepareResyncInputSchema.parse({ playlistId: result.playlistId! }),
      {
        client: createClient([
          { videoId: 'vid00000003', title: 'New Lesson', description: 'Theory' },
          { videoId: 'vid00000002', title: 'Lesson Two', description: desc('word-search') },
          { videoId: 'vid00000001', title: 'Lesson One', description: desc('two-sum') }
        ]),
        now: clock.now
      }
    )
    await confirm(resyncPreview.previewId, [], clock.now)
    const after = await playlistsService.getPlaylistDetail(result.playlistId!)
    expect(after.entries.map((entry) => [entry.position, entry.videoId, entry.isWatched])).toEqual([
      [0, 'vid00000003', false],
      [1, 'vid00000002', false],
      [2, 'vid00000001', false]
    ])
    expect(after.entries.every((entry) => entry.problemId === null)).toBe(true)
  })

  it('keeps previously saved playlists without stored membership clearly marked', async () => {
    const playlist = await getPool().query<{ id: string }>(
      `INSERT INTO playlists (youtube_playlist_id, playlist_url, youtube_title, metadata_refreshed_at)
       VALUES ('PLlegacy', 'https://www.youtube.com/playlist?list=PLlegacy', 'Legacy', now())
       RETURNING id`
    )
    const detail = await playlistsService.getPlaylistDetail(playlist.rows[0].id)
    expect(detail.hasEntries).toBe(false)
    expect(detail.entries).toEqual([])
    expect(detail.playlist.study).toEqual({
      entryCount: 0,
      watchedCount: 0,
      problemCount: 0,
      solvedCount: 0
    })
  })

  it('prefers a unique strong title candidate among several description links', async () => {
    const category = await categoriesRepo.createCategory(
      createCategoryInputSchema.parse({ name: 'Rank' })
    )
    const clock = clockAt()
    const preview = await prepare(
      category.id,
      createClient([
        {
          videoId: 'vid00000009',
          title:
            'Letter Combinations of a Phone Number | INTUITIVE | Backtracking Template | Leetcode-17',
          description: desc(
            'binary-watch',
            'combination-sum',
            'combination-sum-ii',
            'letter-combinations-of-a-phone-number'
          )
        }
      ]),
      clock.now
    )
    const entry = preview.entries[0]
    expect(entry.explicitProblemLinks).toHaveLength(4)
    expect(entry.resolutionStatus).toBe('explicit_reference')
    expect(entry.recommendedLink?.canonicalUrl).toBe(
      'https://leetcode.com/problems/letter-combinations-of-a-phone-number/'
    )
  })

  it('persists the embedded playback preference and defaults to enabled', async () => {
    expect(await preferencesService.getPreferences()).toEqual({ embeddedPlayback: true })
    expect(await preferencesService.setEmbeddedPlayback(false)).toEqual({ embeddedPlayback: false })
    expect(await preferencesService.getPreferences()).toEqual({ embeddedPlayback: false })
    await preferencesService.setEmbeddedPlayback(true)
    expect(await preferencesService.getPreferences()).toEqual({ embeddedPlayback: true })
    const row = await getPool().query<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = 'preferences.embedded_playback'"
    )
    expect(row.rows[0]?.value).toBe('true')
  })
})
