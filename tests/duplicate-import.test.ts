import { describe, expect, it } from 'vitest'
import { allAvailableProblemsAlreadyInDestination } from '../src/renderer/src/lib/import-review'
import type { ImportPreview, ImportPreviewEntry } from '../src/shared/types/import'

function entry(overrides: Partial<ImportPreviewEntry>): ImportPreviewEntry {
  return {
    entryId: 'entry-1',
    playlistItemId: 'item-1',
    videoId: 'dQw4w9WgXcQ',
    videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    originalTitle: 'Video',
    position: 0,
    availability: 'available',
    unavailableReason: null,
    resolutionStatus: 'existing_problem',
    explicitProblemLinks: [],
    existingProblem: {
      id: 'problem-1',
      title: 'Two Sum',
      platform: 'leetcode',
      difficulty: null,
      problemUrl: 'https://leetcode.com/problems/two-sum/',
      isSolved: false,
      solvedAt: null,
      categories: [{ id: 'cat-1', name: 'Arrays' }]
    },
    ...overrides
  }
}

function preview(overrides: Partial<ImportPreview>): ImportPreview {
  return {
    previewId: 'preview-1',
    mode: 'import',
    savePlaylist: false,
    importProblems: true,
    categoryId: 'cat-1',
    playlist: {
      id: null,
      youtubePlaylistId: 'PL1',
      playlistUrl: 'https://youtube.com/playlist?list=PL1',
      title: 'List'
    },
    fetchedAt: '2026-12-29T10:00:00.000Z',
    expiresAt: '2026-12-29T10:15:00.000Z',
    isComplete: true,
    incompleteReason: null,
    canConfirm: true,
    entries: [entry({})],
    removedSources: [],
    ...overrides
  }
}

describe('duplicate import detection', () => {
  it('detects when every available problem already exists in the target category', () => {
    expect(allAvailableProblemsAlreadyInDestination(preview({}))).toBe(true)
  })

  it('is false when a problem is not in the target category', () => {
    const entries = [
      entry({
        existingProblem: {
          ...entry({}).existingProblem!,
          categories: [{ id: 'cat-2', name: 'Graphs' }]
        }
      })
    ]
    expect(allAvailableProblemsAlreadyInDestination(preview({ entries }))).toBe(false)
  })

  it('is false when a new problem will be created', () => {
    const entries = [entry({ resolutionStatus: 'explicit_reference', existingProblem: undefined })]
    expect(allAvailableProblemsAlreadyInDestination(preview({ entries }))).toBe(false)
  })

  it('is false for playlist-only imports', () => {
    expect(
      allAvailableProblemsAlreadyInDestination(
        preview({ importProblems: false, savePlaylist: true })
      )
    ).toBe(false)
  })
})
