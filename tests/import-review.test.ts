import { describe, expect, it } from 'vitest'
import {
  applyReliableMatches,
  buildConfirmDecisions,
  defaultDecision,
  entryKey,
  filterPreviewEntries,
  findNextAttentionKey,
  initialDecisions,
  remapDecisions,
  skipUndecided,
  summarizeDecisions,
  type DecisionsMap
} from '../src/renderer/src/lib/import-review'
import type { ImportPreview, ImportPreviewEntry } from '../src/shared/types/import'

function makeEntry(overrides: Partial<ImportPreviewEntry> = {}): ImportPreviewEntry {
  return {
    entryId: overrides.entryId ?? '00000000-0000-4000-8000-000000000001',
    playlistItemId: 'item-1',
    videoId: 'video000001',
    videoUrl: 'https://www.youtube.com/watch?v=video000001',
    originalTitle: 'Two Sum Tutorial',
    position: 0,
    availability: 'available',
    unavailableReason: null,
    resolutionStatus: 'existing_problem',
    explicitProblemLinks: [],
    ...overrides
  }
}

function makePreview(entries: ImportPreviewEntry[]): ImportPreview {
  return {
    previewId: '00000000-0000-4000-8000-000000000099',
    mode: 'import',
    categoryId: '00000000-0000-4000-8000-000000000098',
    playlist: {
      id: null,
      youtubePlaylistId: 'PLtest',
      playlistUrl: 'https://www.youtube.com/playlist?list=PLtest',
      title: 'Test Playlist'
    },
    fetchedAt: '2026-12-29T10:00:00.000Z',
    expiresAt: '2026-12-29T10:15:00.000Z',
    isComplete: true,
    incompleteReason: null,
    canConfirm: true,
    entries,
    removedSources: []
  }
}

describe('import review helpers', () => {
  it('defaults unavailable entries to skip and available entries to undecided', () => {
    const available = makeEntry()
    const unavailable = makeEntry({
      entryId: '00000000-0000-4000-8000-000000000002',
      playlistItemId: 'item-2',
      videoId: null,
      availability: 'unavailable',
      resolutionStatus: 'unavailable'
    })
    expect(defaultDecision(available)).toEqual({ action: 'undecided' })
    expect(defaultDecision(unavailable)).toEqual({ action: 'skip' })
    const decisions = initialDecisions(makePreview([available, unavailable]))
    expect(decisions['item-1']).toEqual({ action: 'undecided' })
    expect(decisions['item-2']).toEqual({ action: 'skip' })
  })

  it('applies reliable existing matches only to undecided entries and skips the rest', () => {
    const entry = makeEntry({
      existingProblem: {
        id: '00000000-0000-4000-8000-000000000010',
        title: 'Two Sum',
        platform: 'leetcode',
        difficulty: 'easy',
        problemUrl: 'https://leetcode.com/problems/two-sum/',
        isSolved: false,
        solvedAt: null,
        categories: []
      }
    })
    const preview = makePreview([entry])
    const applied = applyReliableMatches(preview, initialDecisions(preview))
    expect(applied['item-1']).toEqual({
      action: 'use_existing',
      problemId: '00000000-0000-4000-8000-000000000010'
    })

    const skipped: DecisionsMap = { 'item-1': { action: 'skip' } }
    expect(applyReliableMatches(preview, skipped)['item-1']).toEqual({ action: 'skip' })
    expect(skipUndecided(preview, initialDecisions(preview))['item-1']).toEqual({
      action: 'skip'
    })
  })

  it('summarizes selections, skips, undecided entries, and missing details', () => {
    const entries = [
      makeEntry({
        entryId: '00000000-0000-4000-8000-000000000001',
        playlistItemId: 'item-1',
        existingProblem: {
          id: 'problem-1',
          title: 'Two Sum',
          platform: 'leetcode',
          difficulty: 'easy',
          problemUrl: null,
          isSolved: false,
          solvedAt: null,
          categories: []
        }
      }),
      makeEntry({
        entryId: '00000000-0000-4000-8000-000000000002',
        playlistItemId: 'item-2',
        videoId: 'video000002',
        resolutionStatus: 'explicit_reference'
      }),
      makeEntry({
        entryId: '00000000-0000-4000-8000-000000000003',
        playlistItemId: 'item-3',
        videoId: 'video000003',
        resolutionStatus: 'ambiguous'
      }),
      makeEntry({
        entryId: '00000000-0000-4000-8000-000000000004',
        playlistItemId: 'item-4',
        videoId: null,
        availability: 'unavailable',
        resolutionStatus: 'unavailable'
      })
    ]
    const preview = makePreview(entries)
    let decisions = initialDecisions(preview)
    expect(summarizeDecisions(preview, decisions).reliableUndecidedEntries).toBe(1)
    expect(summarizeDecisions(preview, decisions).undecidedAvailableEntries).toBe(3)

    decisions = applyReliableMatches(preview, decisions)
    decisions['item-2'] = {
      action: 'create_problem',
      draft: {
        title: '  ',
        platform: 'leetcode',
        platformProblemId: '',
        problemUrl: 'https://leetcode.com/problems/x/',
        difficulty: 'medium'
      }
    }
    decisions['item-3'] = { action: 'skip' }

    const summary = summarizeDecisions(preview, decisions)
    expect(summary).toMatchObject({
      totalEntries: 4,
      selectedEntries: 2,
      useExistingEntries: 1,
      createEntries: 1,
      uniqueExistingProblems: 1,
      skippedEntries: 2,
      explicitlySkippedEntries: 1,
      undecidedEntries: 0,
      unavailableEntries: 1,
      missingDetailsEntries: 1
    })
  })

  it('builds confirmation decisions, omits undecided entries, and forces unavailable skips', () => {
    const entries = [
      makeEntry({
        entryId: '00000000-0000-4000-8000-000000000001',
        playlistItemId: 'item-1',
        existingProblem: {
          id: 'problem-1',
          title: 'Two Sum',
          platform: 'leetcode',
          difficulty: 'easy',
          problemUrl: null,
          isSolved: false,
          solvedAt: null,
          categories: []
        }
      }),
      makeEntry({
        entryId: '00000000-0000-4000-8000-000000000002',
        playlistItemId: 'item-2',
        videoId: 'video000002',
        resolutionStatus: 'explicit_reference'
      }),
      makeEntry({
        entryId: '00000000-0000-4000-8000-000000000003',
        playlistItemId: 'item-3',
        videoId: 'video000003',
        resolutionStatus: 'unresolved'
      }),
      makeEntry({
        entryId: '00000000-0000-4000-8000-000000000004',
        playlistItemId: 'item-4',
        videoId: null,
        availability: 'unavailable',
        resolutionStatus: 'unavailable'
      })
    ]
    const preview = makePreview(entries)
    const decisions = initialDecisions(preview)
    decisions['item-1'] = { action: 'use_existing', problemId: 'problem-1' }
    decisions['item-2'] = {
      action: 'create_problem',
      draft: {
        title: '  New Problem  ',
        platform: 'leetcode',
        platformProblemId: '  ',
        problemUrl: ' https://leetcode.com/problems/new/ ',
        difficulty: 'hard'
      }
    }
    decisions['item-4'] = { action: 'undecided' }

    const payload = buildConfirmDecisions(preview, decisions)
    expect(payload).toEqual([
      { entryId: entries[0].entryId, action: 'use_existing', problemId: 'problem-1' },
      {
        entryId: entries[1].entryId,
        action: 'create_problem',
        problem: {
          title: 'New Problem',
          platform: 'leetcode',
          platformProblemId: null,
          problemUrl: 'https://leetcode.com/problems/new/',
          difficulty: 'hard'
        }
      },
      { entryId: entries[3].entryId, action: 'skip' }
    ])
  })

  it('remaps decisions across fresh previews by playlist item id and preserves drafts', () => {
    const entryA = makeEntry({
      entryId: 'new-a',
      playlistItemId: 'item-a',
      videoId: 'video00000a'
    })
    const entryB = makeEntry({
      entryId: 'new-b',
      playlistItemId: 'item-b',
      videoId: 'video00000b',
      resolutionStatus: 'unresolved'
    })
    const preview = makePreview([entryA, entryB])
    const previous: DecisionsMap = {
      'item-a': {
        action: 'create_problem',
        draft: {
          title: 'My Problem',
          platform: 'code360',
          platformProblemId: '',
          problemUrl: '',
          difficulty: 'easy'
        }
      },
      'item-b': { action: 'skip' }
    }
    const remapped = remapDecisions(previous, preview)
    expect(remapped['item-a']).toEqual(previous['item-a'])
    expect(remapped['item-b']).toEqual({ action: 'skip' })

    const removed = makePreview([
      makeEntry({
        entryId: 'fresh',
        playlistItemId: 'item-c',
        videoId: 'video00000c'
      })
    ])
    expect(remapDecisions(previous, removed)['item-c']).toEqual({ action: 'undecided' })
  })

  it('filters entries by status, needs review, and search text', () => {
    const entries = [
      makeEntry({ playlistItemId: 'item-1', originalTitle: 'K-th Character', resolutionStatus: 'conflict' }),
      makeEntry({
        playlistItemId: 'item-2',
        videoId: 'video000002',
        originalTitle: 'Binary String',
        resolutionStatus: 'explicit_reference',
        explicitProblemLinks: [
          {
            originalUrl: 'https://leetcode.com/problems/find-kth-bit/',
            canonicalUrl: 'https://leetcode.com/problems/find-kth-bit/',
            platform: 'leetcode'
          }
        ]
      }),
      makeEntry({
        playlistItemId: 'item-3',
        videoId: 'video000003',
        originalTitle: 'Unrelated',
        resolutionStatus: 'unavailable',
        availability: 'unavailable'
      })
    ]
    expect(filterPreviewEntries(entries, '', 'all')).toHaveLength(3)
    expect(filterPreviewEntries(entries, '', 'needs_review').map(entryKey)).toEqual([
      'item-1',
      'item-2'
    ])
    expect(filterPreviewEntries(entries, 'binary', 'all').map(entryKey)).toEqual(['item-2'])
    expect(filterPreviewEntries(entries, 'kth-bit', 'all').map(entryKey)).toEqual(['item-2'])
    expect(filterPreviewEntries(entries, 'nothing', 'all')).toHaveLength(0)
  })

  it('finds the next entry that needs attention in order', () => {
    const entries = [
      makeEntry({
        playlistItemId: 'item-1',
        existingProblem: {
          id: 'problem-1',
          title: 'Matched',
          platform: 'leetcode',
          difficulty: null,
          problemUrl: null,
          isSolved: false,
          solvedAt: null,
          categories: []
        }
      }),
      makeEntry({
        playlistItemId: 'item-2',
        videoId: 'video000002',
        resolutionStatus: 'conflict'
      }),
      makeEntry({
        playlistItemId: 'item-3',
        videoId: 'video000003',
        resolutionStatus: 'ambiguous'
      })
    ]
    const preview = makePreview(entries)
    let decisions = applyReliableMatches(preview, initialDecisions(preview))
    expect(findNextAttentionKey(entries, decisions, null)).toBe('item-2')
    expect(findNextAttentionKey(entries, decisions, 'item-2')).toBe('item-3')
    decisions = { ...decisions, 'item-2': { action: 'skip' } }
    expect(findNextAttentionKey(entries, decisions, null)).toBe('item-3')
    decisions = { ...decisions, 'item-3': { action: 'skip' } }
    expect(findNextAttentionKey(entries, decisions, null)).toBeNull()
  })
})
