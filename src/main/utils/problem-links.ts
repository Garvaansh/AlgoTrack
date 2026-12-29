import { normalizeProblemUrl } from './normalization'
import type { CodingProblemPlatform, ExtractedProblemLink } from '../../shared/types/youtube'

const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi
const TRAILING_PUNCTUATION = /[.,;:!?)\]}>'"*]+$/
const CODING_PLATFORMS = new Set<CodingProblemPlatform>(['leetcode', 'geeksforgeeks', 'code360'])

/**
 * Find explicit coding problem URLs in free text (for example a video description).
 * Uses the existing local problem URL normalization. No network access.
 * Returns unique canonical references in order of first appearance.
 */
export function extractExplicitProblemLinks(
  text: string | null | undefined
): ExtractedProblemLink[] {
  if (!text) return []
  const results: ExtractedProblemLink[] = []
  const seen = new Set<string>()

  for (const match of text.matchAll(URL_PATTERN)) {
    const candidate = match[0].replace(TRAILING_PUNCTUATION, '')
    if (!candidate) continue

    const normalized = normalizeProblemUrl(candidate)
    if (!normalized) continue
    if (!CODING_PLATFORMS.has(normalized.platform as CodingProblemPlatform)) continue
    if (!normalized.slug) continue
    if (normalized.platform === 'code360' && !normalized.platformProblemId) continue

    if (seen.has(normalized.url)) continue
    seen.add(normalized.url)
    results.push({
      originalUrl: candidate,
      canonicalUrl: normalized.url,
      platform: normalized.platform as CodingProblemPlatform
    })
  }

  return results
}
