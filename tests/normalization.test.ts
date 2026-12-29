import { describe, expect, it } from 'vitest'
import {
  extractYouTubeVideoId,
  normalizeProblemUrl,
  normalizeTitle,
  normalizeTutorialUrl
} from '../src/main/utils/normalization'

describe('normalizeTitle', () => {
  it('trims, lowercases, and collapses whitespace', () => {
    expect(normalizeTitle('  Word   Search  ')).toBe('word search')
    expect(normalizeTitle('Two\tSum\nProblem')).toBe('two sum problem')
  })

  it('normalizes conservative punctuation', () => {
    expect(normalizeTitle('Two Sum!')).toBe('two sum')
    expect(normalizeTitle('What’s the “Best” — Path?')).toBe('what\'s the "best" - path')
    expect(normalizeTitle('  .Two Sum. ')).toBe('two sum')
  })

  it('keeps meaningful characters', () => {
    expect(normalizeTitle('Longest Substring Without Repeating Characters')).toBe(
      'longest substring without repeating characters'
    )
    expect(normalizeTitle('3Sum')).toBe('3sum')
    expect(normalizeTitle('C++ Basics')).toBe('c++ basics')
  })
})

describe('normalizeProblemUrl', () => {
  it('maps equivalent LeetCode problem URLs to one canonical URL', () => {
    const variants = [
      'https://leetcode.com/problems/two-sum/',
      'https://leetcode.com/problems/two-sum/description/',
      'https://www.leetcode.com/problems/two-sum/solutions/123/',
      'https://leetcode.com/problems/Two-Sum/?envType=study-plan&envId=top-interview-150'
    ]
    for (const variant of variants) {
      expect(normalizeProblemUrl(variant)).toEqual({
        url: 'https://leetcode.com/problems/two-sum/',
        platform: 'leetcode',
        slug: 'two-sum',
        platformProblemId: null
      })
    }
  })

  it('keeps non-problem LeetCode pages as URLs without a slug', () => {
    expect(normalizeProblemUrl('https://leetcode.com/problemset/all/?page=2')).toEqual({
      url: 'https://leetcode.com/problemset/all/?page=2',
      platform: 'leetcode',
      slug: null,
      platformProblemId: null
    })
  })

  it('normalizes GeeksforGeeks problem URLs', () => {
    expect(
      normalizeProblemUrl('https://www.geeksforgeeks.org/problems/two-sum/1?utm_source=x')
    ).toEqual({
      url: 'https://www.geeksforgeeks.org/problems/two-sum/',
      platform: 'geeksforgeeks',
      slug: 'two-sum',
      platformProblemId: null
    })
    expect(
      normalizeProblemUrl('https://practice.geeksforgeeks.org/problems/kadanes-algorithm-1587115620/1')
    ).toEqual({
      url: 'https://www.geeksforgeeks.org/problems/kadanes-algorithm-1587115620/',
      platform: 'geeksforgeeks',
      slug: 'kadanes-algorithm-1587115620',
      platformProblemId: null
    })
  })

  it('extracts slug and numeric identifier from Code360 URLs', () => {
    expect(
      normalizeProblemUrl('https://www.naukri.com/code360/problems/two-sum_673154?campaign=x')
    ).toEqual({
      url: 'https://www.naukri.com/code360/problems/two-sum_673154',
      platform: 'code360',
      slug: 'two-sum',
      platformProblemId: '673154'
    })
    expect(
      normalizeProblemUrl('https://www.codingninjas.com/codestudio/problems/find-duplicate_1112350')
    ).toEqual({
      url: 'https://www.naukri.com/code360/problems/find-duplicate_1112350',
      platform: 'code360',
      slug: 'find-duplicate',
      platformProblemId: '1112350'
    })
  })

  it('preserves path, query, and fragment for unknown platforms', () => {
    expect(
      normalizeProblemUrl('https://example.org/track/path?list=abc&page=2#notes')
    ).toEqual({
      url: 'https://example.org/track/path?list=abc&page=2#notes',
      platform: 'other',
      slug: null,
      platformProblemId: null
    })
  })

  it('rejects invalid URLs and unsafe schemes', () => {
    expect(normalizeProblemUrl('not a url')).toBeNull()
    expect(normalizeProblemUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeProblemUrl('file:///C:/Windows/win.ini')).toBeNull()
    expect(normalizeProblemUrl('')).toBeNull()
  })
})

describe('tutorial URL normalization', () => {
  const canonical = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'

  it('extracts YouTube video IDs from common URL forms', () => {
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s')).toBe(
      'dQw4w9WgXcQ'
    )
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ'
    )
    expect(extractYouTubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ'
    )
    expect(extractYouTubeVideoId('https://www.youtube.com/playlist?list=PL123')).toBeNull()
    expect(extractYouTubeVideoId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull()
  })

  it('maps equivalent YouTube URLs to one canonical URL', () => {
    const variants = [
      'https://youtu.be/dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=share',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/live/dQw4w9WgXcQ',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    ]
    for (const variant of variants) {
      expect(normalizeTutorialUrl(variant)).toEqual({
        url: canonical,
        youtubeVideoId: 'dQw4w9WgXcQ'
      })
    }
  })

  it('preserves other tutorial URLs and rejects unsafe schemes', () => {
    expect(normalizeTutorialUrl('https://example.org/video?id=9#part2')).toEqual({
      url: 'https://example.org/video?id=9#part2',
      youtubeVideoId: null
    })
    expect(normalizeTutorialUrl('https://www.youtube.com/playlist?list=PL123')).toEqual({
      url: 'https://www.youtube.com/playlist?list=PL123',
      youtubeVideoId: null
    })
    expect(normalizeTutorialUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeTutorialUrl('file:///tmp/video.mp4')).toBeNull()
  })
})
