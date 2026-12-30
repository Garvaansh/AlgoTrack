/**
 * Conservative, deterministic ranking of explicit problem links against a video title.
 * Local string comparison only: no network, no scraping, no fuzzy libraries.
 */
import type { ExtractedProblemLink } from './types/youtube'
import { slugFromProblemUrl } from './problem-title'

const TITLE_NOISE = new Set([
  'leetcode',
  'leet',
  'code',
  'problem',
  'problems',
  'solution',
  'solutions',
  'tutorial',
  'explanation',
  'explained',
  'intuitive',
  'intuition',
  'approach',
  'template',
  'playlist',
  'video',
  'series',
  'dsa',
  'gfg',
  'geeksforgeeks',
  'code360',
  'coding',
  'ninjas',
  'hindi',
  'english',
  'full',
  'course',
  'day',
  'part',
  'episode',
  'number',
  'with',
  'and',
  'the',
  'for',
  'of',
  'to',
  'in',
  'on',
  'a',
  'an',
  'is',
  'by',
  'from',
  'or'
])

/** Lowercase alphanumeric tokens. Keeps numeric problem ids out of title identity. */
function words(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/\bleetcode\s*[-_#:]?\s*\d+\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .map((token) => token.trim())
    .filter((token) => token.length > 0)
}

function significant(tokens: string[]): string[] {
  const filtered = tokens.filter((token) => !TITLE_NOISE.has(token))
  return filtered.length > 0 ? filtered : tokens
}

function tokenKey(tokens: string[]): string {
  return significant(tokens).join(' ')
}

/** Title split into meaningful segments by common separators. */
export function titleSegments(title: string | null | undefined): string[][] {
  if (!title) return []
  return title
    .split(/\s*[|•·]\s*|\s+[-–—]\s+|\s*[:/]\s*|\s*[()[\]]\s*/)
    .map((part) => words(part))
    .filter((part) => part.length > 0)
}

export type CandidateStrength = 'strong' | 'weak' | 'none'

export interface LinkCandidateScore {
  canonicalUrl: string
  slug: string | null
  score: number
  strength: CandidateStrength
}

export interface CandidateRanking {
  candidates: LinkCandidateScore[]
  /** Set only when exactly one link has a strong title match. */
  recommendedUrl: string | null
}

function scoreLink(
  title: string | null | undefined,
  link: ExtractedProblemLink
): LinkCandidateScore {
  const slug = slugFromProblemUrl(link.canonicalUrl)
  if (!slug) return { canonicalUrl: link.canonicalUrl, slug: null, score: 0, strength: 'none' }
  const slugTokens = words(slug)
  const slugKey = tokenKey(slugTokens)
  if (!slugKey) return { canonicalUrl: link.canonicalUrl, slug, score: 0, strength: 'none' }

  const segments = titleSegments(title)
  let score = 0
  let strong = false

  // Exact normalized match with the whole title or one title segment.
  for (const rawSegment of segments) {
    const segmentKey = tokenKey(rawSegment)
    if (segmentKey && segmentKey === slugKey) {
      strong = true
      score = Math.max(score, 100)
      break
    }
  }

  if (!strong) {
    const allTitleTokens = new Set(words(title ?? ''))
    const slugSet = new Set(significant(slugTokens))
    let overlap = 0
    for (const token of slugSet) if (allTitleTokens.has(token)) overlap += 1
    const ratio = slugSet.size > 0 ? overlap / slugSet.size : 0
    // Multi-word slugs need most of their words present. Short slugs need all words.
    const needed = slugSet.size <= 1 ? 1 : Math.ceil(slugSet.size * 0.85)
    if (slugSet.size >= 1 && overlap >= needed && (slugSet.size >= 2 || slugKey.length >= 6)) {
      strong = slugSet.size >= 2 && ratio >= 0.85
      score = Math.round(ratio * 80)
    } else if (overlap > 0) {
      score = Math.round(ratio * 40)
    }
  }

  return {
    canonicalUrl: link.canonicalUrl,
    slug,
    score,
    strength: strong ? 'strong' : score > 0 ? 'weak' : 'none'
  }
}

/**
 * Rank explicit links by title-to-slug evidence. A recommendation is returned only
 * when one link is a unique strong match. Numeric ids alone never count.
 */
export function rankExplicitProblemLinks(
  originalTitle: string | null | undefined,
  links: ExtractedProblemLink[]
): CandidateRanking {
  const candidates = links.map((link) => scoreLink(originalTitle, link))
  const strong = candidates.filter((candidate) => candidate.strength === 'strong')
  const recommendedUrl =
    strong.length === 1
      ? strong[0].canonicalUrl
      : strong.length === 0
        ? null
        : strong.every((candidate) => candidate.canonicalUrl === strong[0].canonicalUrl)
          ? strong[0].canonicalUrl
          : null
  return { candidates, recommendedUrl }
}

/** Pick the recommended link when present, otherwise the single link. */
export function preferredProblemLink(
  originalTitle: string | null | undefined,
  links: ExtractedProblemLink[],
  recommendedUrl?: string | null
): ExtractedProblemLink | null {
  if (links.length === 0) return null
  const url = recommendedUrl ?? rankExplicitProblemLinks(originalTitle, links).recommendedUrl
  if (url) {
    const match = links.find((link) => link.canonicalUrl === url)
    if (match) return match
  }
  return links.length === 1 ? links[0] : null
}
