import { describe, expect, it } from 'vitest'
import {
  applyNewDrafts,
  applyReadyEntries,
  applyReliableMatches,
  autoDecision,
  buildConfirmDecisions,
  canAutoCreate,
  defaultDecision,
  entryKey,
  filterPreviewEntries,
  findNextAttentionKey,
  initialDecisions,
  isSharedReferenceEntry,
  needsReview,
  remapDecisions,
  skipAllAvailable,
  skipUndecided,
  skipUnresolved,
  suggestEntryTitle,
  summarizeDecisions,
  type DecisionsMap
} from '../src/renderer/src/lib/import-review'
import type { ImportPreview, ImportPreviewEntry } from '../src/shared/types/import'

const EXISTING = {
  id: 'problem-1',
  title: 'Two Sum',
  platform: 'leetcode' as const,
  difficulty: 'easy' as const,
  problemUrl: 'https://leetcode.com/problems/two-sum/',
  isSolved: false,
  solvedAt: null,
  categories: []
}

const LEETCODE_LINK = {
  originalUrl: 'https://leetcode.com/problems/find-kth-bit-in-nth-binary-string/',
  canonicalUrl: 'https://leetcode.com/problems/find-kth-bit-in-nth-binary-string/',
  platform: 'leetcode' as const
}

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
    savePlaylist: true,
    importProblems: true,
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

  it('prepares suggestions in priority order: existing title, slug title, then original video title', () => {
    expect(suggestEntryTitle(makeEntry({ existingProblem: EXISTING }))).toEqual({
      title: 'Two Sum',
      source: 'existing'
    })
    expect(
      suggestEntryTitle(
        makeEntry({
          resolutionStatus: 'explicit_reference',
          explicitProblemLinks: [LEETCODE_LINK],
          originalTitle: 'Find Kth Bit | Recursion | Leetcode'
        })
      )
    ).toEqual({ title: 'Find Kth Bit in Nth Binary String', source: 'slug' })
    expect(
      suggestEntryTitle(
        makeEntry({
          resolutionStatus: 'unresolved',
          originalTitle: 'Construct String | Stack | Leetcode'
        })
      )
    ).toEqual({ title: 'Construct String | Stack | Leetcode', source: 'youtube' })
    expect(suggestEntryTitle(makeEntry({ originalTitle: null }))).toEqual({
      title: '',
      source: 'none'
    })
  })

  it('automatically selects reliable matches and ready single-reference drafts', () => {
    const matched = makeEntry({ playlistItemId: 'item-match', existingProblem: EXISTING })
    const newDraft = makeEntry({
      entryId: '00000000-0000-4000-8000-000000000002',
      playlistItemId: 'item-new',
      videoId: 'video000002',
      resolutionStatus: 'explicit_reference',
      explicitProblemLinks: [LEETCODE_LINK]
    })
    const unresolved = makeEntry({
      entryId: '00000000-0000-4000-8000-000000000003',
      playlistItemId: 'item-unresolved',
      videoId: 'video000003',
      resolutionStatus: 'unresolved'
    })
    const unavailable = makeEntry({
      entryId: '00000000-0000-4000-8000-000000000004',
      playlistItemId: 'item-unavailable',
      videoId: null,
      availability: 'unavailable',
      resolutionStatus: 'unavailable'
    })

    expect(autoDecision(matched)).toEqual({ action: 'use_existing', problemId: 'problem-1' })
    expect(canAutoCreate(newDraft)).toBe(true)
    expect(autoDecision(newDraft)).toEqual({
      action: 'create_problem',
      draft: {
        title: 'Find Kth Bit in Nth Binary String',
        platform: 'leetcode',
        platformProblemId: '',
        problemUrl: LEETCODE_LINK.canonicalUrl,
        difficulty: ''
      }
    })
    expect(autoDecision(unresolved)).toEqual({ action: 'undecided' })
    expect(autoDecision(unavailable)).toEqual({ action: 'skip' })

    const decisions = initialDecisions(makePreview([matched, newDraft, unresolved, unavailable]))
    expect(decisions['item-match']).toEqual({ action: 'use_existing', problemId: 'problem-1' })
    expect(decisions['item-new']).toMatchObject({ action: 'create_problem' })
    expect(decisions['item-unresolved']).toEqual({ action: 'undecided' })
    expect(decisions['item-unavailable']).toEqual({ action: 'skip' })
  })

  it('requires manual review for shared problem references from distinct videos', () => {
    const sharedEntry = makeEntry({
      entryId: '00000000-0000-4000-8000-000000000001',
      playlistItemId: 'item-a',
      videoId: 'video00000a',
      resolutionStatus: 'explicit_reference',
      explicitProblemLinks: [LEETCODE_LINK],
      sharedReferences: [
        { canonicalUrl: LEETCODE_LINK.canonicalUrl, videoIds: ['video00000a', 'video00000b'] }
      ]
    })
    const resolvedShared = makeEntry({
      entryId: '00000000-0000-4000-8000-000000000002',
      playlistItemId: 'item-b',
      videoId: 'video00000b',
      resolutionStatus: 'existing_problem',
      existingProblem: EXISTING,
      sharedReferences: [
        { canonicalUrl: EXISTING.problemUrl, videoIds: ['video00000a', 'video00000b'] }
      ]
    })

    expect(isSharedReferenceEntry(sharedEntry)).toBe(true)
    expect(needsReview(sharedEntry)).toBe(true)
    expect(canAutoCreate(sharedEntry)).toBe(false)
    expect(autoDecision(sharedEntry)).toEqual({ action: 'undecided' })
    // A shared reference to an existing problem is still highlighted but safe to preselect.
    expect(needsReview(resolvedShared)).toBe(false)
    expect(autoDecision(resolvedShared)).toEqual({
      action: 'use_existing',
      problemId: EXISTING.id
    })
  })

  it('applies bulk ready actions only to undecided entries and keeps manual decisions', () => {
    const matched = makeEntry({
      playlistItemId: 'item-match',
      existingProblem: EXISTING,
      resolutionStatus: 'existing_problem'
    })
    const newDraft = makeEntry({
      entryId: '00000000-0000-4000-8000-000000000002',
      playlistItemId: 'item-new',
      videoId: 'video000002',
      resolutionStatus: 'explicit_reference',
      explicitProblemLinks: [LEETCODE_LINK]
    })
    const unresolved = makeEntry({
      entryId: '00000000-0000-4000-8000-000000000003',
      playlistItemId: 'item-unresolved',
      videoId: 'video000003',
      resolutionStatus: 'unresolved'
    })
    const preview = makePreview([matched, newDraft, unresolved])
    const base: DecisionsMap = {
      'item-match': { action: 'undecided' },
      'item-new': { action: 'undecided' },
      'item-unresolved': { action: 'skip' }
    }

    const onlyMatches = applyReliableMatches(preview, base)
    expect(onlyMatches['item-match']).toEqual({ action: 'use_existing', problemId: 'problem-1' })
    expect(onlyMatches['item-new']).toEqual({ action: 'undecided' })
    expect(onlyMatches['item-unresolved']).toEqual({ action: 'skip' })

    const onlyDrafts = applyNewDrafts(preview, base)
    expect(onlyDrafts['item-match']).toEqual({ action: 'undecided' })
    expect(onlyDrafts['item-new']).toMatchObject({ action: 'create_problem' })

    const ready = applyReadyEntries(preview, base)
    expect(ready['item-match']).toMatchObject({ action: 'use_existing' })
    expect(ready['item-new']).toMatchObject({ action: 'create_problem' })
    expect(ready['item-unresolved']).toEqual({ action: 'skip' })

    const manual: DecisionsMap = {
      'item-match': { action: 'skip' },
      'item-new': { action: 'skip' },
      'item-unresolved': { action: 'undecided' }
    }
    const afterManual = applyReadyEntries(preview, manual)
    expect(afterManual['item-match']).toEqual({ action: 'skip' })
    expect(afterManual['item-new']).toEqual({ action: 'skip' })
    expect(afterManual['item-unresolved']).toEqual({ action: 'undecided' })

    const skippedUnresolved = skipUnresolved(preview, ready)
    expect(skippedUnresolved['item-unresolved']).toEqual({ action: 'skip' })
    expect(skippedUnresolved['item-new']).toMatchObject({ action: 'create_problem' })

    const allSkipped = skipAllAvailable(preview, ready)
    expect(Object.values(allSkipped).every((state) => state.action === 'skip')).toBe(true)
  })

  it('summarizes selections, skips, undecided entries, and missing details', () => {
    const entries = [
      makeEntry({
        entryId: '00000000-0000-4000-8000-000000000001',
        playlistItemId: 'item-1',
        existingProblem: EXISTING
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
    expect(summarizeDecisions(preview, decisions).reliableUndecidedEntries).toBe(0)
    expect(summarizeDecisions(preview, decisions).undecidedAvailableEntries).toBe(2)
    expect(summarizeDecisions(preview, decisions).selectedEntries).toBe(1)

    decisions = {
      ...decisions,
      'item-2': {
        action: 'create_problem',
        draft: {
          title: '  ',
          platform: 'leetcode',
          platformProblemId: '',
          problemUrl: 'https://leetcode.com/problems/x/',
          difficulty: 'medium'
        }
      },
      'item-3': { action: 'skip' }
    }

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
        existingProblem: EXISTING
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
      videoId: 'video00000a',
      existingProblem: EXISTING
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

    const replaced = makePreview([
      makeEntry({
        entryId: 'fresh-a',
        playlistItemId: 'item-a',
        videoId: 'video00000a',
        existingProblem: EXISTING
      }),
      makeEntry({
        entryId: 'fresh-c',
        playlistItemId: 'item-c',
        videoId: 'video00000c',
        existingProblem: EXISTING
      })
    ])
    const fresh = remapDecisions({}, replaced)
    expect(fresh['item-a']).toEqual({ action: 'use_existing', problemId: 'problem-1' })
    expect(fresh['item-c']).toEqual({ action: 'use_existing', problemId: 'problem-1' })
  })

  it('filters entries by status, needs review, and search text', () => {
    const entries = [
      makeEntry({
        playlistItemId: 'item-1',
        originalTitle: 'K-th Character',
        resolutionStatus: 'conflict'
      }),
      makeEntry({
        playlistItemId: 'item-2',
        videoId: 'video000002',
        originalTitle: 'Binary String',
        resolutionStatus: 'explicit_reference',
        explicitProblemLinks: [LEETCODE_LINK]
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
    expect(filterPreviewEntries(entries, '', 'needs_review').map(entryKey)).toEqual(['item-1'])
    expect(filterPreviewEntries(entries, 'binary', 'all').map(entryKey)).toEqual(['item-2'])
    // Search also matches the prepared slug title.
    expect(filterPreviewEntries(entries, 'find-kth-bit', 'all').map(entryKey)).toEqual(['item-2'])
    expect(filterPreviewEntries(entries, 'nothing', 'all')).toHaveLength(0)
    expect(filterPreviewEntries(entries, '', 'explicit_reference').map(entryKey)).toEqual([
      'item-2'
    ])
  })

  it('finds the next entry that needs attention in order', () => {
    const entries = [
      makeEntry({
        playlistItemId: 'item-1',
        existingProblem: EXISTING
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
    let decisions = initialDecisions(preview)
    expect(findNextAttentionKey(entries, decisions, null)).toBe('item-2')
    expect(findNextAttentionKey(entries, decisions, 'item-2')).toBe('item-3')
    decisions = { ...decisions, 'item-2': { action: 'skip' } }
    expect(findNextAttentionKey(entries, decisions, null)).toBe('item-3')
    decisions = { ...decisions, 'item-3': { action: 'skip' } }
    expect(findNextAttentionKey(entries, decisions, null)).toBeNull()
  })

  it('keeps skipUndecided limited to undecided entries', () => {
    const matched = makeEntry({ playlistItemId: 'item-match', existingProblem: EXISTING })
    const unresolved = makeEntry({
      entryId: '00000000-0000-4000-8000-000000000002',
      playlistItemId: 'item-unresolved',
      videoId: 'video000002',
      resolutionStatus: 'unresolved'
    })
    const preview = makePreview([matched, unresolved])
    const decisions = skipUndecided(preview, initialDecisions(preview))
    expect(decisions['item-match']).toMatchObject({ action: 'use_existing' })
    expect(decisions['item-unresolved']).toEqual({ action: 'skip' })
  })
})
