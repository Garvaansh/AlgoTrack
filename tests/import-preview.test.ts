import { describe, expect, it } from 'vitest'
import { AppError } from '../src/main/errors'
import {
  ImportPreviewStore,
  DEFAULT_PREVIEW_TTL_MS
} from '../src/main/services/imports/preview-store'
import type { ImportPreview } from '../src/shared/types/import'

const T0 = new Date('2026-12-29T10:00:00.000Z')

function previewData(): Omit<ImportPreview, 'previewId' | 'expiresAt'> {
  return {
    mode: 'import',
    savePlaylist: true,
    importProblems: true,
    categoryId: 'cat-1',
    playlist: {
      id: null,
      youtubePlaylistId: 'PLExample123',
      playlistUrl: 'https://www.youtube.com/playlist?list=PLExample123',
      title: 'DSA'
    },
    fetchedAt: T0.toISOString(),
    isComplete: true,
    incompleteReason: null,
    canConfirm: true,
    entries: [],
    removedSources: []
  }
}

function createStore(options = {}): ImportPreviewStore<{ categoryId: string }> {
  return new ImportPreviewStore<{ categoryId: string }>(options)
}

describe('ImportPreviewStore lifecycle', () => {
  it('creates an opaque preview with a bounded expiration time', () => {
    const store = createStore()
    const preview = store.create(previewData(), { categoryId: 'cat-1' }, T0)
    expect(preview.previewId).toMatch(/^[0-9a-f-]{36}$/)
    expect(preview.expiresAt).toBe(new Date(T0.getTime() + DEFAULT_PREVIEW_TTL_MS).toISOString())

    const lookup = store.lookup(preview.previewId, new Date(T0.getTime() + 1000))
    expect(lookup.status).toBe('active')
    if (lookup.status === 'active') {
      expect(lookup.preview.previewId).toBe(preview.previewId)
      expect(lookup.context).toEqual({ categoryId: 'cat-1' })
    }
  })

  it('reports expired previews and removes them on cancel', () => {
    const store = createStore({ ttlMs: 1000 })
    const preview = store.create(previewData(), { categoryId: 'cat-1' }, T0)
    const afterExpiry = new Date(T0.getTime() + 1000)

    expect(store.lookup(preview.previewId, afterExpiry)).toEqual({ status: 'expired' })
    expect(store.cancel(preview.previewId, afterExpiry)).toBe('expired')
    expect(store.lookup(preview.previewId, afterExpiry)).toEqual({ status: 'missing' })
  })

  it('cancels active previews and reports unknown ids', () => {
    const store = createStore()
    const preview = store.create(previewData(), { categoryId: 'cat-1' }, T0)
    expect(store.cancel(preview.previewId, T0)).toBe('cancelled')
    expect(store.lookup(preview.previewId, T0)).toEqual({ status: 'missing' })
    expect(store.cancel(preview.previewId, T0)).toBe('missing')
    expect(store.activeCount()).toBe(0)
  })

  it('tracks completed preview ids without exposing their data again', () => {
    const store = createStore({ maxCompleted: 2 })
    const first = store.create(previewData(), { categoryId: 'cat-1' }, T0)
    const second = store.create(previewData(), { categoryId: 'cat-2' }, T0)
    const third = store.create(previewData(), { categoryId: 'cat-3' }, T0)

    store.complete(first.previewId)
    expect(store.lookup(first.previewId, T0)).toEqual({ status: 'completed' })
    expect(store.cancel(first.previewId, T0)).toBe('completed')

    store.complete(second.previewId)
    store.complete(third.previewId)
    // The oldest completed tombstone is dropped once the bound is exceeded.
    expect(store.lookup(first.previewId, T0)).toEqual({ status: 'missing' })
    expect(store.lookup(third.previewId, T0)).toEqual({ status: 'completed' })
  })

  it('prevents a confirming preview from being confirmed or cancelled again', () => {
    const store = createStore()
    const preview = store.create(previewData(), { categoryId: 'cat-1' }, T0)
    expect(store.markConfirming(preview.previewId)).toBe(true)
    expect(store.markConfirming(preview.previewId)).toBe(false)
    expect(store.lookup(preview.previewId, T0)).toEqual({ status: 'confirming' })
    expect(store.cancel(preview.previewId, T0)).toBe('confirming')

    store.releaseConfirming(preview.previewId)
    expect(store.lookup(preview.previewId, T0).status).toBe('active')
  })

  it('bounds the number of active previews and evicts the oldest non-confirming one', () => {
    const store = createStore({ maxActive: 2 })
    const first = store.create(previewData(), { categoryId: 'cat-1' }, T0)
    const second = store.create(previewData(), { categoryId: 'cat-2' }, T0)
    store.markConfirming(first.previewId)
    const third = store.create(previewData(), { categoryId: 'cat-3' }, T0)

    expect(store.activeCount()).toBe(2)
    expect(store.lookup(second.previewId, T0)).toEqual({ status: 'missing' })
    expect(store.lookup(first.previewId, T0)).toEqual({ status: 'confirming' })
    expect(store.lookup(third.previewId, T0).status).toBe('active')

    const single = createStore({ maxActive: 1 })
    const only = single.create(previewData(), { categoryId: 'cat-1' }, T0)
    single.markConfirming(only.previewId)
    expect(() => single.create(previewData(), { categoryId: 'cat-2' }, T0)).toThrow(AppError)
  })

  it('clears active previews and completed tombstones', () => {
    const store = createStore()
    const first = store.create(previewData(), { categoryId: 'cat-1' }, T0)
    const second = store.create(previewData(), { categoryId: 'cat-2' }, T0)
    store.complete(first.previewId)
    store.clear()
    expect(store.lookup(first.previewId, T0)).toEqual({ status: 'missing' })
    expect(store.lookup(second.previewId, T0)).toEqual({ status: 'missing' })
    expect(store.activeCount()).toBe(0)
  })
})
