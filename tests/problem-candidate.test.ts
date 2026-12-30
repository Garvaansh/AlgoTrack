import { describe, expect, it } from 'vitest'
import { preferredProblemLink, rankExplicitProblemLinks } from '../src/shared/problem-candidate'
import type { ExtractedProblemLink } from '../src/shared/types/youtube'

function link(slug: string): ExtractedProblemLink {
  const canonicalUrl = `https://leetcode.com/problems/${slug}/`
  return { originalUrl: canonicalUrl, canonicalUrl, platform: 'leetcode' }
}

const REAL_TITLE =
  'Letter Combinations of a Phone Number | INTUITIVE | Backtracking Template | Leetcode-17'

describe('explicit problem link ranking', () => {
  it('recommends the unique strong title-to-slug match among several links', () => {
    const links = [
      link('binary-watch'),
      link('combination-sum'),
      link('combination-sum-ii'),
      link('letter-combinations-of-a-phone-number')
    ]
    const ranking = rankExplicitProblemLinks(REAL_TITLE, links)
    expect(ranking.recommendedUrl).toBe(
      'https://leetcode.com/problems/letter-combinations-of-a-phone-number/'
    )
    expect(ranking.candidates.find((candidate) => candidate.strength === 'strong')?.slug).toBe(
      'letter-combinations-of-a-phone-number'
    )
    expect(preferredProblemLink(REAL_TITLE, links)?.canonicalUrl).toBe(ranking.recommendedUrl)
  })

  it('does not recommend when several links are strong matches', () => {
    const links = [link('two-sum'), link('word-search')]
    expect(rankExplicitProblemLinks('Two Sum | Word Search', links).recommendedUrl).toBeNull()
    expect(preferredProblemLink('Two Sum | Word Search', links)).toBeNull()
  })

  it('does not guess from weak overlaps or numeric identifiers alone', () => {
    const links = [link('binary-watch'), link('combination-sum')]
    const ranking = rankExplicitProblemLinks('Leetcode-17 | Backtracking Template', links)
    expect(ranking.recommendedUrl).toBeNull()
    expect(ranking.candidates.every((candidate) => candidate.strength !== 'strong')).toBe(true)
  })

  it('matches a single exact segment and ignores filler words', () => {
    const links = [link('n-queens'), link('two-sum')]
    const ranking = rankExplicitProblemLinks(
      'N-Queens — Backtracking explained | LeetCode 51',
      links
    )
    expect(ranking.recommendedUrl).toBe('https://leetcode.com/problems/n-queens/')
  })

  it('returns the single link when there is no ambiguity', () => {
    const only = link('three-sum')
    expect(preferredProblemLink('3Sum tutorial', [only])?.canonicalUrl).toBe(only.canonicalUrl)
    expect(preferredProblemLink('No links here', [])).toBeNull()
  })
})
