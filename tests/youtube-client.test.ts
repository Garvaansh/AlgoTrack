import { describe, expect, it, vi } from 'vitest'
import { AppError } from '../src/main/errors'
import {
  createYouTubeClient,
  type YouTubeClientOptions,
  type YouTubeFetch
} from '../src/main/services/youtube/client'

const API_KEY = 'TEST_SECRET_KEY_123'
const RAW_UPSTREAM = 'raw upstream detail do not leak'

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  })
}

function errorResponse(
  reason: string,
  status = 400,
  headers: Record<string, string> = {}
): Response {
  return jsonResponse(
    {
      error: {
        code: status,
        message: RAW_UPSTREAM,
        errors: [{ domain: 'youtube', reason, message: RAW_UPSTREAM }]
      }
    },
    status,
    headers
  )
}

function createTestClient(
  fetchImpl: YouTubeFetch,
  overrides: Partial<YouTubeClientOptions> = {}
): { client: ReturnType<typeof createYouTubeClient>; sleep: ReturnType<typeof vi.fn> } {
  const sleep = vi.fn(async () => {})
  const client = createYouTubeClient({
    apiKey: API_KEY,
    fetchImpl,
    sleep,
    retryBaseDelayMs: 10,
    maxRetryDelayMs: 5_000,
    ...overrides
  })
  return { client, sleep }
}

async function expectAppError(promise: Promise<unknown>, code: string): Promise<AppError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(AppError)
    const appError = error as AppError
    expect(appError.code).toBe(code)
    expect(appError.message).not.toContain(API_KEY)
    expect(appError.message).not.toContain('http')
    expect(appError.message).not.toContain(RAW_UPSTREAM)
    return appError
  }
  throw new Error(`Expected an AppError with code ${code}, but the call succeeded.`)
}

function requestUrl(fetchImpl: { mock: { calls: unknown[][] } }, index = 0): URL {
  return new URL(fetchImpl.mock.calls[index][0] as string)
}

describe('YouTube API client', () => {
  it('builds the playlists.list request with the API key and minimal fields', async () => {
    const fetchImpl = vi.fn<YouTubeFetch>(async () =>
      jsonResponse({
        items: [
          {
            id: 'PLExample123',
            snippet: { title: 'NeetCode 150' },
            contentDetails: { itemCount: 150 }
          }
        ]
      })
    )
    const { client } = createTestClient(fetchImpl)

    await expect(client.getPlaylist('PLExample123')).resolves.toEqual({
      id: 'PLExample123',
      title: 'NeetCode 150',
      itemCount: 150
    })

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const url = requestUrl(fetchImpl)
    expect(`${url.origin}${url.pathname}`).toBe('https://www.googleapis.com/youtube/v3/playlists')
    expect(url.searchParams.get('part')).toBe('snippet,contentDetails')
    expect(url.searchParams.get('id')).toBe('PLExample123')
    expect(url.searchParams.get('maxResults')).toBe('1')
    expect(url.searchParams.get('fields')).toBe(
      'items(id,snippet(title),contentDetails(itemCount))'
    )
    expect(url.searchParams.get('key')).toBe(API_KEY)
    const init = fetchImpl.mock.calls[0][1]
    expect(init?.method).toBe('GET')
    expect(init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('builds playlistItems.list requests with pagination and maps item fields', async () => {
    const fetchImpl = vi.fn<YouTubeFetch>(async () =>
      jsonResponse({
        nextPageToken: 'NEXT_TOKEN',
        items: [
          {
            id: 'item-1',
            snippet: {
              title: 'Two Sum',
              description: 'Problem: https://leetcode.com/problems/two-sum/',
              position: 0,
              resourceId: { videoId: 'abc12345678' }
            },
            contentDetails: { videoId: 'abc12345678' },
            status: { privacyStatus: 'public' }
          }
        ]
      })
    )
    const { client } = createTestClient(fetchImpl)

    const firstPage = await client.listPlaylistItems('PLExample123')
    expect(firstPage).toEqual({
      nextPageToken: 'NEXT_TOKEN',
      items: [
        {
          playlistItemId: 'item-1',
          videoId: 'abc12345678',
          title: 'Two Sum',
          description: 'Problem: https://leetcode.com/problems/two-sum/',
          position: 0,
          privacyStatus: 'public'
        }
      ]
    })

    const firstUrl = requestUrl(fetchImpl, 0)
    expect(`${firstUrl.origin}${firstUrl.pathname}`).toBe(
      'https://www.googleapis.com/youtube/v3/playlistItems'
    )
    expect(firstUrl.searchParams.get('part')).toBe('snippet,contentDetails,status')
    expect(firstUrl.searchParams.get('playlistId')).toBe('PLExample123')
    expect(firstUrl.searchParams.get('maxResults')).toBe('50')
    expect(firstUrl.searchParams.get('pageToken')).toBeNull()
    expect(firstUrl.searchParams.get('fields')).toContain('nextPageToken')

    await client.listPlaylistItems('PLExample123', 'NEXT_TOKEN')
    const secondUrl = requestUrl(fetchImpl, 1)
    expect(secondUrl.searchParams.get('pageToken')).toBe('NEXT_TOKEN')
  })

  it('treats a missing nextPageToken as the last page and a missing response body as invalid', async () => {
    const fetchImpl = vi.fn<YouTubeFetch>(async () => jsonResponse({ items: [] }))
    const { client } = createTestClient(fetchImpl)
    await expect(client.listPlaylistItems('PLExample123')).resolves.toEqual({
      nextPageToken: null,
      items: []
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    const notJson = vi.fn<YouTubeFetch>(async () => new Response('not-json', { status: 200 }))
    const { client: badClient } = createTestClient(notJson)
    const error = await expectAppError(badClient.getPlaylist('PLExample123'), 'YOUTUBE_API_ERROR')
    expect(error.message).toMatch(/invalid response/i)
    expect(notJson).toHaveBeenCalledTimes(1)
  })

  it('rejects malformed response structures', async () => {
    const fetchImpl = vi.fn<YouTubeFetch>(async () => jsonResponse({ unexpected: true }))
    const { client } = createTestClient(fetchImpl)
    const error = await expectAppError(client.getPlaylist('PLExample123'), 'YOUTUBE_API_ERROR')
    expect(error.message).toMatch(/invalid response/i)
  })

  it('maps an empty playlists.list result to playlist unavailable', async () => {
    const fetchImpl = vi.fn<YouTubeFetch>(async () => jsonResponse({ items: [] }))
    const { client } = createTestClient(fetchImpl)
    const error = await expectAppError(
      client.getPlaylist('PLExample123'),
      'YOUTUBE_PLAYLIST_UNAVAILABLE'
    )
    expect(error.message).toMatch(/private or deleted/i)
  })

  it('maps missing playlist and inaccessible playlist errors', async () => {
    const fetchImpl = vi.fn<YouTubeFetch>(async () => errorResponse('playlistNotFound', 404))
    const { client } = createTestClient(fetchImpl)
    const error = await expectAppError(
      client.getPlaylist('PLExample123'),
      'YOUTUBE_PLAYLIST_UNAVAILABLE'
    )
    expect(error.message).toMatch(/not available/i)
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    const forbidden = vi.fn<YouTubeFetch>(async () => errorResponse('forbidden', 403))
    const { client: forbiddenClient } = createTestClient(forbidden)
    await expectAppError(
      forbiddenClient.getPlaylist('PLExample123'),
      'YOUTUBE_PLAYLIST_UNAVAILABLE'
    )
  })

  it('maps invalid API keys and disabled API access without leaking credentials', async () => {
    const invalidKey = vi.fn<YouTubeFetch>(async () => errorResponse('keyInvalid', 400))
    const { client } = createTestClient(invalidKey)
    const keyError = await expectAppError(client.getPlaylist('PLExample123'), 'YOUTUBE_API_ERROR')
    expect(keyError.message).toMatch(/API key is not valid/i)
    expect(invalidKey).toHaveBeenCalledTimes(1)

    const disabled = vi.fn<YouTubeFetch>(async () => errorResponse('accessNotConfigured', 403))
    const { client: disabledClient } = createTestClient(disabled)
    const disabledError = await expectAppError(
      disabledClient.getPlaylist('PLExample123'),
      'YOUTUBE_API_ERROR'
    )
    expect(disabledError.message).toMatch(/not enabled/i)
    expect(disabled).toHaveBeenCalledTimes(1)
  })

  it('maps quota exhaustion without retrying', async () => {
    const fetchImpl = vi.fn<YouTubeFetch>(async () => errorResponse('quotaExceeded', 403))
    const { client, sleep } = createTestClient(fetchImpl)
    const error = await expectAppError(client.getPlaylist('PLExample123'), 'YOUTUBE_QUOTA_EXCEEDED')
    expect(error.message).toMatch(/quota/i)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('retries rate limiting with bounded backoff and respects Retry-After', async () => {
    const retryOnce = vi
      .fn<YouTubeFetch>()
      .mockResolvedValueOnce(errorResponse('rateLimitExceeded', 429, { 'retry-after': '1' }))
      .mockResolvedValueOnce(jsonResponse({ items: [{ id: 'PLExample123' }] }))
    const { client, sleep } = createTestClient(retryOnce)
    await expect(client.getPlaylist('PLExample123')).resolves.toMatchObject({
      id: 'PLExample123'
    })
    expect(retryOnce).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledWith(1000)

    const alwaysLimited = vi.fn<YouTubeFetch>(async () => errorResponse('rateLimitExceeded', 429))
    const { client: limitedClient } = createTestClient(alwaysLimited)
    const error = await expectAppError(
      limitedClient.getPlaylist('PLExample123'),
      'YOUTUBE_API_ERROR'
    )
    expect(error.message).toMatch(/rate limiting/i)
    expect(alwaysLimited).toHaveBeenCalledTimes(2)
  })

  it('does not retry when Retry-After exceeds the retry delay cap', async () => {
    const fetchImpl = vi.fn<YouTubeFetch>(async () =>
      errorResponse('rateLimitExceeded', 429, { 'retry-after': '120' })
    )
    const { client, sleep } = createTestClient(fetchImpl)
    await expectAppError(client.getPlaylist('PLExample123'), 'YOUTUBE_API_ERROR')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('retries transient server errors and bounds retries for persistent failures', async () => {
    const flaky = vi
      .fn<YouTubeFetch>()
      .mockResolvedValueOnce(errorResponse('backendError', 503))
      .mockResolvedValueOnce(jsonResponse({ items: [{ id: 'PLExample123' }] }))
    const { client } = createTestClient(flaky)
    await expect(client.getPlaylist('PLExample123')).resolves.toMatchObject({
      id: 'PLExample123'
    })
    expect(flaky).toHaveBeenCalledTimes(2)

    const down = vi.fn<YouTubeFetch>(async () => errorResponse('backendError', 500))
    const { client: downClient } = createTestClient(down)
    const error = await expectAppError(downClient.getPlaylist('PLExample123'), 'YOUTUBE_API_ERROR')
    expect(error.message).toMatch(/temporarily unavailable/i)
    expect(down).toHaveBeenCalledTimes(2)
  })

  it('maps network failures and timeouts without exposing the request URL', async () => {
    const offline = vi.fn<YouTubeFetch>(async () => {
      throw new TypeError(
        `fetch failed for https://www.googleapis.com/youtube/v3/playlists?key=${API_KEY}`
      )
    })
    const { client } = createTestClient(offline)
    const networkError = await expectAppError(
      client.getPlaylist('PLExample123'),
      'YOUTUBE_NETWORK_ERROR'
    )
    expect(networkError.message).toMatch(/Could not connect to YouTube/i)
    expect(offline).toHaveBeenCalledTimes(2)

    const hanging = vi.fn<YouTubeFetch>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        })
    )
    const { client: timeoutClient } = createTestClient(hanging, { timeoutMs: 5 })
    const timeoutError = await expectAppError(
      timeoutClient.getPlaylist('PLExample123'),
      'YOUTUBE_NETWORK_ERROR'
    )
    expect(timeoutError.message).toMatch(/timed out/i)
    expect(hanging).toHaveBeenCalledTimes(2)
  })

  it('requests video metadata in batches of at most 50 unique IDs', async () => {
    const ids = Array.from({ length: 120 }, (_, index) => `video${String(index).padStart(6, '0')}`)
    const requestedIds = [...ids, 'video000000', 'video000001']
    const fetchImpl = vi.fn<YouTubeFetch>(async (url) => {
      const parsed = new URL(url)
      const chunk = (parsed.searchParams.get('id') ?? '').split(',')
      return jsonResponse({
        items: chunk.map((id) => ({
          id,
          snippet: { title: `Title ${id}`, description: 'Description' },
          status: { privacyStatus: 'public', uploadStatus: 'processed' }
        }))
      })
    })
    const { client } = createTestClient(fetchImpl)

    const videos = await client.getVideos(requestedIds)
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(videos).toHaveLength(120)
    expect(new Set(videos.map((video) => video.id)).size).toBe(120)
    expect(videos[0]).toEqual({
      id: 'video000000',
      title: 'Title video000000',
      description: 'Description',
      privacyStatus: 'public',
      uploadStatus: 'processed'
    })

    const chunkSizes = fetchImpl.mock.calls.map(
      ([url]) => (new URL(url).searchParams.get('id') ?? '').split(',').length
    )
    expect(chunkSizes).toEqual([50, 50, 20])
    for (const [url, init] of fetchImpl.mock.calls) {
      const parsed = new URL(url)
      expect(`${parsed.origin}${parsed.pathname}`).toBe(
        'https://www.googleapis.com/youtube/v3/videos'
      )
      expect(parsed.searchParams.get('part')).toBe('snippet,status')
      expect(parsed.searchParams.get('fields')).toBe(
        'items(id,snippet(title,description),status(privacyStatus,uploadStatus))'
      )
      expect(parsed.searchParams.get('key')).toBe(API_KEY)
      expect(init?.method).toBe('GET')
    }

    const empty = vi.fn<YouTubeFetch>(async () => jsonResponse({ items: [] }))
    const { client: emptyClient } = createTestClient(empty)
    await expect(emptyClient.getVideos([])).resolves.toEqual([])
    expect(empty).not.toHaveBeenCalled()
  })
})
