import { describe, expect, it } from 'vitest'
import {
  buildEmbedUrl,
  buildWatchUrl,
  isValidYouTubeVideoId,
  normalizeYouTubeVideoId,
  parseYouTubeVideoUrl
} from '../src/shared/youtube-video'
import {
  applyNewDrafts,
  autoDecision,
  canAutoCreate,
  draftFromEntry,
  suggestEntryTitle
} from '../src/renderer/src/lib/import-review'
import type { ImportPreview, ImportPreviewEntry } from '../src/shared/types/import'

const ID = 'dQw4w9WgXcQ'

describe('YouTube video identifier and URL validation', () => {
  it('accepts only 11-character YouTube video ids', () => {
    expect(isValidYouTubeVideoId(ID)).toBe(true)
    expect(isValidYouTubeVideoId('abc_-123456')).toBe(true)
    expect(isValidYouTubeVideoId('short')).toBe(false)
    expect(isValidYouTubeVideoId('dQw4w9WgXcQ!')).toBe(false)
    expect(normalizeYouTubeVideoId(`  ${ID}  `)).toBe(ID)
    expect(normalizeYouTubeVideoId('')).toBeNull()
  })

  it('parses supported YouTube URL forms and rejects unsafe ones', () => {
    expect(parseYouTubeVideoUrl(`https://www.youtube.com/watch?v=${ID}`)).toBe(ID)
    expect(parseYouTubeVideoUrl(`https://youtu.be/${ID}?t=10`)).toBe(ID)
    expect(parseYouTubeVideoUrl(`https://www.youtube.com/shorts/${ID}`)).toBe(ID)
    expect(parseYouTubeVideoUrl(`https://www.youtube.com/embed/${ID}`)).toBe(ID)
    expect(parseYouTubeVideoUrl(`https://www.youtube.com/live/${ID}`)).toBe(ID)

    expect(parseYouTubeVideoUrl('javascript:alert(1)')).toBeNull()
    expect(parseYouTubeVideoUrl(`https://evil.example/watch?v=${ID}`)).toBeNull()
    expect(parseYouTubeVideoUrl(`https://user:pass@youtube.com/watch?v=${ID}`)).toBeNull()
    expect(parseYouTubeVideoUrl(`https://www.youtube.com/playlist?list=PL123`)).toBeNull()
    expect(parseYouTubeVideoUrl(`https://www.youtube.com/watch?v=${ID}&v=${ID}`)).toBeNull()
    expect(parseYouTubeVideoUrl('not a url')).toBeNull()
  })

  it('builds a privacy-enhanced embed URL without autoplay', () => {
    const embed = buildEmbedUrl(ID)
    expect(embed).toBe(`https://www.youtube-nocookie.com/embed/${ID}?rel=0&modestbranding=1`)
    expect(embed).not.toMatch(/autoplay=1/)
    expect(buildEmbedUrl('bad')).toBeNull()
    expect(buildWatchUrl(ID)).toBe(`https://www.youtube.com/watch?v=${ID}`)
    expect(buildWatchUrl('bad')).toBeNull()
  })
})

describe('recommended link decisions in import review', () => {
  const recommended = {
    originalUrl: 'https://leetcode.com/problems/letter-combinations-of-a-phone-number/',
    canonicalUrl: 'https://leetcode.com/problems/letter-combinations-of-a-phone-number/',
    platform: 'leetcode' as const
  }
  const other = {
    originalUrl: 'https://leetcode.com/problems/binary-watch/',
    canonicalUrl: 'https://leetcode.com/problems/binary-watch/',
    platform: 'leetcode' as const
  }

  function entry(overrides: Partial<ImportPreviewEntry> = {}): ImportPreviewEntry {
    return {
      entryId: '00000000-0000-4000-8000-000000000001',
      playlistItemId: 'item-1',
      videoId: ID,
      videoUrl: `https://www.youtube.com/watch?v=${ID}`,
      originalTitle:
        'Letter Combinations of a Phone Number | INTUITIVE | Backtracking | Leetcode-17',
      position: 0,
      availability: 'available',
      unavailableReason: null,
      resolutionStatus: 'explicit_reference',
      explicitProblemLinks: [other, recommended],
      recommendedLink: recommended,
      ...overrides
    }
  }

  it('uses the recommended link for title, draft, and automatic creation', () => {
    const value = entry()
    expect(suggestEntryTitle(value)).toEqual({
      title: 'Letter Combinations of a Phone Number',
      source: 'slug'
    })
    expect(canAutoCreate(value)).toBe(true)
    expect(draftFromEntry(value)).toMatchObject({
      platform: 'leetcode',
      problemUrl: recommended.canonicalUrl
    })
    expect(autoDecision(value)).toMatchObject({
      action: 'create_problem',
      draft: { problemUrl: recommended.canonicalUrl }
    })
  })

  it('still requires review for shared references or conflicting entries', () => {
    const shared = entry({
      sharedReferences: [{ canonicalUrl: recommended.canonicalUrl, videoIds: [ID, 'vid00000002'] }]
    })
    expect(canAutoCreate(shared)).toBe(false)
    expect(autoDecision(shared)).toEqual({ action: 'undecided' })

    const conflict = entry({ resolutionStatus: 'conflict', recommendedLink: recommended })
    expect(canAutoCreate(conflict)).toBe(false)
    expect(autoDecision(conflict)).toEqual({ action: 'undecided' })

    const preview: ImportPreview = {
      previewId: '00000000-0000-4000-8000-000000000099',
      mode: 'import',
      savePlaylist: true,
      importProblems: true,
      categoryId: '00000000-0000-4000-8000-000000000098',
      playlist: {
        id: null,
        youtubePlaylistId: 'PLtest',
        playlistUrl: 'https://www.youtube.com/playlist?list=PLtest',
        title: 'Test'
      },
      fetchedAt: '2026-12-29T10:00:00.000Z',
      expiresAt: '2026-12-29T10:15:00.000Z',
      isComplete: true,
      incompleteReason: null,
      canConfirm: true,
      entries: [entry()],
      removedSources: []
    }
    const decisions = applyNewDrafts(preview, { 'item-1': { action: 'undecided' } })
    expect(decisions['item-1']).toMatchObject({
      action: 'create_problem',
      draft: { problemUrl: recommended.canonicalUrl }
    })
  })
})
