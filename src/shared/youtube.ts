import type { ParsedYouTubePlaylistUrl } from './types/youtube'

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com'
])
const SHORT_HOSTS = new Set(['youtu.be', 'www.youtu.be'])
const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9_-]{2,128}$/
const SHORT_VIDEO_PATH_PATTERN = /^\/[A-Za-z0-9_-]{11}\/?$/

/**
 * Parse a YouTube playlist URL locally. No network access.
 * Accepts playlist, watch, and youtu.be URLs that carry a single valid `list` parameter.
 * Returns null for unsupported hosts, unsafe schemes, credentials, and invalid identifiers.
 */
export function parseYouTubePlaylistUrl(input: string): ParsedYouTubePlaylistUrl | null {
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (!trimmed || trimmed.length > 2048) return null

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.username || url.password) return null

  const host = url.hostname.toLowerCase()
  const isYouTubeHost = YOUTUBE_HOSTS.has(host)
  const isShortHost = SHORT_HOSTS.has(host)
  if (!isYouTubeHost && !isShortHost) return null

  const playlistParams = url.searchParams.getAll('list')
  if (playlistParams.length !== 1) return null
  const playlistId = playlistParams[0]
  if (!PLAYLIST_ID_PATTERN.test(playlistId)) return null

  const path = url.pathname.replace(/\/+$/, '') || '/'
  if (isYouTubeHost) {
    if (path !== '/playlist' && path !== '/watch') return null
  } else if (!SHORT_VIDEO_PATH_PATTERN.test(path)) {
    return null
  }

  return {
    playlistId,
    playlistUrl: `https://www.youtube.com/playlist?list=${playlistId}`
  }
}
