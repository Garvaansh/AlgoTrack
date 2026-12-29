import { getConfig } from '../../config/env'
import { AppError } from '../../errors'
import { extractExplicitProblemLinks } from '../../utils/problem-links'
import { parseYouTubePlaylistUrl } from '../../../shared/youtube'
import {
  createYouTubeClient,
  type YouTubeClientLike,
  type YouTubePlaylistItem,
  type YouTubeVideoMetadata
} from './client'
import type {
  ParsedYouTubePlaylistUrl,
  VideoAvailability,
  YouTubeConfigStatus,
  YouTubePlaylistEntry,
  YouTubePlaylistResult
} from '../../../shared/types/youtube'

/** Safety limit for pagination. A playlist with more pages returns an incomplete result. */
export const MAX_PLAYLIST_PAGES = 20
export const PLAYLIST_PAGE_SIZE = 50

const PLACEHOLDER_TITLES = new Set(['private video', 'deleted video'])

export interface RetrievePlaylistOptions {
  maxPages?: number
  now?: () => Date
}

export interface FetchPlaylistOptions extends RetrievePlaylistOptions {
  /** Inject a client (used by tests). No network or API key is needed in that case. */
  client?: YouTubeClientLike
}

export function getYouTubeConfigurationStatus(): YouTubeConfigStatus {
  return { configured: getConfig().youtubeApiKey !== null }
}

export function parsePlaylistUrl(input: string): ParsedYouTubePlaylistUrl {
  const parsed = parseYouTubePlaylistUrl(input)
  if (!parsed) {
    throw new AppError('INVALID_INPUT', 'Enter a valid YouTube playlist URL.')
  }
  return parsed
}

function cleanTitle(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return PLACEHOLDER_TITLES.has(trimmed.toLowerCase()) ? null : trimmed
}

interface AvailabilityResult {
  availability: VideoAvailability
  unavailableReason: string | null
}

function classifyAvailability(
  videoId: string | null,
  raw: YouTubePlaylistItem,
  meta: YouTubeVideoMetadata | undefined
): AvailabilityResult {
  if (!videoId) {
    return { availability: 'unavailable', unavailableReason: 'missing_video_id' }
  }
  if (!meta) {
    if (raw.privacyStatus === 'private') {
      return { availability: 'unavailable', unavailableReason: 'private' }
    }
    return { availability: 'unknown', unavailableReason: 'metadata_unavailable' }
  }
  if (meta.uploadStatus === 'deleted') {
    return { availability: 'unavailable', unavailableReason: 'deleted' }
  }
  if (meta.uploadStatus === 'rejected') {
    return { availability: 'unavailable', unavailableReason: 'rejected' }
  }
  if (meta.uploadStatus === 'failed') {
    return { availability: 'unavailable', unavailableReason: 'upload_failed' }
  }
  if (meta.privacyStatus === 'private') {
    return { availability: 'unavailable', unavailableReason: 'private' }
  }
  if (meta.privacyStatus === 'public' || meta.privacyStatus === 'unlisted') {
    return { availability: 'available', unavailableReason: null }
  }
  return { availability: 'unknown', unavailableReason: 'status_unavailable' }
}

/**
 * Retrieve a playlist and prepare its entries for future import.
 * Does not write to PostgreSQL and does not return raw descriptions or API responses.
 */
export async function retrieveYouTubePlaylist(
  parsed: ParsedYouTubePlaylistUrl,
  client: YouTubeClientLike,
  options: RetrievePlaylistOptions = {}
): Promise<YouTubePlaylistResult> {
  const maxPages = Math.max(1, options.maxPages ?? MAX_PLAYLIST_PAGES)
  const now = options.now ?? (() => new Date())

  const metadata = await client.getPlaylist(parsed.playlistId)

  const rawItems: YouTubePlaylistItem[] = []
  const seenTokens = new Set<string>()
  let pageToken: string | undefined
  let pageCount = 0
  let isComplete = true
  let incompleteReason: string | null = null

  for (;;) {
    const page = await client.listPlaylistItems(parsed.playlistId, pageToken)
    rawItems.push(...page.items)
    pageCount += 1

    if (!page.nextPageToken) break

    if (seenTokens.has(page.nextPageToken)) {
      throw new AppError(
        'YOUTUBE_API_ERROR',
        'YouTube returned a repeated page token. The playlist could not be read safely.'
      )
    }
    seenTokens.add(page.nextPageToken)

    if (pageCount >= maxPages) {
      isComplete = false
      incompleteReason = 'MAX_PAGES_REACHED'
      break
    }
    pageToken = page.nextPageToken
  }

  const uniqueVideoIds: string[] = []
  const seenVideoIds = new Set<string>()
  for (const raw of rawItems) {
    if (raw.videoId && !seenVideoIds.has(raw.videoId)) {
      seenVideoIds.add(raw.videoId)
      uniqueVideoIds.push(raw.videoId)
    }
  }

  const videos = uniqueVideoIds.length > 0 ? await client.getVideos(uniqueVideoIds) : []
  const videoMap = new Map<string, YouTubeVideoMetadata>()
  for (const video of videos) {
    if (!videoMap.has(video.id)) videoMap.set(video.id, video)
  }

  const items: YouTubePlaylistEntry[] = rawItems.map((raw) => {
    const meta = raw.videoId ? videoMap.get(raw.videoId) : undefined
    const { availability, unavailableReason } = classifyAvailability(raw.videoId, raw, meta)
    const description = meta?.description ?? raw.description ?? null
    const explicitProblemLinks = extractExplicitProblemLinks(description)
    // Descriptions are used for extraction only and are not returned.
    const originalTitle = cleanTitle(meta?.title) ?? cleanTitle(raw.title)
    return {
      playlistItemId: raw.playlistItemId,
      videoId: raw.videoId,
      videoUrl: raw.videoId ? `https://www.youtube.com/watch?v=${raw.videoId}` : null,
      originalTitle,
      position: raw.position,
      availability,
      unavailableReason,
      explicitProblemLinks
    }
  })

  return {
    playlistId: parsed.playlistId,
    playlistUrl: parsed.playlistUrl,
    title: cleanTitle(metadata.title),
    reportedItemCount: metadata.itemCount,
    fetchedAt: now().toISOString(),
    isComplete,
    incompleteReason,
    items
  }
}

/**
 * Fetch a YouTube playlist URL using the configured API key.
 * Throws YOUTUBE_NOT_CONFIGURED only when an actual API call is needed.
 */
export async function fetchPlaylist(
  playlistUrl: string,
  options: FetchPlaylistOptions = {}
): Promise<YouTubePlaylistResult> {
  const parsed = parsePlaylistUrl(playlistUrl)
  const retrieveOptions: RetrievePlaylistOptions = {
    maxPages: options.maxPages,
    now: options.now
  }

  if (options.client) {
    return retrieveYouTubePlaylist(parsed, options.client, retrieveOptions)
  }

  const apiKey = getConfig().youtubeApiKey
  if (!apiKey) {
    throw new AppError(
      'YOUTUBE_NOT_CONFIGURED',
      'YouTube API is not configured. Add YOUTUBE_API_KEY to enable playlist import.'
    )
  }
  const client = createYouTubeClient({ apiKey })
  return retrieveYouTubePlaylist(parsed, client, retrieveOptions)
}
