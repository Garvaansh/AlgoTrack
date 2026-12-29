import { describe, expect, it } from 'vitest'
import { extractExplicitProblemLinks } from '../src/main/utils/problem-links'

describe('extractExplicitProblemLinks', () => {
  it('extracts one explicit LeetCode problem link and ignores unrelated links', () => {
    const text = [
      'Problem link:',
      'https://leetcode.com/problems/find-median-from-data-stream/',
      '',
      'Tutorial notes:',
      'https://example.org/notes'
    ].join('\n')

    expect(extractExplicitProblemLinks(text)).toEqual([
      {
        originalUrl: 'https://leetcode.com/problems/find-median-from-data-stream/',
        canonicalUrl: 'https://leetcode.com/problems/find-median-from-data-stream/',
        platform: 'leetcode'
      }
    ])
  })

  it('recognizes GeeksforGeeks and Code360 problem links through existing normalization', () => {
    const text = [
      'GFG: https://www.geeksforgeeks.org/problems/two-sum/1?utm_source=test',
      'Code360: https://www.naukri.com/code360/problems/two-sum_673154?campaign=x',
      'Old: https://www.codingninjas.com/codestudio/problems/find-duplicate_1112350'
    ].join('\n')

    expect(extractExplicitProblemLinks(text)).toEqual([
      {
        originalUrl: 'https://www.geeksforgeeks.org/problems/two-sum/1?utm_source=test',
        canonicalUrl: 'https://www.geeksforgeeks.org/problems/two-sum/',
        platform: 'geeksforgeeks'
      },
      {
        originalUrl: 'https://www.naukri.com/code360/problems/two-sum_673154?campaign=x',
        canonicalUrl: 'https://www.naukri.com/code360/problems/two-sum_673154',
        platform: 'code360'
      },
      {
        originalUrl: 'https://www.codingninjas.com/codestudio/problems/find-duplicate_1112350',
        canonicalUrl: 'https://www.naukri.com/code360/problems/find-duplicate_1112350',
        platform: 'code360'
      }
    ])
  })

  it('deduplicates repeated references and keeps first appearance order', () => {
    const text = [
      'First https://leetcode.com/problems/two-sum/description/',
      'Second https://www.geeksforgeeks.org/problems/kadane/1',
      'Again https://leetcode.com/problems/two-sum/',
      'Extra https://leetcode.com/problems/word-search/solutions/123'
    ].join(' ')

    expect(extractExplicitProblemLinks(text)).toEqual([
      {
        originalUrl: 'https://leetcode.com/problems/two-sum/description/',
        canonicalUrl: 'https://leetcode.com/problems/two-sum/',
        platform: 'leetcode'
      },
      {
        originalUrl: 'https://www.geeksforgeeks.org/problems/kadane/1',
        canonicalUrl: 'https://www.geeksforgeeks.org/problems/kadane/',
        platform: 'geeksforgeeks'
      },
      {
        originalUrl: 'https://leetcode.com/problems/word-search/solutions/123',
        canonicalUrl: 'https://leetcode.com/problems/word-search/',
        platform: 'leetcode'
      }
    ])
  })

  it('strips trailing punctuation introduced by prose and markdown', () => {
    const text = [
      'Try this: https://leetcode.com/problems/two-sum/.',
      'Or (https://leetcode.com/problems/word-search/)!',
      'Also <https://www.geeksforgeeks.org/problems/kadane/1>,',
      'And **https://leetcode.com/problems/climbing-stairs/**;',
      'End: "https://leetcode.com/problems/valid-parentheses/"'
    ].join('\n')

    const links = extractExplicitProblemLinks(text)
    expect(links.map((link) => link.canonicalUrl)).toEqual([
      'https://leetcode.com/problems/two-sum/',
      'https://leetcode.com/problems/word-search/',
      'https://www.geeksforgeeks.org/problems/kadane/',
      'https://leetcode.com/problems/climbing-stairs/',
      'https://leetcode.com/problems/valid-parentheses/'
    ])
    expect(links[0].originalUrl).toBe('https://leetcode.com/problems/two-sum/')
  })

  it('excludes generic pages, profiles, contests, discussions, social, and unknown sites', () => {
    const text = [
      'https://leetcode.com/',
      'https://leetcode.com/problemset/all/?page=2',
      'https://leetcode.com/u/someuser/',
      'https://leetcode.com/contest/weekly-contest-400/',
      'https://leetcode.com/discuss/interview-question/123',
      'https://leetcode.com/studyplan/top-interview-150/',
      'https://www.geeksforgeeks.org/',
      'https://www.geeksforgeeks.org/courses/dsa/',
      'https://www.naukri.com/code360/profile/abc',
      'https://www.naukri.com/code360/contests/weekly-1',
      'https://github.com/example/repo',
      'https://twitter.com/example',
      'https://bit.ly/abc123',
      'https://example.org/notes',
      'https://www.udemy.com/course/dsa'
    ].join('\n')

    expect(extractExplicitProblemLinks(text)).toEqual([])
  })

  it('rejects deceptive platform hostnames and unsafe URLs', () => {
    const text = [
      'https://leetcode.com.evil.example/problems/two-sum/',
      'https://www.geeksforgeeks.org.evil.example/problems/two-sum/1',
      'https://evil-leetcode.com/problems/two-sum/',
      'https://www.naukri.com.evil.example/code360/problems/two-sum_673154',
      'javascript:alert(1)',
      'file:///C:/notes.txt'
    ].join('\n')

    expect(extractExplicitProblemLinks(text)).toEqual([])
  })

  it('does not fabricate links from text or empty input', () => {
    expect(extractExplicitProblemLinks(null)).toEqual([])
    expect(extractExplicitProblemLinks(undefined)).toEqual([])
    expect(extractExplicitProblemLinks('')).toEqual([])
    expect(
      extractExplicitProblemLinks('Solve LeetCode Two Sum: https://leetcode.com/problems/')
    ).toEqual([])
    expect(extractExplicitProblemLinks('Today we solve Two Sum and Word Search.')).toEqual([])
  })
})
