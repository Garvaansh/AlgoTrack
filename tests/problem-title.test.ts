import { describe, expect, it } from 'vitest'
import { formatSlugToTitle, slugFromProblemUrl } from '../src/shared/problem-title'

describe('problem title slug formatting', () => {
  it('formats common slug shapes into readable editable suggestions', () => {
    expect(formatSlugToTitle('two-sum')).toBe('Two Sum')
    expect(formatSlugToTitle('binary-tree-inorder-traversal')).toBe('Binary Tree Inorder Traversal')
    expect(formatSlugToTitle('different-ways-to-add-parentheses')).toBe(
      'Different Ways to Add Parentheses'
    )
    expect(formatSlugToTitle('n-queens')).toBe('N-Queens')
    expect(formatSlugToTitle('k-th-symbol-in-grammar')).toBe('K-th Symbol in Grammar')
    expect(formatSlugToTitle('word-search-ii')).toBe('Word Search II')
    expect(formatSlugToTitle('find-kth-bit-in-nth-binary-string')).toBe(
      'Find Kth Bit in Nth Binary String'
    )
    expect(formatSlugToTitle('3-sum')).toBe('3-Sum')
    expect(formatSlugToTitle('two-sum-ii-input-array-is-sorted')).toBe(
      'Two Sum II Input Array Is Sorted'
    )
  })

  it('returns null for empty, malformed, or non-slug input', () => {
    expect(formatSlugToTitle('')).toBeNull()
    expect(formatSlugToTitle('   ')).toBeNull()
    expect(formatSlugToTitle(null)).toBeNull()
    expect(formatSlugToTitle(undefined)).toBeNull()
    expect(formatSlugToTitle('---')).toBeNull()
    expect(formatSlugToTitle('two sum!')).toBeNull()
    expect(formatSlugToTitle('https://leetcode.com/problems/two-sum/')).toBeNull()
    expect(formatSlugToTitle('a'.repeat(201))).toBeNull()
  })

  it('extracts slugs from recognized coding problem URLs only', () => {
    expect(slugFromProblemUrl('https://leetcode.com/problems/k-th-symbol-in-grammar/')).toBe(
      'k-th-symbol-in-grammar'
    )
    expect(slugFromProblemUrl('https://www.geeksforgeeks.org/problems/n-queens/1')).toBe('n-queens')
    expect(slugFromProblemUrl('https://www.naukri.com/code360/problems/two-sum_673154')).toBe(
      'two-sum'
    )
    expect(slugFromProblemUrl('https://example.com/problems/two-sum/')).toBeNull()
    expect(slugFromProblemUrl('https://leetcode.com/problemset/')).toBeNull()
    expect(slugFromProblemUrl('not a url')).toBeNull()
    expect(slugFromProblemUrl(null)).toBeNull()
  })
})
