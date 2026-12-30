import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatExactTimestamp, formatRelative } from '../src/renderer/src/lib/format'

describe('relative and exact timestamps', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('computes elapsed time from absolute instants with controlled system time', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-30T08:30:00.000Z'))
    expect(formatRelative('2026-12-30T03:00:00.000Z')).toBe('5 h ago')
    expect(formatRelative('2026-12-30T08:29:30.000Z')).toBe('Just now')
    expect(formatRelative('2026-12-30T07:30:00.000Z')).toBe('1 h ago')
    expect(formatRelative('2026-12-28T08:30:00.000Z')).toBe('2 d ago')
  })

  it('uses a supplied refresh time instead of the wall clock', () => {
    const iso = '2026-12-29T10:00:00.000Z'
    expect(formatRelative(iso, new Date('2026-12-29T10:00:30.000Z').getTime())).toBe('Just now')
    expect(formatRelative(iso, new Date('2026-12-29T10:05:00.000Z').getTime())).toBe('5 min ago')
    expect(formatRelative(iso, new Date('2026-12-30T10:00:00.000Z').getTime())).toBe('1 d ago')
  })

  it('keeps the same elapsed result in UTC, IST, and another timezone', () => {
    const iso = '2026-12-30T03:00:00.000Z'
    const now = new Date('2026-12-30T08:30:00.000Z').getTime()
    const original = process.env.TZ
    try {
      for (const zone of ['UTC', 'Asia/Kolkata', 'America/New_York']) {
        process.env.TZ = zone
        expect(formatRelative(iso, now)).toBe('5 h ago')
      }
    } finally {
      if (original === undefined) delete process.env.TZ
      else process.env.TZ = original
    }
  })

  it('handles future and invalid timestamps without broken text', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-30T08:30:00.000Z'))
    // A far-future timestamp is shown as an exact date, not as negative minutes.
    expect(formatRelative('2026-12-30T12:00:00.000Z')).not.toMatch(/ago/)
    expect(formatRelative('2026-12-30T12:00:00.000Z')).not.toContain('-')
    // A slightly ahead clock does not produce negative time.
    expect(formatRelative('2026-12-30T08:30:20.000Z')).toBe('Just now')
    expect(formatRelative('not-a-date')).toBe('—')
    expect(formatRelative(null)).toBe('—')
    expect(formatExactTimestamp('not-a-date')).toBe('—')
    expect(formatExactTimestamp('2026-12-30T03:00:00.000Z')).not.toBe('—')
    expect(formatExactTimestamp('2026-12-30T03:00:00.000Z')).toMatch(/2026/)
  })
})
