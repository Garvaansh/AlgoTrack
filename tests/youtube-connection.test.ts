import { afterEach, describe, expect, it, vi } from 'vitest'
import { resetConfigCache } from '../src/main/config/env'
import { testYouTubeConnection } from '../src/main/services/youtube/connection'

function stubFetch(
  impl: (input: unknown, init?: RequestInit) => Promise<Response> | Response
): ReturnType<typeof vi.fn> {
  const fn = vi.fn(impl)
  vi.stubGlobal('fetch', fn)
  return fn
}

describe('YouTube connectivity check', () => {
  const originalKey = process.env.YOUTUBE_API_KEY

  afterEach(() => {
    vi.unstubAllGlobals()
    if (originalKey === undefined) delete process.env.YOUTUBE_API_KEY
    else process.env.YOUTUBE_API_KEY = originalKey
    resetConfigCache()
  })

  it('reports a missing key without making a request', async () => {
    delete process.env.YOUTUBE_API_KEY
    resetConfigCache()
    const fetchMock = stubFetch(() => new Response('', { status: 200 }))
    const result = await testYouTubeConnection()
    expect(result.connected).toBe(false)
    expect(result.message).toMatch(/not configured/i)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports success for a reachable API and never returns the key', async () => {
    process.env.YOUTUBE_API_KEY = 'super-secret-test-key'
    resetConfigCache()
    const fetchMock = stubFetch(() => new Response('{}', { status: 200 }))
    const result = await testYouTubeConnection()
    expect(result.connected).toBe(true)
    expect(result.message).not.toContain('super-secret-test-key')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain('key=super-secret-test-key')
  })

  it('maps invalid keys, quota errors, and network failures to safe messages', async () => {
    process.env.YOUTUBE_API_KEY = 'bad-key'
    resetConfigCache()

    stubFetch(
      () =>
        new Response(
          JSON.stringify({
            error: { code: 400, message: 'API key not valid', errors: [{ reason: 'keyInvalid' }] }
          }),
          { status: 400 }
        )
    )
    const invalid = await testYouTubeConnection()
    expect(invalid.connected).toBe(false)
    expect(invalid.message).toMatch(/rejected the API key/i)
    expect(invalid.message).not.toContain('bad-key')

    stubFetch(
      () =>
        new Response(
          JSON.stringify({ error: { code: 403, errors: [{ reason: 'quotaExceeded' }] } }),
          { status: 403 }
        )
    )
    const quota = await testYouTubeConnection()
    expect(quota.connected).toBe(false)
    expect(quota.message).toMatch(/quota/i)

    stubFetch(() => Promise.reject(new TypeError('network down')))
    const network = await testYouTubeConnection()
    expect(network.connected).toBe(false)
    expect(network.message).toMatch(/network connection/i)
  })
})
