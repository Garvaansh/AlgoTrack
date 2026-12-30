import { getConfig } from '../../config/env'
import type { YouTubeConnectionStatus } from '../../../shared/types/youtube'

const TEST_URL = 'https://www.googleapis.com/youtube/v3/i18nLanguages?part=snippet&hl=en'
const REQUEST_TIMEOUT_MS = 8000

interface GoogleErrorBody {
  error?: {
    code?: number
    message?: string
    errors?: Array<{ reason?: string }>
  }
}

function readErrorReason(body: unknown): { reasons: string[]; message: string } {
  const error = (body as GoogleErrorBody | null)?.error
  const reasons = Array.isArray(error?.errors)
    ? error.errors.map((item) => item.reason ?? '').filter(Boolean)
    : []
  return { reasons, message: typeof error?.message === 'string' ? error.message : '' }
}

/**
 * User-triggered connectivity check for the YouTube Data API key.
 * Uses one lightweight API call. Never returns or logs the key or request URL.
 */
export async function testYouTubeConnection(
  options: {
    fetchImpl?: typeof fetch
  } = {}
): Promise<YouTubeConnectionStatus> {
  const apiKey = getConfig().youtubeApiKey
  if (!apiKey) {
    return {
      connected: false,
      message: 'YouTube API is not configured. Set YOUTUBE_API_KEY in .env and restart AlgoTrack.'
    }
  }

  const fetchImpl = options.fetchImpl ?? fetch
  let response: Response
  try {
    response = await fetchImpl(`${TEST_URL}&key=${encodeURIComponent(apiKey)}`, {
      method: 'GET',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { Accept: 'application/json' }
    })
  } catch (error) {
    const isTimeout =
      error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
    return {
      connected: false,
      message: isTimeout
        ? 'YouTube did not respond in time. Check your network connection and try again.'
        : 'Could not reach the YouTube API. Check your network connection and try again.'
    }
  }

  if (response.ok) {
    return { connected: true, message: 'YouTube Data API is reachable with the configured key.' }
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    body = null
  }
  const { reasons, message } = readErrorReason(body)
  const lowered = `${reasons.join(' ')} ${message}`.toLowerCase()

  if (
    response.status === 400 ||
    lowered.includes('keyinvalid') ||
    lowered.includes('api_key_invalid')
  ) {
    return {
      connected: false,
      message: 'YouTube rejected the API key. Check YOUTUBE_API_KEY in .env.'
    }
  }
  if (response.status === 403) {
    if (lowered.includes('quota') || lowered.includes('ratelimit')) {
      return {
        connected: false,
        message: 'YouTube API quota is exhausted. Try again after the quota resets.'
      }
    }
    if (lowered.includes('key') || lowered.includes('referer') || lowered.includes('ip')) {
      return {
        connected: false,
        message: 'YouTube rejected the API key or its restrictions. Check YOUTUBE_API_KEY.'
      }
    }
    return {
      connected: false,
      message:
        'YouTube denied the request. Check the API key restrictions and that YouTube Data API v3 is enabled.'
    }
  }
  if (response.status === 429) {
    return {
      connected: false,
      message: 'YouTube API rate limit reached. Try again shortly.'
    }
  }
  return {
    connected: false,
    message: 'YouTube returned an error. Try again later.'
  }
}
