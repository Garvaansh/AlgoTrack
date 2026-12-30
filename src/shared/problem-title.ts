/**
 * Deterministic, offline helpers for preparing editable title suggestions from
 * recognized coding-problem URL slugs. These are suggestions only, not verified
 * official titles. No network access is used.
 */

const MINOR_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'but',
  'by',
  'for',
  'from',
  'in',
  'into',
  'of',
  'on',
  'or',
  'over',
  'per',
  'the',
  'to',
  'via',
  'vs',
  'with'
])

const ORDINAL_SUFFIXES = new Set(['st', 'nd', 'rd', 'th'])
const SINGLE_LETTER_PREFIXES = new Set(['n', 'k', 'm', 'q'])

const ROMAN_NUMERALS = new Set([
  'ii',
  'iii',
  'iv',
  'vi',
  'vii',
  'viii',
  'ix',
  'xi',
  'xii',
  'xiii',
  'xiv',
  'xv'
])

function capitalize(token: string): string {
  return token.charAt(0).toUpperCase() + token.slice(1)
}

function formatToken(token: string, index: number, total: number): string {
  if (ROMAN_NUMERALS.has(token)) return token.toUpperCase()
  if (MINOR_WORDS.has(token) && index > 0 && index < total - 1) return token
  return capitalize(token)
}

/**
 * Convert a hyphenated problem slug into a readable, editable title suggestion.
 * Returns null for empty or malformed input.
 */
export function formatSlugToTitle(slug: string | null | undefined): string | null {
  if (typeof slug !== 'string') return null
  const trimmed = slug.trim()
  if (!trimmed || trimmed.length > 200) return null
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) return null
  const tokens = trimmed
    .toLowerCase()
    .split(/[-_]+/)
    .filter((token) => token.length > 0)
  if (tokens.length === 0) return null
  if (!tokens.some((token) => /[a-z0-9]/.test(token))) return null

  const words: string[] = []
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    const next = tokens[index + 1]

    // Single-letter variable joined to the following word: "n-queens" -> "N-Queens",
    // "k-th" -> "K-th". Ordinary words like "a-phone" stay separate.
    if (token.length === 1 && SINGLE_LETTER_PREFIXES.has(token) && next) {
      if (ORDINAL_SUFFIXES.has(next)) {
        words.push(`${token.toUpperCase()}-${next}`)
        index += 1
        continue
      }
      words.push(`${token.toUpperCase()}-${capitalize(next)}`)
      index += 1
      continue
    }

    // Pure number joined to the following word: "3-sum" -> "3-Sum".
    if (/^\d+$/.test(token) && next) {
      words.push(`${token}-${capitalize(next)}`)
      index += 1
      continue
    }

    words.push(formatToken(token, index, tokens.length))
  }

  const title = words.join(' ').replace(/\s+/g, ' ').trim()
  return title || null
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
 * Extract the slug from a recognized coding-problem URL, if present.
 * Returns null for unrecognized hosts, invalid URLs, or missing slugs.
 */
export function slugFromProblemUrl(url: string | null | undefined): string | null {
  if (typeof url !== 'string') return null
  const trimmed = url.trim()
  if (!trimmed) return null
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  const host = parsed.hostname.toLowerCase()

  if (LEETCODE_HOSTS.has(host) || GEEKSFORGEEKS_HOSTS.has(host)) {
    const match = /^\/problems\/([A-Za-z0-9-]+)(?:\/.*)?$/.exec(parsed.pathname)
    return match ? match[1].toLowerCase() : null
  }
  if (CODE360_HOSTS.has(host)) {
    const match = /^\/(?:code360|codestudio)\/problems\/([A-Za-z0-9-]+)_(\d+)(?:\/.*)?$/.exec(
      parsed.pathname
    )
    return match ? match[1].toLowerCase() : null
  }
  return null
}
