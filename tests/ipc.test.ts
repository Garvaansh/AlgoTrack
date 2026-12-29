import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const { handlers, openExternal } = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>(),
  openExternal: vi.fn()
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

import { registerIpcHandlers } from '../src/main/ipc'
import { IPC_CHANNELS, type IpcResult } from '../src/shared/ipc'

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
