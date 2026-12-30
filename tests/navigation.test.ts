import { describe, expect, it } from 'vitest'
import {
  CATEGORY_SECTION_STORAGE_KEY,
  SIDEBAR_STORAGE_KEY,
  buildBreadcrumbs,
  popHistory,
  pushHistory,
  readBooleanPreference,
  writeBooleanPreference,
  type NavLocation
} from '../src/renderer/src/lib/navigation'

function makeStorage(initial: Record<string, string> = {}): {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
} {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    }
  }
}

describe('navigation helpers', () => {
  it('reads and writes persisted boolean preferences with a fallback', () => {
    const storage = makeStorage()
    expect(readBooleanPreference(storage, SIDEBAR_STORAGE_KEY, true)).toBe(true)
    writeBooleanPreference(storage, SIDEBAR_STORAGE_KEY, false)
    expect(readBooleanPreference(storage, SIDEBAR_STORAGE_KEY, true)).toBe(false)
    writeBooleanPreference(storage, SIDEBAR_STORAGE_KEY, true)
    expect(readBooleanPreference(storage, SIDEBAR_STORAGE_KEY, false)).toBe(true)
    expect(readBooleanPreference(storage, CATEGORY_SECTION_STORAGE_KEY, false)).toBe(false)
    expect(readBooleanPreference(null, SIDEBAR_STORAGE_KEY, true)).toBe(true)
  })

  it('pushes history only for real location changes and bounds the stack', () => {
    const current: NavLocation = { page: 'problems', categoryId: 'cat-a' }
    expect(pushHistory([], current, { page: 'problems', categoryId: 'cat-a' })).toEqual([])
    expect(pushHistory([], current, { page: 'problems', categoryId: 'cat-b' })).toEqual([current])

    let history: NavLocation[] = []
    for (let index = 0; index < 40; index += 1) {
      history = pushHistory(
        history,
        { page: 'problems', categoryId: `cat-${index}` },
        { page: 'problems', categoryId: `cat-${index + 1}` }
      )
    }
    expect(history).toHaveLength(30)
    expect(history[history.length - 1]).toEqual({ page: 'problems', categoryId: 'cat-39' })
  })

  it('pops back to the previous workspace and recovers from a deleted category', () => {
    const history: NavLocation[] = [
      { page: 'dashboard', categoryId: null },
      { page: 'problems', categoryId: 'deleted-cat' }
    ]
    const popped = popHistory(history, new Set(['cat-valid']))
    expect(popped.location).toEqual({ page: 'problems', categoryId: null })
    expect(popped.remaining).toEqual([{ page: 'dashboard', categoryId: null }])

    const valid = popHistory(
      [{ page: 'categories', categoryId: 'cat-valid' }],
      new Set(['cat-valid'])
    )
    expect(valid.location).toEqual({ page: 'categories', categoryId: 'cat-valid' })

    expect(popHistory([], new Set())).toEqual({ location: null, remaining: [] })
  })

  it('builds breadcrumbs with a clickable ancestor for category problems', () => {
    expect(buildBreadcrumbs('dashboard', null)).toEqual([{ label: 'Dashboard' }])
    expect(buildBreadcrumbs('settings', null)).toEqual([{ label: 'Settings' }])
    expect(buildBreadcrumbs('problems', null)).toEqual([{ label: 'All Problems' }])
    expect(buildBreadcrumbs('problems', { id: 'cat-1', name: 'Binary Trees' })).toEqual([
      { label: 'All Problems', target: { page: 'problems', categoryId: null } },
      { label: 'Binary Trees' }
    ])
  })
})
