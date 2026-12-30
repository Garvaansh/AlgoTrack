import { describe, expect, it } from 'vitest'
import {
  confirmImportInputSchema,
  prepareImportInputSchema,
  prepareResyncInputSchema
} from '../src/shared/schemas/import'
import {
  playlistIdSchema,
  removePlaylistFromCategoryInputSchema
} from '../src/shared/schemas/playlist'

const ID = '550e8400-e29b-41d4-a716-446655440000'
const OTHER_ID = '550e8400-e29b-41d4-a716-446655440001'
const ENTRY_ID = '550e8400-e29b-41d4-a716-446655440002'
const ENTRY_ID_TWO = '550e8400-e29b-41d4-a716-446655440003'
const PLAYLIST_URL = 'https://www.youtube.com/playlist?list=PLExample123'

describe('playlist and import validation schemas', () => {
  it('accepts a playlist URL or a saved playlist id for preparation, but not both', () => {
    const byUrl = prepareImportInputSchema.parse({ categoryId: ID, playlistUrl: PLAYLIST_URL })
    expect(byUrl).toMatchObject({
      categoryId: ID,
      playlistUrl: PLAYLIST_URL,
      savePlaylist: true,
      importProblems: true
    })
    expect(byUrl.playlistId).toBeUndefined()

    const byId = prepareImportInputSchema.parse({ categoryId: ID, playlistId: OTHER_ID })
    expect(byId.categoryId).toBe(ID)
    expect(byId.playlistId).toBe(OTHER_ID)

    // Explicit destinations separate playlist tracking from problem import.
    const playlistOnly = prepareImportInputSchema.parse({
      playlistUrl: PLAYLIST_URL,
      savePlaylist: true,
      importProblems: false
    })
    expect(playlistOnly).toMatchObject({
      savePlaylist: true,
      importProblems: false
    })
    expect(playlistOnly.categoryId).toBeUndefined()
    const problemsOnly = prepareImportInputSchema.parse({
      playlistUrl: PLAYLIST_URL,
      savePlaylist: false,
      importProblems: true
    })
    expect(problemsOnly).toMatchObject({ savePlaylist: false, importProblems: true })
    expect(() =>
      prepareImportInputSchema.parse({
        playlistUrl: PLAYLIST_URL,
        savePlaylist: false,
        importProblems: false
      })
    ).toThrow(/choose a playlist/i)

    expect(() => prepareImportInputSchema.parse({ categoryId: ID })).toThrow()
    expect(() =>
      prepareImportInputSchema.parse({
        categoryId: ID,
        playlistUrl: PLAYLIST_URL,
        playlistId: OTHER_ID
      })
    ).toThrow()
    expect(() =>
      prepareImportInputSchema.parse({
        categoryId: ID,
        playlistUrl: 'https://example.com/playlist?list=X'
      })
    ).toThrow()
    expect(() =>
      prepareImportInputSchema.parse({ categoryId: 'bad', playlistUrl: PLAYLIST_URL })
    ).toThrow()
  })

  it('validates resync, playlist lookup, and playlist-category inputs', () => {
    expect(prepareResyncInputSchema.parse({ playlistId: ID, categoryId: OTHER_ID })).toEqual({
      playlistId: ID
    })
    expect(() => prepareResyncInputSchema.parse({ playlistId: 'nope' })).toThrow()
    expect(() => removePlaylistFromCategoryInputSchema.parse({ playlistId: ID })).toThrow()
    expect(() => playlistIdSchema.parse('not-a-uuid')).toThrow()
  })

  it('validates confirmation decisions and fills documented defaults', () => {
    const parsed = confirmImportInputSchema.parse({
      previewId: ID,
      decisions: [
        { entryId: ENTRY_ID, action: 'use_existing', problemId: OTHER_ID },
        {
          entryId: ENTRY_ID_TWO,
          action: 'create_problem',
          problem: { title: '  Two Sum  ', problemUrl: 'https://leetcode.com/problems/two-sum/' }
        }
      ]
    })
    expect(parsed.decisions[0]).toEqual({
      entryId: ENTRY_ID,
      action: 'use_existing',
      problemId: OTHER_ID
    })
    expect(parsed.decisions[1]).toMatchObject({
      action: 'create_problem',
      problem: {
        title: 'Two Sum',
        platform: 'unspecified',
        platformProblemId: null,
        difficulty: null
      }
    })
  })

  it('rejects duplicate, contradictory, and invalid decisions', () => {
    expect(() =>
      confirmImportInputSchema.parse({
        previewId: ID,
        decisions: [
          { entryId: ENTRY_ID, action: 'skip' },
          { entryId: ENTRY_ID, action: 'use_existing', problemId: OTHER_ID }
        ]
      })
    ).toThrow(/only one decision/i)

    expect(() =>
      confirmImportInputSchema.parse({
        previewId: ID,
        decisions: [{ entryId: ENTRY_ID, action: 'guess' }]
      })
    ).toThrow()

    expect(() =>
      confirmImportInputSchema.parse({
        previewId: ID,
        decisions: [{ entryId: ENTRY_ID, action: 'use_existing', problemId: 'bad' }]
      })
    ).toThrow()

    expect(() =>
      confirmImportInputSchema.parse({
        previewId: ID,
        decisions: [
          {
            entryId: ENTRY_ID,
            action: 'create_problem',
            problem: { title: '  ', problemUrl: 'https://leetcode.com/problems/two-sum/' }
          }
        ]
      })
    ).toThrow()

    expect(() =>
      confirmImportInputSchema.parse({
        previewId: ID,
        decisions: [
          {
            entryId: ENTRY_ID,
            action: 'create_problem',
            problem: { title: 'Two Sum', problemUrl: 'ftp://example.org/problem' }
          }
        ]
      })
    ).toThrow()

    expect(() =>
      confirmImportInputSchema.parse({
        previewId: 'bad',
        decisions: []
      })
    ).toThrow()
  })

  it('strips renderer-supplied trusted fields from decisions and problem drafts', () => {
    const parsed = confirmImportInputSchema.parse({
      previewId: ID,
      decisions: [
        {
          entryId: ENTRY_ID,
          action: 'create_problem',
          playlistId: OTHER_ID,
          videoId: 'vid00000001',
          youtubePlaylistId: 'PLInjected',
          problem: {
            title: 'Two Sum',
            platform: 'leetcode',
            problemUrl: 'https://leetcode.com/problems/two-sum/',
            categoryIds: [OTHER_ID],
            isSolved: true,
            tutorialUrl: 'https://example.org/injected',
            provenance: 'manual'
          }
        }
      ]
    })
    const decision = parsed.decisions[0]
    expect(decision).not.toHaveProperty('playlistId')
    expect(decision).not.toHaveProperty('videoId')
    expect(decision).not.toHaveProperty('youtubePlaylistId')
    expect(decision.action).toBe('create_problem')
    if (decision.action === 'create_problem') {
      expect(Object.keys(decision.problem).sort()).toEqual([
        'difficulty',
        'platform',
        'platformProblemId',
        'problemUrl',
        'title'
      ])
      expect(decision.problem).not.toHaveProperty('categoryIds')
      expect(decision.problem).not.toHaveProperty('isSolved')
      expect(decision.problem).not.toHaveProperty('tutorialUrl')
      expect(decision.problem).not.toHaveProperty('provenance')
    }
  })
})
