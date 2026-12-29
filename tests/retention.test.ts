import { describe, expect, it } from 'vitest'
import {
  isRetainedApiDataExpired,
  metadataCutoff,
  metadataExpiresAt,
  YOUTUBE_METADATA_RETENTION_MS
} from '../src/main/services/imports/retention'

const NOW = new Date('2026-12-29T10:00:00.000Z')
const DAY_MS = 24 * 60 * 60 * 1000

describe('YouTube metadata retention helpers', () => {
  it('expires missing refresh timestamps and data older than 30 days', () => {
    expect(isRetainedApiDataExpired(null, NOW)).toBe(true)
    expect(isRetainedApiDataExpired(new Date(NOW.getTime() - 29 * DAY_MS), NOW)).toBe(false)
    expect(isRetainedApiDataExpired(new Date(NOW.getTime() - 31 * DAY_MS), NOW)).toBe(true)
    expect(isRetainedApiDataExpired(new Date(NOW.getTime() - 30 * DAY_MS), NOW)).toBe(false)
  })

  it('computes the retention cutoff and expiration timestamp from the 30-day window', () => {
    expect(YOUTUBE_METADATA_RETENTION_MS).toBe(30 * DAY_MS)
    expect(metadataCutoff(NOW).toISOString()).toBe(
      new Date(NOW.getTime() - 30 * DAY_MS).toISOString()
    )
    expect(metadataExpiresAt(NOW).toISOString()).toBe(
      new Date(NOW.getTime() + 30 * DAY_MS).toISOString()
    )
  })
})
