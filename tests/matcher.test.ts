import { describe, expect, it } from 'vitest'
import { classifyEntryMatch } from '../src/main/services/imports/matcher'
import type { LinkMatch } from '../src/main/services/imports/matcher'
import type { ProblemRow } from '../src/main/repositories/problems'
import type { CodingProblemPlatform, ExtractedProblemLink } from '../src/shared/types/youtube'

function row(id: string, overrides: Partial<ProblemRow> = {}): ProblemRow {
  return {
    id,
    title: `Title ${id}`,
    normalized_title: `title ${id}`,
    platform: 'leetcode',
    platform_problem_id: null,
    slug: id,
    problem_url: `https://leetcode.com/problems/${id}/`,
    difficulty: null,
    is_solved: false,
    solved_at: null,
    last_attempted_at: null,
    created_at: new Date('2026-12-29T10:00:00.000Z'),
    updated_at: new Date('2026-12-29T10:00:00.000Z'),
    ...overrides
  }
}

function link(slug: string, platform: CodingProblemPlatform = 'leetcode'): ExtractedProblemLink {
  const canonicalUrl =
    platform === 'geeksforgeeks'
      ? `https://www.geeksforgeeks.org/problems/${slug}/`
      : platform === 'code360'
        ? `https://www.naukri.com/code360/problems/${slug}_100`
        : `https://leetcode.com/problems/${slug}/`
  return { originalUrl: canonicalUrl, canonicalUrl, platform }
}

function linkMatch(
  value: ExtractedProblemLink,
  urlMatches: ProblemRow[] = [],
  identifierMatches: ProblemRow[] = []
): LinkMatch {
  return { link: value, urlMatches, identifierMatches }
}

describe('classifyEntryMatch', () => {
  it('marks unavailable entries as unavailable with no match', () => {
    const result = classifyEntryMatch({
      availability: 'unavailable',
      linkMatches: [linkMatch(link('two-sum'), [row('a')], [row('a')])],
      existingSourceProblemId: 'a'
    })
    expect(result.status).toBe('unavailable')
    expect(result.existingProblemId).toBeNull()
    expect(result.referencedProblemIds).toEqual([])
  })

  it('returns unresolved when there is no reference and no existing association', () => {
    const result = classifyEntryMatch({
      availability: 'available',
      linkMatches: [],
      existingSourceProblemId: null
    })
    expect(result).toMatchObject({
      status: 'unresolved',
      existingProblemId: null,
      conflictReason: null
    })
  })

  it('returns explicit_reference for one unresolved explicit link', () => {
    const result = classifyEntryMatch({
      availability: 'available',
      linkMatches: [linkMatch(link('two-sum'))],
      existingSourceProblemId: null
    })
    expect(result.status).toBe('explicit_reference')
    expect(result.existingProblemId).toBeNull()
  })

  it('matches an existing problem by canonical URL', () => {
    const problem = row('a')
    const result = classifyEntryMatch({
      availability: 'available',
      linkMatches: [linkMatch(link('two-sum'), [problem])],
      existingSourceProblemId: null
    })
    expect(result).toMatchObject({
      status: 'existing_problem',
      existingProblemId: 'a',
      referencedProblemIds: ['a']
    })
  })

  it('matches an existing problem by platform identifier or slug', () => {
    const problem = row('a')
    const result = classifyEntryMatch({
      availability: 'available',
      linkMatches: [linkMatch(link('two-sum'), [], [problem])],
      existingSourceProblemId: null
    })
    expect(result).toMatchObject({ status: 'existing_problem', existingProblemId: 'a' })
  })

  it('matches an existing playlist-video source association when no link matches locally', () => {
    const result = classifyEntryMatch({
      availability: 'available',
      linkMatches: [],
      existingSourceProblemId: 'a'
    })
    expect(result).toMatchObject({ status: 'existing_problem', existingProblemId: 'a' })
  })

  it('returns conflict when the URL and platform identifier point to different problems', () => {
    const result = classifyEntryMatch({
      availability: 'available',
      linkMatches: [linkMatch(link('two-sum'), [row('url-owner')], [row('id-owner')])],
      existingSourceProblemId: null
    })
    expect(result).toMatchObject({
      status: 'conflict',
      conflictReason: 'identity_mismatch',
      conflictFields: ['problemUrl', 'platformProblemId']
    })
    expect(result.referencedProblemIds.sort()).toEqual(['id-owner', 'url-owner'])
  })

  it('accepts URL and platform identifier matches when they agree on the same problem', () => {
    const problem = row('a')
    const result = classifyEntryMatch({
      availability: 'available',
      linkMatches: [linkMatch(link('two-sum'), [problem], [problem])],
      existingSourceProblemId: null
    })
    expect(result.status).toBe('existing_problem')
    expect(result.existingProblemId).toBe('a')
  })

  it('returns conflict when an existing source association disagrees with the reference', () => {
    const result = classifyEntryMatch({
      availability: 'available',
      linkMatches: [linkMatch(link('two-sum'), [row('from-link')])],
      existingSourceProblemId: 'from-source'
    })
    expect(result).toMatchObject({
      status: 'conflict',
      conflictReason: 'source_association_mismatch',
      conflictFields: ['existingSource'],
      existingSourceProblemId: 'from-source'
    })
    expect(result.referencedProblemIds.sort()).toEqual(['from-link', 'from-source'])
  })

  it('returns ambiguous when multiple distinct references match different local problems', () => {
    const result = classifyEntryMatch({
      availability: 'available',
      linkMatches: [
        linkMatch(link('two-sum'), [row('a')]),
        linkMatch(link('word-search'), [row('b')])
      ],
      existingSourceProblemId: null
    })
    expect(result).toMatchObject({
      status: 'ambiguous',
      conflictReason: 'multiple_problem_references'
    })
    expect(result.referencedProblemIds.sort()).toEqual(['a', 'b'])
  })

  it('returns ambiguous when multiple explicit links do not match local problems', () => {
    const result = classifyEntryMatch({
      availability: 'available',
      linkMatches: [linkMatch(link('two-sum')), linkMatch(link('word-search'))],
      existingSourceProblemId: null
    })
    expect(result).toMatchObject({
      status: 'ambiguous',
      conflictReason: 'multiple_explicit_references',
      existingProblemId: null
    })
  })

  it('returns ambiguous when one link matches several local records', () => {
    const result = classifyEntryMatch({
      availability: 'available',
      linkMatches: [linkMatch(link('two-sum'), [], [row('a'), row('b')])],
      existingSourceProblemId: null
    })
    expect(result).toMatchObject({
      status: 'ambiguous',
      conflictReason: 'multiple_local_matches'
    })
  })

  it('does not match rows that were not supplied, even when titles look similar', () => {
    const leetcode = row('leetcode-row', { title: 'Two Sum', platform: 'leetcode' })
    const other = row('other-row', { title: 'Two Sum', platform: 'geeksforgeeks' })
    const result = classifyEntryMatch({
      availability: 'available',
      linkMatches: [linkMatch(link('two-sum'), [leetcode])],
      existingSourceProblemId: null
    })
    expect(result).toMatchObject({ status: 'existing_problem', existingProblemId: 'leetcode-row' })
    expect(result.referencedProblemIds).not.toContain(other.id)
  })
})
