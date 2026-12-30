/** Local validation for YouTube video identifiers and URLs. No network access. */

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com'
])

export function isValidYouTubeVideoId(value: string | null | undefined): value is string {
  return typeof value === 'string' && VIDEO_ID_PATTERN.test(value)
}

export function normalizeYouTubeVideoId(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return isValidYouTubeVideoId(trimmed) ? trimmed : null
}

/**
 * Extract a safe 11-character video id from supported YouTube URL forms:
 * watch?v=, youtu.be/<id>, /shorts/<id>, /embed/<id>, /live/<id>.
 */
export function parseYouTubeVideoUrl(input: string | null | undefined): string | null {
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (!trimmed || trimmed.length > 2048) return null
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (parsed.username || parsed.password) return null
  const host = parsed.hostname.toLowerCase()
  if (!YOUTUBE_HOSTS.has(host)) return null

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const id = parsed.pathname.replace(/^\/+/, '').split('/')[0]
    return normalizeYouTubeVideoId(id)
  }

  const path = parsed.pathname.replace(/\/+$/, '') || '/'
  if (path === '/watch') {
    const ids = parsed.searchParams.getAll('v')
    if (ids.length !== 1) return null
    return normalizeYouTubeVideoId(ids[0])
  }
  const match = /^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})$/.exec(path)
  return match ? normalizeYouTubeVideoId(match[1]) : null
}

/** Official privacy-enhanced embed URL. Only player parameters, no autoplay. */
export function buildEmbedUrl(videoId: string): string | null {
  const id = normalizeYouTubeVideoId(videoId)
  if (!id) return null
  return `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`
}

export function buildWatchUrl(videoId: string): string | null {
  const id = normalizeYouTubeVideoId(videoId)
  if (!id) return null
  return `https://www.youtube.com/watch?v=${id}`
}
