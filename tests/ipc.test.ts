import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const { handlers, openExternal, youtubeService } = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>(),
  openExternal: vi.fn(),
  youtubeService: {
    getYouTubeConfigurationStatus: vi.fn(),
    parsePlaylistUrl: vi.fn(),
    fetchPlaylist: vi.fn()
  }
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => Promise<unknown>) => {
      handlers.set(channel, handler)
    }
  },
  app: { getVersion: () => '0.1.0' },
  shell: { openExternal: (...args: unknown[]) => openExternal(...args) }
}))

vi.mock('../src/main/services/youtube/playlists', () => youtubeService)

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
      [
        IPC_CHANNELS.problemsSetCategories,
        [{ problemId: ID, categoryIds: [ID, ID] }]
      ],
      [IPC_CHANNELS.problemSourcesCreate, [{ problemId: ID, videoUrl: 'not a url' }]]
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

    const valid = await invoke(IPC_CHANNELS.openExternalUrl, 'https://leetcode.com/problems/two-sum/')
    expect(valid).toEqual({ ok: true, data: null })
    expect(openExternal).toHaveBeenCalledWith('https://leetcode.com/problems/two-sum/')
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
