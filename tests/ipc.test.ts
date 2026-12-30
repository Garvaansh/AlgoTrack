import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  handlers,
  openExternal,
  clipboardWrite,
  youtubeService,
  youtubeConnection,
  playlistsService,
  preferencesService,
  importsService,
  practiceService
} = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>(),
  openExternal: vi.fn(),
  clipboardWrite: vi.fn(),
  youtubeService: {
    getYouTubeConfigurationStatus: vi.fn(),
    parsePlaylistUrl: vi.fn(),
    fetchPlaylist: vi.fn()
  },
  youtubeConnection: { testYouTubeConnection: vi.fn() },
  playlistsService: {
    listPlaylists: vi.fn(),
    getPlaylist: vi.fn(),
    getPlaylistDetail: vi.fn(),
    setPlaylistEntryWatched: vi.fn(),
    listCategoryPlaylists: vi.fn(),
    removePlaylistFromCategory: vi.fn(),
    deletePlaylistLocalData: vi.fn()
  },
  preferencesService: {
    getPreferences: vi.fn(),
    setEmbeddedPlayback: vi.fn()
  },
  importsService: {
    prepareImport: vi.fn(),
    confirmImport: vi.fn(),
    cancelImportPreview: vi.fn(),
    preparePlaylistResync: vi.fn()
  },
  practiceService: {
    recordAttempt: vi.fn(),
    getResumeContext: vi.fn(),
    getNextPending: vi.fn()
  }
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (
      channel: string,
      handler: (event: unknown, ...args: unknown[]) => Promise<unknown>
    ) => {
      handlers.set(channel, handler)
    }
  },
  app: { getVersion: () => '0.1.0' },
  clipboard: { writeText: (...args: unknown[]) => clipboardWrite(...args) },
  shell: { openExternal: (...args: unknown[]) => openExternal(...args) }
}))

vi.mock('../src/main/services/youtube/playlists', () => youtubeService)
vi.mock('../src/main/services/youtube/connection', () => youtubeConnection)
vi.mock('../src/main/services/playlists', () => playlistsService)
vi.mock('../src/main/services/preferences', () => preferencesService)
vi.mock('../src/main/services/imports', () => importsService)
vi.mock('../src/main/services/practice', () => practiceService)

import { registerIpcHandlers } from '../src/main/ipc'
import { AppError } from '../src/main/errors'
import { IPC_CHANNELS, type IpcResult } from '../src/shared/ipc'
import { parseYouTubePlaylistUrl } from '../src/shared/youtube'

const ID = '550e8400-e29b-41d4-a716-446655440000'
const trustedEvent = { senderFrame: { url: 'file:///app/out/renderer/index.html' } }
const untrustedEvent = { senderFrame: { url: 'https://evil.example/' } }

function invoke(channel: string, ...args: unknown[]): Promise<IpcResult<unknown>> {
  const handler = handlers.get(channel)
  if (!handler) throw new Error(`No handler registered for ${channel}`)
  return handler(trustedEvent, ...args) as Promise<IpcResult<unknown>>
}

describe('IPC handlers', () => {
  beforeAll(() => {
    registerIpcHandlers()
  })

  beforeEach(() => {
    openExternal.mockClear()
    clipboardWrite.mockClear()
  })

  it('registers all expected channels', () => {
    for (const channel of Object.values(IPC_CHANNELS)) {
      expect(handlers.has(channel)).toBe(true)
    }
  })

  it('rejects untrusted senders before validation or service calls', async () => {
    const handler = handlers.get(IPC_CHANNELS.categoriesCreate)
    const result = (await handler?.(untrustedEvent, { name: 'Graphs' })) as IpcResult<unknown>
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('FORBIDDEN')
  })

  it('returns app version for the existing channel', async () => {
    await expect(invoke(IPC_CHANNELS.getAppVersion)).resolves.toEqual({
      ok: true,
      data: '0.1.0'
    })
  })

  it('returns structured validation errors without touching the database', async () => {
    const cases: Array<[string, unknown[]]> = [
      [IPC_CHANNELS.categoriesCreate, [{ name: '   ' }]],
      [IPC_CHANNELS.categoriesGet, ['not-a-uuid']],
      [IPC_CHANNELS.problemsCreate, [{}]],
      [IPC_CHANNELS.problemsCreate, [{ title: 'X', platform: 'hackerrank' }]],
      [IPC_CHANNELS.problemsCreate, [{ title: 'X', problemUrl: 'javascript:alert(1)' }]],
      [IPC_CHANNELS.problemsList, [{ status: 'maybe' }]],
      [IPC_CHANNELS.problemsSetSolved, [{ id: ID, isSolved: 'yes' }]],
      [IPC_CHANNELS.problemsSetCategories, [{ problemId: ID, categoryIds: [ID, ID] }]],
      [IPC_CHANNELS.problemSourcesCreate, [{ problemId: ID, videoUrl: 'not a url' }]],
      [IPC_CHANNELS.categoriesDeletePreview, ['not-a-uuid']],
      [IPC_CHANNELS.categoriesDelete, [{ id: 'not-a-uuid', deleteProblems: true }]],
      [IPC_CHANNELS.playlistsGetDetail, ['not-a-uuid']],
      [IPC_CHANNELS.playlistsSetEntryWatched, [{ entryId: 'not-a-uuid', watched: true }]],
      [IPC_CHANNELS.playlistsSetEntryWatched, [{ entryId: ID, watched: 'yes' }]],
      [IPC_CHANNELS.preferencesSetEmbeddedPlayback, [{ enabled: 'yes' }]]
    ]
    for (const [channel, args] of cases) {
      const result = await invoke(channel, ...args)
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_INPUT')
        expect(result.error.message).not.toMatch(/at .*:\d+:\d+/)
      }
    }
  })

  it('validates external URLs before opening the system browser', async () => {
    const invalid = await invoke(IPC_CHANNELS.openExternalUrl, 'javascript:alert(1)')
    expect(invalid.ok).toBe(false)
    if (!invalid.ok) expect(invalid.error.code).toBe('INVALID_INPUT')
    expect(openExternal).not.toHaveBeenCalled()

    const valid = await invoke(
      IPC_CHANNELS.openExternalUrl,
      'https://leetcode.com/problems/two-sum/'
    )
    expect(valid).toEqual({ ok: true, data: null })
    expect(openExternal).toHaveBeenCalledWith('https://leetcode.com/problems/two-sum/')
  })

  it('copies text through the validated clipboard channel', async () => {
    const invalid = await invoke(IPC_CHANNELS.copyText, '')
    expect(invalid.ok).toBe(false)
    if (!invalid.ok) expect(invalid.error.code).toBe('INVALID_INPUT')
    expect(clipboardWrite).not.toHaveBeenCalled()

    const valid = await invoke(IPC_CHANNELS.copyText, 'https://leetcode.com/problems/word-search/')
    expect(valid).toEqual({ ok: true, data: null })
    expect(clipboardWrite).toHaveBeenCalledWith('https://leetcode.com/problems/word-search/')
  })
})

describe('YouTube IPC handlers', () => {
  const PLAYLIST_URL = 'https://www.youtube.com/playlist?list=PLExample123'
  const sampleResult = {
    playlistId: 'PLExample123',
    playlistUrl: PLAYLIST_URL,
    title: 'DSA',
    reportedItemCount: 0,
    fetchedAt: '2026-12-29T10:00:00.000Z',
    isComplete: true,
    incompleteReason: null,
    items: []
  }

  beforeEach(() => {
    youtubeService.getYouTubeConfigurationStatus.mockReset().mockReturnValue({ configured: false })
    youtubeService.parsePlaylistUrl
      .mockReset()
      .mockImplementation((url: string) => parseYouTubePlaylistUrl(url))
    youtubeService.fetchPlaylist.mockReset().mockResolvedValue(sampleResult)
    youtubeConnection.testYouTubeConnection.mockReset()
  })

  it('runs the user-triggered YouTube connectivity check without exposing secrets', async () => {
    youtubeConnection.testYouTubeConnection.mockResolvedValueOnce({
      connected: false,
      message: 'YouTube rejected the API key.'
    })
    await expect(invoke(IPC_CHANNELS.youtubeTestConnection)).resolves.toEqual({
      ok: true,
      data: { connected: false, message: 'YouTube rejected the API key.' }
    })
    expect(youtubeConnection.testYouTubeConnection).toHaveBeenCalledTimes(1)
  })

  it('returns YouTube configuration status without calling the API', async () => {
    await expect(invoke(IPC_CHANNELS.youtubeConfigurationStatus)).resolves.toEqual({
      ok: true,
      data: { configured: false }
    })
  })

  it('validates playlist URLs before calling YouTube services', async () => {
    const invalidInputs = [
      '',
      '   ',
      'not a url',
      'https://example.com/playlist?list=PLExample123',
      'javascript:alert(1)',
      'https://www.youtube.com/watch?v=example1234',
      'https://www.youtube.com/playlist?list=A&list=B'
    ]
    for (const input of invalidInputs) {
      const parsed = await invoke(IPC_CHANNELS.youtubeParsePlaylistUrl, input)
      expect(parsed.ok).toBe(false)
      if (!parsed.ok) expect(parsed.error.code).toBe('INVALID_INPUT')

      const fetched = await invoke(IPC_CHANNELS.youtubeFetchPlaylist, input)
      expect(fetched.ok).toBe(false)
      if (!fetched.ok) expect(fetched.error.code).toBe('INVALID_INPUT')
    }
    expect(youtubeService.parsePlaylistUrl).not.toHaveBeenCalled()
    expect(youtubeService.fetchPlaylist).not.toHaveBeenCalled()
  })

  it('parses and fetches valid playlist URLs through the service', async () => {
    const padded = `  ${PLAYLIST_URL}  `
    await expect(invoke(IPC_CHANNELS.youtubeParsePlaylistUrl, padded)).resolves.toEqual({
      ok: true,
      data: { playlistId: 'PLExample123', playlistUrl: PLAYLIST_URL }
    })
    expect(youtubeService.parsePlaylistUrl).toHaveBeenCalledWith(PLAYLIST_URL)

    await expect(invoke(IPC_CHANNELS.youtubeFetchPlaylist, padded)).resolves.toEqual({
      ok: true,
      data: sampleResult
    })
    expect(youtubeService.fetchPlaylist).toHaveBeenCalledWith(PLAYLIST_URL)
  })

  it('maps YouTube service errors to structured failures without leaking secrets', async () => {
    youtubeService.fetchPlaylist.mockRejectedValueOnce(
      new AppError(
        'YOUTUBE_NOT_CONFIGURED',
        'YouTube API is not configured. Add YOUTUBE_API_KEY to enable playlist import.'
      )
    )
    const result = await invoke(IPC_CHANNELS.youtubeFetchPlaylist, PLAYLIST_URL)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('YOUTUBE_NOT_CONFIGURED')
      expect(result.error.message).toMatch(/not configured/i)
      expect(result.error.message).not.toMatch(/at .*:\d+:\d+/)
    }
  })

  it('rejects untrusted senders for YouTube channels', async () => {
    const handler = handlers.get(IPC_CHANNELS.youtubeFetchPlaylist)
    const result = (await handler?.(untrustedEvent, PLAYLIST_URL)) as IpcResult<unknown>
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('FORBIDDEN')
    expect(youtubeService.fetchPlaylist).not.toHaveBeenCalled()
  })
})

describe('Playlist and import IPC handlers', () => {
  const PLAYLIST_ID = ID
  const CATEGORY_ID = '550e8400-e29b-41d4-a716-446655440010'
  const ENTRY_ID = '550e8400-e29b-41d4-a716-446655440011'
  const PREVIEW_ID = '550e8400-e29b-41d4-a716-446655440012'
  const PROBLEM_ID = '550e8400-e29b-41d4-a716-446655440013'
  const PLAYLIST_URL = 'https://www.youtube.com/playlist?list=PLExample123'

  beforeEach(() => {
    for (const fn of Object.values(playlistsService)) fn.mockReset()
    for (const fn of Object.values(importsService)) fn.mockReset()
  })

  it('validates playlist and import requests before calling services', async () => {
    const cases: Array<[string, unknown[]]> = [
      [IPC_CHANNELS.playlistsGet, ['not-a-uuid']],
      [IPC_CHANNELS.playlistsGetDetail, ['not-a-uuid']],
      [IPC_CHANNELS.playlistsSetEntryWatched, [{ entryId: 'bad', watched: false }]],
      [IPC_CHANNELS.playlistsListForCategory, ['not-a-uuid']],
      [IPC_CHANNELS.playlistsRemoveFromCategory, [{ playlistId: PLAYLIST_ID }]],
      [IPC_CHANNELS.playlistsDeleteLocalData, ['not-a-uuid']],
      [IPC_CHANNELS.importsPrepare, [{ categoryId: CATEGORY_ID }]],
      [
        IPC_CHANNELS.importsPrepare,
        [{ categoryId: CATEGORY_ID, playlistUrl: 'https://example.com/playlist?list=PLX' }]
      ],
      [
        IPC_CHANNELS.importsPrepare,
        [{ categoryId: CATEGORY_ID, playlistUrl: PLAYLIST_URL, playlistId: PLAYLIST_ID }]
      ],
      [
        IPC_CHANNELS.importsConfirm,
        [
          {
            previewId: PREVIEW_ID,
            decisions: [
              { entryId: ENTRY_ID, action: 'skip' },
              { entryId: ENTRY_ID, action: 'skip' }
            ]
          }
        ]
      ],
      [IPC_CHANNELS.importsConfirm, [{ previewId: 'bad', decisions: [] }]],
      [IPC_CHANNELS.importsCancelPreview, ['bad']],
      [IPC_CHANNELS.importsPrepareResync, [{ playlistId: 'bad' }]]
    ]
    for (const [channel, args] of cases) {
      const result = await invoke(channel, ...args)
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error.code).toBe('INVALID_INPUT')
    }
    expect(playlistsService.getPlaylist).not.toHaveBeenCalled()
    expect(playlistsService.getPlaylistDetail).not.toHaveBeenCalled()
    expect(playlistsService.setPlaylistEntryWatched).not.toHaveBeenCalled()
    expect(playlistsService.listCategoryPlaylists).not.toHaveBeenCalled()
    expect(playlistsService.removePlaylistFromCategory).not.toHaveBeenCalled()
    expect(playlistsService.deletePlaylistLocalData).not.toHaveBeenCalled()
    expect(importsService.prepareImport).not.toHaveBeenCalled()
    expect(importsService.confirmImport).not.toHaveBeenCalled()
    expect(importsService.cancelImportPreview).not.toHaveBeenCalled()
    expect(importsService.preparePlaylistResync).not.toHaveBeenCalled()
  })

  it('calls playlist service methods for valid requests', async () => {
    const summary = {
      id: PLAYLIST_ID,
      youtubePlaylistId: 'PLExample123',
      playlistUrl: PLAYLIST_URL,
      title: null,
      createdAt: '2026-12-29T10:00:00.000Z',
      lastSyncedAt: null,
      metadataRefreshedAt: null,
      metadataExpiresAt: null,
      categoryIds: [CATEGORY_ID]
    }
    playlistsService.listPlaylists.mockResolvedValue([summary])
    playlistsService.getPlaylist.mockResolvedValue(summary)
    playlistsService.listCategoryPlaylists.mockResolvedValue([summary])
    playlistsService.removePlaylistFromCategory.mockResolvedValue(undefined)
    playlistsService.deletePlaylistLocalData.mockResolvedValue({ removedTutorialAssociations: 1 })
    const entryView = { id: ENTRY_ID, position: 0, isWatched: true }
    playlistsService.getPlaylistDetail.mockResolvedValue({
      playlist: summary,
      entries: [entryView],
      hasEntries: true
    })
    playlistsService.setPlaylistEntryWatched.mockResolvedValue(entryView)
    preferencesService.getPreferences.mockResolvedValue({ embeddedPlayback: true })
    preferencesService.setEmbeddedPlayback.mockResolvedValue({ embeddedPlayback: false })

    await expect(invoke(IPC_CHANNELS.playlistsList)).resolves.toEqual({ ok: true, data: [summary] })
    await expect(invoke(IPC_CHANNELS.playlistsGet, PLAYLIST_ID)).resolves.toEqual({
      ok: true,
      data: summary
    })
    await expect(invoke(IPC_CHANNELS.playlistsListForCategory, CATEGORY_ID)).resolves.toEqual({
      ok: true,
      data: [summary]
    })
    await expect(
      invoke(IPC_CHANNELS.playlistsRemoveFromCategory, {
        playlistId: PLAYLIST_ID,
        categoryId: CATEGORY_ID
      })
    ).resolves.toEqual({ ok: true, data: null })
    await expect(invoke(IPC_CHANNELS.playlistsDeleteLocalData, PLAYLIST_ID)).resolves.toEqual({
      ok: true,
      data: { removedTutorialAssociations: 1 }
    })

    expect(playlistsService.getPlaylist).toHaveBeenCalledWith(PLAYLIST_ID)
    expect(playlistsService.listCategoryPlaylists).toHaveBeenCalledWith(CATEGORY_ID)
    expect(playlistsService.removePlaylistFromCategory).toHaveBeenCalledWith({
      playlistId: PLAYLIST_ID,
      categoryId: CATEGORY_ID
    })
    expect(playlistsService.deletePlaylistLocalData).toHaveBeenCalledWith(PLAYLIST_ID)

    await expect(invoke(IPC_CHANNELS.playlistsGetDetail, PLAYLIST_ID)).resolves.toEqual({
      ok: true,
      data: { playlist: summary, entries: [entryView], hasEntries: true }
    })
    await expect(
      invoke(IPC_CHANNELS.playlistsSetEntryWatched, { entryId: ENTRY_ID, watched: true })
    ).resolves.toEqual({ ok: true, data: entryView })
    expect(playlistsService.setPlaylistEntryWatched).toHaveBeenCalledWith({
      entryId: ENTRY_ID,
      watched: true
    })
    await expect(invoke(IPC_CHANNELS.preferencesGet)).resolves.toEqual({
      ok: true,
      data: { embeddedPlayback: true }
    })
    await expect(
      invoke(IPC_CHANNELS.preferencesSetEmbeddedPlayback, { enabled: false })
    ).resolves.toEqual({ ok: true, data: { embeddedPlayback: false } })
    expect(preferencesService.setEmbeddedPlayback).toHaveBeenCalledWith(false)
  })

  it('calls import service methods for valid requests', async () => {
    const preview = { previewId: PREVIEW_ID }
    const result = { playlistId: PLAYLIST_ID, categoryId: CATEGORY_ID }
    importsService.prepareImport.mockResolvedValue(preview)
    importsService.confirmImport.mockResolvedValue(result)
    importsService.cancelImportPreview.mockResolvedValue(null)
    importsService.preparePlaylistResync.mockResolvedValue(preview)

    await expect(
      invoke(IPC_CHANNELS.importsPrepare, { categoryId: CATEGORY_ID, playlistUrl: PLAYLIST_URL })
    ).resolves.toEqual({ ok: true, data: preview })
    expect(importsService.prepareImport).toHaveBeenCalledWith({
      categoryId: CATEGORY_ID,
      playlistUrl: PLAYLIST_URL,
      playlistId: undefined,
      savePlaylist: true,
      importProblems: true
    })

    const confirmInput = {
      previewId: PREVIEW_ID,
      decisions: [{ entryId: ENTRY_ID, action: 'use_existing', problemId: PROBLEM_ID }]
    }
    await expect(invoke(IPC_CHANNELS.importsConfirm, confirmInput)).resolves.toEqual({
      ok: true,
      data: result
    })
    expect(importsService.confirmImport).toHaveBeenCalledWith(confirmInput)

    await expect(invoke(IPC_CHANNELS.importsCancelPreview, PREVIEW_ID)).resolves.toEqual({
      ok: true,
      data: null
    })
    expect(importsService.cancelImportPreview).toHaveBeenCalledWith(PREVIEW_ID)

    await expect(
      invoke(IPC_CHANNELS.importsPrepareResync, {
        playlistId: PLAYLIST_ID,
        categoryId: CATEGORY_ID
      })
    ).resolves.toEqual({ ok: true, data: preview })
    expect(importsService.preparePlaylistResync).toHaveBeenCalledWith({
      playlistId: PLAYLIST_ID
    })
  })

  it('calls practice service methods and validates practice input', async () => {
    const CATEGORY_ID = '550e8400-e29b-41d4-a716-446655440020'
    const PROBLEM_ID = '550e8400-e29b-41d4-a716-446655440021'
    const updated = { id: PROBLEM_ID, title: 'Two Sum' }
    const resume = {
      lastAttempted: updated,
      lastAttemptedAt: '2026-12-29T10:00:00.000Z',
      category: { id: CATEGORY_ID, name: 'Graphs' },
      nextPending: null,
      nextPendingCategory: null
    }
    practiceService.recordAttempt.mockReset().mockResolvedValue(updated)
    practiceService.getResumeContext.mockReset().mockResolvedValue(resume)
    practiceService.getNextPending.mockReset().mockResolvedValue({
      category: null,
      problem: updated
    })

    await expect(
      invoke(IPC_CHANNELS.practiceRecordAttempt, {
        problemId: PROBLEM_ID,
        categoryId: CATEGORY_ID
      })
    ).resolves.toEqual({ ok: true, data: updated })
    expect(practiceService.recordAttempt).toHaveBeenCalledWith({
      problemId: PROBLEM_ID,
      categoryId: CATEGORY_ID
    })

    await expect(invoke(IPC_CHANNELS.practiceGetResume)).resolves.toEqual({
      ok: true,
      data: resume
    })

    await expect(
      invoke(IPC_CHANNELS.practiceGetNextPending, { categoryId: CATEGORY_ID })
    ).resolves.toEqual({ ok: true, data: { category: null, problem: updated } })
    expect(practiceService.getNextPending).toHaveBeenCalledWith({ categoryId: CATEGORY_ID })

    const invalid = await invoke(IPC_CHANNELS.practiceRecordAttempt, {
      problemId: 'not-a-uuid'
    })
    expect(invalid.ok).toBe(false)
    if (!invalid.ok) expect(invalid.error.code).toBe('INVALID_INPUT')
    const invalidNext = await invoke(IPC_CHANNELS.practiceGetNextPending, {
      categoryId: 'bad'
    })
    expect(invalidNext.ok).toBe(false)
  })

  it('maps import errors and rejects untrusted senders', async () => {
    importsService.confirmImport.mockRejectedValueOnce(
      new AppError('IMPORT_PREVIEW_EXPIRED', 'The import preview has expired.')
    )
    const expired = await invoke(IPC_CHANNELS.importsConfirm, {
      previewId: PREVIEW_ID,
      decisions: []
    })
    expect(expired.ok).toBe(false)
    if (!expired.ok) {
      expect(expired.error.code).toBe('IMPORT_PREVIEW_EXPIRED')
      expect(expired.error.message).not.toMatch(/at .*:\d+:\d+/)
    }

    const handler = handlers.get(IPC_CHANNELS.importsPrepare)
    const result = (await handler?.(untrustedEvent, {
      categoryId: CATEGORY_ID,
      playlistUrl: PLAYLIST_URL
    })) as IpcResult<unknown>
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('FORBIDDEN')
    expect(importsService.prepareImport).not.toHaveBeenCalled()
  })
})
