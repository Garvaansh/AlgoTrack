import { z } from 'zod'
import { AppError } from '../../errors'

export const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3'
export const MAX_VIDEO_IDS_PER_REQUEST = 50

const DEFAULT_TIMEOUT_MS = 10_000
const DEFAULT_MAX_RETRIES = 1
const DEFAULT_RETRY_BASE_DELAY_MS = 500
const DEFAULT_MAX_RETRY_DELAY_MS = 5_000

export interface YouTubePlaylistMetadata {
  id: string
  title: string | null
  itemCount: number | null
}

export interface YouTubePlaylistItem {
  playlistItemId: string
  videoId: string | null
  title: string | null
  description: string | null
  position: number | null
  privacyStatus: string | null
}

export interface YouTubePlaylistItemPage {
  items: YouTubePlaylistItem[]
  nextPageToken: string | null
}

export interface YouTubeVideoMetadata {
  id: string
  title: string | null
  description: string | null
  privacyStatus: string | null
  uploadStatus: string | null
}

export interface YouTubeClientLike {
  getPlaylist(playlistId: string): Promise<YouTubePlaylistMetadata>
  listPlaylistItems(playlistId: string, pageToken?: string): Promise<YouTubePlaylistItemPage>
  getVideos(videoIds: string[]): Promise<YouTubeVideoMetadata[]>
}

export type YouTubeFetch = (
  url: string,
  init: { method: 'GET'; signal: AbortSignal }
) => Promise<Response>

export interface YouTubeClientOptions {
  apiKey: string
  fetchImpl?: YouTubeFetch
  timeoutMs?: number
  maxRetries?: number
  retryBaseDelayMs?: number
  maxRetryDelayMs?: number
  sleep?: (ms: number) => Promise<void>
  now?: () => number
}

type RequestContext = 'general' | 'playlist'

class RetryableRequestError extends Error {
  constructor(
    public readonly appError: AppError,
    public readonly retryAfterMs: number | null
  ) {
    super(appError.message)
    this.name = 'RetryableRequestError'
  }
}

const nullableString = z.string().nullable().optional()

const playlistsResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      snippet: z.object({ title: nullableString }).nullable().optional(),
      contentDetails: z
        .object({ itemCount: z.number().int().nonnegative().nullable().optional() })
        .nullable()
        .optional()
    })
  )
})

const playlistItemsResponseSchema = z.object({
  nextPageToken: nullableString,
  items: z.array(
    z.object({
      id: z.string(),
      snippet: z
        .object({
          title: nullableString,
          description: nullableString,
          position: z.number().int().nullable().optional(),
          resourceId: z.object({ videoId: nullableString }).nullable().optional()
        })
        .nullable()
        .optional(),
      contentDetails: z.object({ videoId: nullableString }).nullable().optional(),
      status: z.object({ privacyStatus: nullableString }).nullable().optional()
    })
  )
})

const videosResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      snippet: z
        .object({ title: nullableString, description: nullableString })
        .nullable()
        .optional(),
      status: z
        .object({ privacyStatus: nullableString, uploadStatus: nullableString })
        .nullable()
        .optional()
    })
  )
})

function trimToNull(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function playlistUnavailable(): AppError {
  return new AppError(
    'YOUTUBE_PLAYLIST_UNAVAILABLE',
    'The playlist is not available. It may be private or deleted.'
  )
}

function extractErrorReasons(body: unknown): string[] {
  const error = (body as { error?: unknown } | null)?.error
  if (!error || typeof error !== 'object') return []
  const record = error as { errors?: unknown; status?: unknown }
  const reasons: string[] = []
  if (Array.isArray(record.errors)) {
    for (const entry of record.errors) {
      const reason = (entry as { reason?: unknown } | null)?.reason
      if (typeof reason === 'string') reasons.push(reason)
    }
  }
  if (typeof record.status === 'string') reasons.push(record.status)
  return reasons
}

function mapApiError(status: number, reasons: string[], context: RequestContext): AppError {
  const has = (reason: string): boolean => reasons.includes(reason)

  if (has('keyInvalid') || has('keyExpired') || has('unauthorized') || status === 401) {
    return new AppError('YOUTUBE_API_ERROR', 'The YouTube API key is not valid.')
  }
  if (has('accessNotConfigured') || has('SERVICE_DISABLED')) {
    return new AppError(
      'YOUTUBE_API_ERROR',
      'The YouTube Data API is not enabled for this API key.'
    )
  }
  if (has('quotaExceeded') || has('dailyLimitExceeded')) {
    return new AppError(
      'YOUTUBE_QUOTA_EXCEEDED',
      'The YouTube API quota is exhausted. Try again later.'
    )
  }
  if (has('rateLimitExceeded') || has('userRateLimitExceeded')) {
    return new AppError('YOUTUBE_API_ERROR', 'YouTube is rate limiting requests. Try again soon.')
  }
  if (
    has('playlistNotFound') ||
    has('playlistItemsNotAccessible') ||
    (context === 'playlist' && (status === 403 || status === 404))
  ) {
    return playlistUnavailable()
  }
  if (status >= 500) {
    return new AppError(
      'YOUTUBE_API_ERROR',
      'YouTube is temporarily unavailable. Try again later.'
    )
  }
  if (status === 403) {
    return new AppError('YOUTUBE_API_ERROR', 'YouTube denied access to this request.')
  }
  if (status === 404) {
    return new AppError('YOUTUBE_API_ERROR', 'The requested YouTube resource was not found.')
  }
  return new AppError('YOUTUBE_API_ERROR', 'The YouTube request failed.')
}

function isRetryable(status: number, reasons: string[]): boolean {
  if (status === 429 || status >= 500) return true
  return (
    reasons.includes('rateLimitExceeded') ||
    reasons.includes('userRateLimitExceeded') ||
    reasons.includes('backendError') ||
    reasons.includes('internalError')
  )
}

function parseRetryAfter(value: string | null, nowMs: number): number | null {
  if (!value) return null
  const trimmed = value.trim()
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000
  const dateMs = Date.parse(trimmed)
  if (Number.isNaN(dateMs)) return null
  return Math.max(0, dateMs - nowMs)
}

/**
 * Small client for the official YouTube Data API v3 endpoints used by playlist retrieval.
 * Uses Node's built-in fetch. The API key is attached to the request URL only and is
 * never included in returned values, logs, or error messages.
 */
export function createYouTubeClient(options: YouTubeClientOptions): YouTubeClientLike {
  const apiKey = options.apiKey
  const fetchImpl: YouTubeFetch = options.fetchImpl ?? ((url, init) => fetch(url, init))
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES
  const retryBaseDelayMs = options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS
  const maxRetryDelayMs = options.maxRetryDelayMs ?? DEFAULT_MAX_RETRY_DELAY_MS
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const now = options.now ?? (() => Date.now())

  function buildUrl(endpoint: string, params: Record<string, string | undefined>): string {
    const url = new URL(`${YOUTUBE_API_BASE}/${endpoint}`)
    for (const [name, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') url.searchParams.set(name, value)
    }
    url.searchParams.set('key', apiKey)
    return url.toString()
  }

  function invalidResponse(): AppError {
    return new AppError('YOUTUBE_API_ERROR', 'YouTube returned an invalid response.')
  }

  async function requestOnce<T>(
    endpoint: string,
    params: Record<string, string | undefined>,
    schema: z.ZodType<T>,
    context: RequestContext
  ): Promise<T> {
    const url = buildUrl(endpoint, params)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    let response: Response
    try {
      response = await fetchImpl(url, { method: 'GET', signal: controller.signal })
    } catch (error) {
      const aborted =
        controller.signal.aborted ||
        (error as { name?: string } | null)?.name === 'AbortError'
      throw new RetryableRequestError(
        aborted
          ? new AppError('YOUTUBE_NETWORK_ERROR', 'The YouTube request timed out.')
          : new AppError(
              'YOUTUBE_NETWORK_ERROR',
              'Could not connect to YouTube. Check the network connection.'
            ),
        null
      )
    } finally {
      clearTimeout(timer)
    }

    let text: string
    try {
      text = await response.text()
    } catch {
      text = ''
    }
    let body: unknown = null
    if (text) {
      try {
        body = JSON.parse(text)
      } catch {
        body = null
      }
    }

    if (!response.ok) {
      const reasons = extractErrorReasons(body)
      const appError = mapApiError(response.status, reasons, context)
      if (isRetryable(response.status, reasons)) {
        const retryAfterMs = parseRetryAfter(response.headers?.get?.('retry-after') ?? null, now())
        throw new RetryableRequestError(appError, retryAfterMs)
      }
      throw appError
    }

    if (body === null) throw invalidResponse()
    const parsed = schema.safeParse(body)
    if (!parsed.success) throw invalidResponse()
    return parsed.data
  }

  async function request<T>(
    endpoint: string,
    params: Record<string, string | undefined>,
    schema: z.ZodType<T>,
    context: RequestContext
  ): Promise<T> {
    let attempt = 0
    for (;;) {
      try {
        return await requestOnce<T>(endpoint, params, schema, context)
      } catch (error) {
        if (!(error instanceof RetryableRequestError)) throw error
        if (attempt >= maxRetries) throw error.appError
        const delay =
          error.retryAfterMs ?? Math.min(retryBaseDelayMs * 2 ** attempt, maxRetryDelayMs)
        if (delay > maxRetryDelayMs) throw error.appError
        attempt += 1
        await sleep(delay)
      }
    }
  }

  return {
    async getPlaylist(playlistId: string): Promise<YouTubePlaylistMetadata> {
      const data = await request(
        'playlists',
        {
          part: 'snippet,contentDetails',
          id: playlistId,
          maxResults: '1',
          fields: 'items(id,snippet(title),contentDetails(itemCount))'
        },
        playlistsResponseSchema,
        'playlist'
      )
      const item = data.items[0]
      if (!item) throw playlistUnavailable()
      return {
        id: item.id,
        title: trimToNull(item.snippet?.title),
        itemCount: item.contentDetails?.itemCount ?? null
      }
    },

    async listPlaylistItems(
      playlistId: string,
      pageToken?: string
    ): Promise<YouTubePlaylistItemPage> {
      const data = await request(
        'playlistItems',
        {
          part: 'snippet,contentDetails,status',
          playlistId,
          maxResults: '50',
          pageToken,
          fields:
            'nextPageToken,items(id,snippet(title,description,position,resourceId/videoId),contentDetails/videoId,status/privacyStatus)'
        },
        playlistItemsResponseSchema,
        'playlist'
      )
      return {
        nextPageToken: trimToNull(data.nextPageToken),
        items: data.items.map((item) => ({
          playlistItemId: item.id,
          videoId:
            trimToNull(item.contentDetails?.videoId) ??
            trimToNull(item.snippet?.resourceId?.videoId),
          title: item.snippet?.title ?? null,
          description: item.snippet?.description ?? null,
          position: typeof item.snippet?.position === 'number' ? item.snippet.position : null,
          privacyStatus: trimToNull(item.status?.privacyStatus)
        }))
      }
    },

    async getVideos(videoIds: string[]): Promise<YouTubeVideoMetadata[]> {
      const uniqueIds = [...new Set(videoIds)]
      if (uniqueIds.length === 0) return []
      const results: YouTubeVideoMetadata[] = []
      for (let index = 0; index < uniqueIds.length; index += MAX_VIDEO_IDS_PER_REQUEST) {
        const chunk = uniqueIds.slice(index, index + MAX_VIDEO_IDS_PER_REQUEST)
        const data = await request(
          'videos',
          {
            part: 'snippet,status',
            id: chunk.join(','),
            fields: 'items(id,snippet(title,description),status(privacyStatus,uploadStatus))'
          },
          videosResponseSchema,
          'general'
        )
        for (const item of data.items) {
          results.push({
            id: item.id,
            title: item.snippet?.title ?? null,
            description: item.snippet?.description ?? null,
            privacyStatus: trimToNull(item.status?.privacyStatus),
            uploadStatus: trimToNull(item.status?.uploadStatus)
          })
        }
      }
      return results
    }
  }
}
