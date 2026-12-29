import { describe, expect, it } from 'vitest'
import { buildConfig } from '../src/main/config/env'
import { isAllowedAppUrl, isSafeExternalUrl } from '../src/main/utils/url'

describe('buildConfig', () => {
  it('applies defaults when variables are missing', () => {
    const cfg = buildConfig({})
    expect(cfg.db).toEqual({
      host: 'localhost',
      port: 5432,
      database: 'algotrack',
      user: 'postgres',
      password: ''
    })
    expect(cfg.youtubeApiKey).toBeNull()
  })

  it('treats an empty YouTube key as missing', () => {
    expect(buildConfig({ YOUTUBE_API_KEY: '   ' }).youtubeApiKey).toBeNull()
    expect(buildConfig({ YOUTUBE_API_KEY: 'abc' }).youtubeApiKey).toBe('abc')
  })

  it('rejects an invalid port without leaking values', () => {
    expect(() => buildConfig({ DB_PORT: 'secret-value', DB_PASSWORD: 'hunter2' })).toThrow(
      /DB_PORT/
    )
    try {
      buildConfig({ DB_PORT: 'secret-value', DB_PASSWORD: 'hunter2' })
    } catch (error) {
      expect((error as Error).message).not.toContain('hunter2')
      expect((error as Error).message).not.toContain('secret-value')
    }
  })
})

describe('url guards', () => {
  it('allows only http(s) external links', () => {
    expect(isSafeExternalUrl('https://leetcode.com/problems/two-sum/')).toBe(true)
    expect(isSafeExternalUrl('http://example.com')).toBe(true)
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeExternalUrl('file:///C:/Windows/system32')).toBe(false)
    expect(isSafeExternalUrl('not a url')).toBe(false)
  })

  it('allows only renderer pages', () => {
    expect(isAllowedAppUrl('file:///app/out/renderer/index.html')).toBe(true)
    expect(isAllowedAppUrl('http://localhost:5173/', 'http://localhost:5173')).toBe(true)
    expect(isAllowedAppUrl('https://evil.example/', 'http://localhost:5173')).toBe(false)
    expect(isAllowedAppUrl('file:///C:/Windows/win.ini')).toBe(false)
  })
})
