import { afterEach, describe, expect, it, vi } from 'vitest'
import { resetConfigCache } from '../src/main/config/env'
import { AppError } from '../src/main/errors'
import {
  fetchPlaylist,
  getYouTubeConfigurationStatus,
  parsePlaylistUrl,
  retrieveYouTubePlaylist
} from '../src/main/services/youtube/playlists'
import type {
  YouTubeClientLike,
  YouTubePlaylistItem,
  YouTubePlaylistItemPage,
  YouTubePlaylistMetadata,
  YouTubeVideoMetadata
} from '../src/main/services/youtube/client'
import type { ParsedYouTubePlaylistUrl } from '../src/shared/types/youtube'

const PARSED: ParsedYouTubePlaylistUrl = {
  playlistId: 'PLExample123',
  playlistUrl: 'https://www.youtube.com/playlist?list=PLExample123'
}
const NOW = (): Date => new Date('2026-12-29T10:00:00.000Z')
const SECRET_DESCRIPTION = 'SECRET_DESCRIPTION_TEXT'

function rawItem(
  overrides: Partial<YouTubePlaylistItem> & { playlistItemId: string }
): YouTubePlaylistItem {
  return {
    videoId: 'video000001',
    title: 'Video Title',
    description: null,
    position: 0,
    privacyStatus: 'public',
    ...overrides
  }
}

function videoMeta(
  overrides: Partial<YouTubeVideoMetadata> & { id: string }
): YouTubeVideoMetadata {
  return {
    title: `Title ${overrides.id}`,
    description: null,
    privacyStatus: 'public',
    uploadStatus: 'processed',
    ...overrides
  }
}

interface FakeConfig {
  playlist?: YouTubePlaylistMetadata
  pages?: YouTubePlaylistItemPage[]
  videos?: YouTubeVideoMetadata[]
  playlistError?: Error
  itemsError?: (pageToken: string | undefined) => Error | undefined
  videosError?: Error
}

function createFakeClient(config: FakeConfig): {
  client: YouTubeClientLike
  getPlaylist: ReturnType<typeof vi.fn>
  listPlaylistItems: ReturnType<typeof vi.fn>
  getVideos: ReturnType<typeof vi.fn>
} {
  const pages = config.pages ?? [{ items: [], nextPageToken: null }]
  let pageIndex = 0

  const getPlaylist = vi.fn(async (playlistId: string): Promise<YouTubePlaylistMetadata> => {
    if (config.playlistError) throw config.playlistError
    return (
      config.playlist ?? {
        id: playlistId,
        title: 'DSA Playlist',
        itemCount: pages.flatMap((page) => page.items).length
      }
    )
  })
  const listPlaylistItems = vi.fn(
    async (_playlistId: string, pageToken?: string): Promise<YouTubePlaylistItemPage> => {
      const error = config.itemsError?.(pageToken)
      if (error) throw error
      const page = pages[pageIndex] ?? { items: [], nextPageToken: null }
      pageIndex += 1
      return page
    }
  )
  const getVideos = vi.fn(async (videoIds: string[]): Promise<YouTubeVideoMetadata[]> => {
    if (config.videosError) throw config.videosError
    const wanted = new Set(videoIds)
    return (config.videos ?? []).filter((video) => wanted.has(video.id))
  })

  const client: YouTubeClientLike = { getPlaylist, listPlaylistItems, getVideos }
  return { client, getPlaylist, listPlaylistItems, getVideos }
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

describe('YouTube playlist retrieval service', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    resetConfigCache()
  })

  it('returns an empty result for an accessible empty playlist', async () => {
    const { client, getVideos } = createFakeClient({
      playlist: { id: 'PLExample123', title: 'Empty Playlist', itemCount: 0 },
      pages: [{ items: [], nextPageToken: null }]
    })

    const result = await retrieveYouTubePlaylist(PARSED, client, { now: NOW })
    expect(result).toEqual({
      playlistId: 'PLExample123',
      playlistUrl: 'https://www.youtube.com/playlist?list=PLExample123',
      title: 'Empty Playlist',
      reportedItemCount: 0,
      fetchedAt: '2026-12-29T10:00:00.000Z',
      isComplete: true,
      incompleteReason: null,
      items: []
    })
    expect(getVideos).not.toHaveBeenCalled()
  })

  it('retrieves a single page, extracts explicit links, and drops descriptions', async () => {
    const { client, listPlaylistItems, getVideos } = createFakeClient({
      playlist: { id: 'PLExample123', title: 'DSA', itemCount: 2 },
      pages: [
        {
          items: [
            rawItem({
              playlistItemId: 'item-1',
              videoId: 'abc12345678',
              title: 'Two Sum',
              description: `${SECRET_DESCRIPTION} https://leetcode.com/problems/two-sum/`,
              position: 0
            }),
            rawItem({
              playlistItemId: 'item-2',
              videoId: 'def12345678',
              title: 'Notes',
              description: 'No links here',
              position: 1
            })
          ],
          nextPageToken: null
        }
      ],
      videos: [
        videoMeta({
          id: 'abc12345678',
          title: 'Two Sum Explained',
          description: `${SECRET_DESCRIPTION}\nProblem link: https://leetcode.com/problems/two-sum/description/\nNotes: https://example.org/notes`
        }),
        videoMeta({ id: 'def12345678', title: 'Notes', description: 'Still no links' })
      ]
    })

    const result = await retrieveYouTubePlaylist(PARSED, client, { now: NOW })
    expect(listPlaylistItems).toHaveBeenCalledTimes(1)
    expect(listPlaylistItems).toHaveBeenCalledWith('PLExample123', undefined)
    expect(getVideos).toHaveBeenCalledWith(['abc12345678', 'def12345678'])
    expect(result.title).toBe('DSA')
    expect(result.reportedItemCount).toBe(2)
    expect(result.isComplete).toBe(true)
    expect(result.incompleteReason).toBeNull()

    expect(result.items).toHaveLength(2)
    expect(result.items[0]).toEqual({
      playlistItemId: 'item-1',
      videoId: 'abc12345678',
      videoUrl: 'https://www.youtube.com/watch?v=abc12345678',
      originalTitle: 'Two Sum Explained',
      position: 0,
      availability: 'available',
      unavailableReason: null,
      explicitProblemLinks: [
        {
          originalUrl: 'https://leetcode.com/problems/two-sum/description/',
          canonicalUrl: 'https://leetcode.com/problems/two-sum/',
          platform: 'leetcode'
        }
      ]
    })
    expect(result.items[1].explicitProblemLinks).toEqual([])
    expect(result.items[0]).not.toHaveProperty('description')
    expect(JSON.stringify(result)).not.toContain(SECRET_DESCRIPTION)
  })

  it('paginates through playlists with more than 50 entries in order', async () => {
    const allItems = Array.from({ length: 120 }, (_, index) =>
      rawItem({
        playlistItemId: `item-${index}`,
        videoId: `video${String(index).padStart(6, '0')}`,
        title: `Video ${index}`,
        position: index
      })
    )
    const pages: YouTubePlaylistItemPage[] = [
      { items: allItems.slice(0, 50), nextPageToken: 'page-2' },
      { items: allItems.slice(50, 100), nextPageToken: 'page-3' },
      { items: allItems.slice(100), nextPageToken: null }
    ]
    const videos = allItems.map((entry) =>
      videoMeta({ id: entry.videoId as string, title: entry.title as string })
    )
    const { client, listPlaylistItems, getVideos } = createFakeClient({
      playlist: { id: 'PLExample123', title: 'Big Playlist', itemCount: 120 },
      pages,
      videos
    })

    const result = await retrieveYouTubePlaylist(PARSED, client, { now: NOW })
    expect(result.items).toHaveLength(120)
    expect(result.items.map((entry) => entry.playlistItemId)).toEqual(
      allItems.map((entry) => entry.playlistItemId)
    )
    expect(result.items.map((entry) => entry.position)).toEqual(
      allItems.map((entry) => entry.position)
    )
    expect(listPlaylistItems).toHaveBeenCalledTimes(3)
    expect(listPlaylistItems.mock.calls.map((call) => call[1])).toEqual([
      undefined,
      'page-2',
      'page-3'
    ])
    expect(getVideos).toHaveBeenCalledTimes(1)
    expect(getVideos.mock.calls[0][0]).toHaveLength(120)
    expect(result.isComplete).toBe(true)
    expect(result.reportedItemCount).toBe(120)
  })

  it('preserves repeated video occurrences, deduplicates metadata lookups, and keeps positions', async () => {
    const description = 'Solve https://leetcode.com/problems/two-sum/'
    const { client, getVideos } = createFakeClient({
      playlist: { id: 'PLExample123', title: 'Repeats', itemCount: 3 },
      pages: [
        {
          items: [
            rawItem({ playlistItemId: 'item-a', videoId: 'repeat00001', position: 0 }),
            rawItem({ playlistItemId: 'item-b', videoId: 'other000001', position: 1 }),
            rawItem({ playlistItemId: 'item-c', videoId: 'repeat00001', position: 2 })
          ],
          nextPageToken: null
        }
      ],
      videos: [
        videoMeta({ id: 'repeat00001', title: 'Repeat Video', description }),
        videoMeta({ id: 'other000001', title: 'Other Video', description: null })
      ]
    })

    const result = await retrieveYouTubePlaylist(PARSED, client, { now: NOW })
    expect(result.items).toHaveLength(3)
    expect(result.items.map((entry) => entry.playlistItemId)).toEqual([
      'item-a',
      'item-b',
      'item-c'
    ])
    expect(result.items.map((entry) => entry.position)).toEqual([0, 1, 2])
    expect(result.items[0].videoId).toBe('repeat00001')
    expect(result.items[2].videoId).toBe('repeat00001')
    expect(result.items[0].videoUrl).toBe('https://www.youtube.com/watch?v=repeat00001')
    expect(result.items[0].explicitProblemLinks).toHaveLength(1)
    expect(result.items[2].explicitProblemLinks).toEqual(result.items[0].explicitProblemLinks)
    expect(getVideos).toHaveBeenCalledWith(['repeat00001', 'other000001'])
  })

  it('handles private, deleted, missing-metadata, and no-video entries', async () => {
    const { client } = createFakeClient({
      playlist: { id: 'PLExample123', title: 'Mixed', itemCount: 5 },
      pages: [
        {
          items: [
            rawItem({
              playlistItemId: 'private-item',
              videoId: 'priv0000001',
              title: 'Private video',
              position: 0,
              privacyStatus: 'private'
            }),
            rawItem({
              playlistItemId: 'deleted-item',
              videoId: 'del00000001',
              title: 'Deleted video',
              position: 1,
              privacyStatus: null
            }),
            rawItem({
              playlistItemId: 'missing-meta',
              videoId: 'miss0000001',
              title: 'Recovered Title',
              position: 2,
              privacyStatus: 'public'
            }),
            rawItem({
              playlistItemId: 'no-video',
              videoId: null,
              title: 'Ghost Entry',
              position: 3,
              privacyStatus: null
            }),
            rawItem({
              playlistItemId: 'ok-item',
              videoId: 'ok000000001',
              title: 'Playlist title',
              description: `${SECRET_DESCRIPTION} https://leetcode.com/problems/word-search/`,
              position: 4
            })
          ],
          nextPageToken: null
        }
      ],
      videos: [
        videoMeta({
          id: 'del00000001',
          title: 'Deleted video',
          privacyStatus: 'public',
          uploadStatus: 'deleted'
        }),
        videoMeta({
          id: 'ok000000001',
          title: 'Word Search Explained',
          description: `${SECRET_DESCRIPTION}\nhttps://leetcode.com/problems/word-search/`,
          privacyStatus: 'public',
          uploadStatus: 'processed'
        })
      ]
    })

    const result = await retrieveYouTubePlaylist(PARSED, client, { now: NOW })
    const [privateEntry, deletedEntry, missingMeta, noVideo, okEntry] = result.items

    expect(privateEntry).toMatchObject({
      playlistItemId: 'private-item',
      videoId: 'priv0000001',
      videoUrl: 'https://www.youtube.com/watch?v=priv0000001',
      originalTitle: null,
      position: 0,
      availability: 'unavailable',
      unavailableReason: 'private',
      explicitProblemLinks: []
    })
    expect(deletedEntry).toMatchObject({
      playlistItemId: 'deleted-item',
      videoId: 'del00000001',
      originalTitle: null,
      position: 1,
      availability: 'unavailable',
      unavailableReason: 'deleted',
      explicitProblemLinks: []
    })
    expect(missingMeta).toMatchObject({
      playlistItemId: 'missing-meta',
      videoId: 'miss0000001',
      originalTitle: 'Recovered Title',
      position: 2,
      availability: 'unknown',
      unavailableReason: 'metadata_unavailable',
      explicitProblemLinks: []
    })
    expect(noVideo).toMatchObject({
      playlistItemId: 'no-video',
      videoId: null,
      videoUrl: null,
      originalTitle: 'Ghost Entry',
      position: 3,
      availability: 'unavailable',
      unavailableReason: 'missing_video_id',
      explicitProblemLinks: []
    })
    expect(okEntry).toMatchObject({
      playlistItemId: 'ok-item',
      originalTitle: 'Word Search Explained',
      availability: 'available',
      unavailableReason: null
    })
    expect(okEntry.explicitProblemLinks).toHaveLength(1)
    expect(JSON.stringify(result)).not.toContain(SECRET_DESCRIPTION)
  })

  it('detects repeated pagination tokens instead of looping', async () => {
    const { client, listPlaylistItems } = createFakeClient({
      pages: [
        {
          items: [rawItem({ playlistItemId: 'item-1', videoId: 'video000001' })],
          nextPageToken: 'SAME_TOKEN'
        },
        {
          items: [rawItem({ playlistItemId: 'item-2', videoId: 'video000002' })],
          nextPageToken: 'SAME_TOKEN'
        }
      ]
    })

    const error = await expectAppError(
      retrieveYouTubePlaylist(PARSED, client, { now: NOW }),
      'YOUTUBE_API_ERROR'
    )
    expect(error.message).toMatch(/repeated page token/i)
    expect(listPlaylistItems).toHaveBeenCalledTimes(2)
  })

  it('reports results as incomplete when the page safety limit is reached', async () => {
    const { client, listPlaylistItems } = createFakeClient({
      pages: [
        {
          items: [rawItem({ playlistItemId: 'item-1', videoId: 'video000001' })],
          nextPageToken: 'page-2'
        },
        {
          items: [rawItem({ playlistItemId: 'item-2', videoId: 'video000002' })],
          nextPageToken: 'page-3'
        },
        {
          items: [rawItem({ playlistItemId: 'item-3', videoId: 'video000003' })],
          nextPageToken: null
        }
      ]
    })

    const result = await retrieveYouTubePlaylist(PARSED, client, { maxPages: 2, now: NOW })
    expect(result.isComplete).toBe(false)
    expect(result.incompleteReason).toBe('MAX_PAGES_REACHED')
    expect(result.items.map((entry) => entry.playlistItemId)).toEqual(['item-1', 'item-2'])
    expect(listPlaylistItems).toHaveBeenCalledTimes(2)
  })

  it('propagates failed requests during pagination and metadata lookup', async () => {
    const pageFailure = new AppError('YOUTUBE_NETWORK_ERROR', 'Could not connect to YouTube.')
    const { client: pageClient } = createFakeClient({
      pages: [
        {
          items: [rawItem({ playlistItemId: 'item-1', videoId: 'video000001' })],
          nextPageToken: 'page-2'
        }
      ],
      itemsError: (pageToken) => (pageToken === 'page-2' ? pageFailure : undefined)
    })
    const pageError = await expectAppError(
      retrieveYouTubePlaylist(PARSED, pageClient, { now: NOW }),
      'YOUTUBE_NETWORK_ERROR'
    )
    expect(pageError).toBe(pageFailure)

    const videoFailure = new AppError(
      'YOUTUBE_QUOTA_EXCEEDED',
      'The YouTube API quota is exhausted.'
    )
    const { client: videoClient } = createFakeClient({
      pages: [
        {
          items: [rawItem({ playlistItemId: 'item-1', videoId: 'video000001' })],
          nextPageToken: null
        }
      ],
      videosError: videoFailure
    })
    await expectAppError(
      retrieveYouTubePlaylist(PARSED, videoClient, { now: NOW }),
      'YOUTUBE_QUOTA_EXCEEDED'
    )

    const playlistFailure = new AppError(
      'YOUTUBE_PLAYLIST_UNAVAILABLE',
      'The playlist is not available.'
    )
    const { client: playlistClient, listPlaylistItems } = createFakeClient({
      playlistError: playlistFailure
    })
    await expectAppError(
      retrieveYouTubePlaylist(PARSED, playlistClient, { now: NOW }),
      'YOUTUBE_PLAYLIST_UNAVAILABLE'
    )
    expect(listPlaylistItems).not.toHaveBeenCalled()
  })

  it('parses playlist URLs and rejects invalid ones', () => {
    expect(parsePlaylistUrl(' https://youtu.be/example1234?list=PLExample123 ')).toEqual(PARSED)
    expect(() => parsePlaylistUrl('https://example.com/playlist?list=PLExample123')).toThrow(
      AppError
    )
  })

  it('reports configuration status without the key and fails cleanly when not configured', async () => {
    vi.stubEnv('YOUTUBE_API_KEY', '')
    resetConfigCache()
    const status = getYouTubeConfigurationStatus()
    expect(status).toEqual({ configured: false })
    expect(Object.keys(status)).toEqual(['configured'])
    const error = await expectAppError(
      fetchPlaylist('https://www.youtube.com/playlist?list=PLExample123'),
      'YOUTUBE_NOT_CONFIGURED'
    )
    expect(error.message).toMatch(/YOUTUBE_API_KEY/)

    vi.stubEnv('YOUTUBE_API_KEY', 'SECRET_LIVE_KEY_VALUE')
    resetConfigCache()
    const configured = getYouTubeConfigurationStatus()
    expect(configured).toEqual({ configured: true })
    expect(JSON.stringify(configured)).not.toContain('SECRET_LIVE_KEY_VALUE')
  })

  it('fetches through an injected client without needing an API key', async () => {
    vi.stubEnv('YOUTUBE_API_KEY', '')
    resetConfigCache()
    const { client } = createFakeClient({
      playlist: { id: 'PLExample123', title: 'Injected', itemCount: 1 },
      pages: [
        {
          items: [
            rawItem({
              playlistItemId: 'item-1',
              videoId: 'video000001',
              description: 'https://www.geeksforgeeks.org/problems/kadane/1'
            })
          ],
          nextPageToken: null
        }
      ],
      videos: [videoMeta({ id: 'video000001', title: 'Kadane' })]
    })

    const result = await fetchPlaylist('https://youtube.com/playlist?list=PLExample123', {
      client,
      now: NOW
    })
    expect(result.title).toBe('Injected')
    expect(result.playlistUrl).toBe('https://www.youtube.com/playlist?list=PLExample123')
    expect(result.items[0].explicitProblemLinks).toEqual([
      {
        originalUrl: 'https://www.geeksforgeeks.org/problems/kadane/1',
        canonicalUrl: 'https://www.geeksforgeeks.org/problems/kadane/',
        platform: 'geeksforgeeks'
      }
    ])
  })
})
