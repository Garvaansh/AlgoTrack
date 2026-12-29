import { isHttpUrl } from '../../shared/url'
import type { ProblemPlatform } from '../../shared/types/problem'

const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/

/**
 * Build a normalized title for duplicate hints and future matching.
 * The display title is stored separately and never replaced by this value.
 */
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/^[\s.,;:!?]+/, '')
    .replace(/[\s.,;:!?]+$/, '')
    .trim()
}

export interface NormalizedProblemUrl {
  /** Canonical URL for recognized platforms, otherwise the cleaned input URL. */
  url: string
  platform: ProblemPlatform
  slug: string | null
  platformProblemId: string | null
}

const LEETCODE_HOSTS = new Set(['leetcode.com', 'www.leetcode.com'])
const GEEKSFORGEEKS_HOSTS = new Set([
  'geeksforgeeks.org',
  'www.geeksforgeeks.org',
  'practice.geeksforgeeks.org'
])
const CODE360_HOSTS = new Set([
  'codingninjas.com',
  'www.codingninjas.com',
  'naukri.com',
  'www.naukri.com',
  'code360.com',
  'www.code360.com'
])

/**
 * Normalize a coding-problem URL locally. No network access.
 * Returns null for invalid URLs and non-http(s) schemes.
 */
export function normalizeProblemUrl(raw: string): NormalizedProblemUrl | null {
  const trimmed = raw.trim()
  if (!isHttpUrl(trimmed)) return null
  const parsed = new URL(trimmed)
  const host = parsed.hostname.toLowerCase()

  if (LEETCODE_HOSTS.has(host)) {
    const match = /^\/problems\/([A-Za-z0-9-]+)(?:\/.*)?$/.exec(parsed.pathname)
    if (match) {
      const slug = match[1].toLowerCase()
      return {
        url: `https://leetcode.com/problems/${slug}/`,
        platform: 'leetcode',
        slug,
        platformProblemId: null
      }
    }
    return {
      url: `https://leetcode.com${parsed.pathname}${parsed.search}${parsed.hash}`,
      platform: 'leetcode',
      slug: null,
      platformProblemId: null
    }
  }

  if (GEEKSFORGEEKS_HOSTS.has(host)) {
    const match = /^\/problems\/([A-Za-z0-9-]+)(?:\/.*)?$/.exec(parsed.pathname)
    if (match) {
      const slug = match[1].toLowerCase()
      return {
        url: `https://www.geeksforgeeks.org/problems/${slug}/`,
        platform: 'geeksforgeeks',
        slug,
        platformProblemId: null
      }
    }
    return {
      url: `https://www.geeksforgeeks.org${parsed.pathname}${parsed.search}${parsed.hash}`,
      platform: 'geeksforgeeks',
      slug: null,
      platformProblemId: null
    }
  }

  if (CODE360_HOSTS.has(host)) {
    const match = /^\/(?:code360|codestudio)\/problems\/([A-Za-z0-9-]+)_(\d+)(?:\/.*)?$/.exec(
      parsed.pathname
    )
    if (match) {
      const slug = match[1].toLowerCase()
      const id = match[2]
      return {
        url: `https://www.naukri.com/code360/problems/${slug}_${id}`,
        platform: 'code360',
        slug,
        platformProblemId: id
      }
    }
    return {
      url: `https://${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}`,
      platform: 'code360',
      slug: null,
      platformProblemId: null
    }
  }

  return { url: parsed.href, platform: 'other', slug: null, platformProblemId: null }
}

export interface NormalizedTutorialUrl {
  url: string
  youtubeVideoId: string | null
}

/** Extract a YouTube video ID from a supported YouTube URL, if present. */
export function extractYouTubeVideoId(raw: string): string | null {
  if (!isHttpUrl(raw.trim())) return null
  const parsed = new URL(raw.trim())
  const host = parsed.hostname.toLowerCase()
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const match = /^\/([A-Za-z0-9_-]{11})(?:\/.*)?$/.exec(parsed.pathname)
    return match && YOUTUBE_ID_PATTERN.test(match[1]) ? match[1] : null
  }
  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'www.youtube-nocookie.com'
  ) {
    if (parsed.pathname === '/watch') {
      const id = parsed.searchParams.get('v')
      return id && YOUTUBE_ID_PATTERN.test(id) ? id : null
    }
    const match = /^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})(?:\/.*)?$/.exec(parsed.pathname)
    return match && YOUTUBE_ID_PATTERN.test(match[1]) ? match[1] : null
  }
  return null
}

/**
 * Normalize a manual tutorial URL. YouTube video URLs map to one canonical watch URL;
 * other valid http(s) URLs are kept with their path, query, and fragment.
 */
export function normalizeTutorialUrl(raw: string): NormalizedTutorialUrl | null {
  const trimmed = raw.trim()
  if (!isHttpUrl(trimmed)) return null
  const videoId = extractYouTubeVideoId(trimmed)
  if (videoId) {
    return { url: `https://www.youtube.com/watch?v=${videoId}`, youtubeVideoId: videoId }
  }
  return { url: new URL(trimmed).href, youtubeVideoId: null }
}
