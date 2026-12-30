import { describe, expect, it } from 'vitest'
import {
  buildBreadcrumbs,
  locationsEqual,
  pageLocation,
  popHistory,
  pushHistory,
  type NavLocation,
  type TopLevelPage
} from '../src/renderer/src/lib/navigation'

/** Mirror of the store's top-level navigation rules using the pure helpers. */
interface TestNav {
  state: () => { page: TopLevelPage; categoryId: string | null; history: NavLocation[] }
  go: (target: TopLevelPage) => void
  back: (validCategoryIds?: ReadonlySet<string>) => void
}

function createNav(initial: { page: TopLevelPage; categoryId: string | null }): TestNav {
  let page = initial.page
  let categoryId = initial.categoryId
  let playlistId: string | null = null
  let history: NavLocation[] = []
  const location = (): NavLocation =>
    page === 'playlists' ? { page, categoryId: null, playlistId } : { page, categoryId }
  return {
    state: () => ({ page, categoryId, history }),
    go(target: TopLevelPage) {
      const current = location()
      const next = pageLocation(target, categoryId)
      if (locationsEqual(current, next)) return
      history = pushHistory(history, current, next)
      page = next.page as TopLevelPage
      categoryId = next.categoryId
      playlistId = next.page === 'playlists' ? (next.playlistId ?? null) : null
    },
    back(validCategoryIds: ReadonlySet<string> = new Set(['cat-1'])) {
      const popped = popHistory(history, validCategoryIds)
      if (!popped.location) return
      history = popped.remaining
      page = popped.location.page as TopLevelPage
      categoryId = popped.location.categoryId
      playlistId = popped.location.playlistId ?? null
    }
  }
}

describe('All Problems navigation regression', () => {
  it('opens the global problem workspace from a category workspace', () => {
    const nav = createNav({ page: 'problems', categoryId: 'cat-1' })
    nav.go('problems')
    expect(nav.state()).toMatchObject({
      page: 'problems',
      categoryId: null,
      history: [{ page: 'problems', categoryId: 'cat-1' }]
    })
  })

  it('is safe when All Problems is activated repeatedly', () => {
    const nav = createNav({ page: 'problems', categoryId: 'cat-1' })
    nav.go('problems')
    const history = nav.state().history
    nav.go('problems')
    nav.go('problems')
    expect(nav.state().history).toBe(history)
  })

  it('restores the previous category with browser-style back', () => {
    const nav = createNav({ page: 'problems', categoryId: 'cat-1' })
    nav.go('problems')
    nav.back()
    expect(nav.state()).toMatchObject({ page: 'problems', categoryId: 'cat-1', history: [] })
  })

  it('opens All Problems from another page even when a category was selected', () => {
    const nav = createNav({ page: 'dashboard', categoryId: 'cat-1' })
    nav.go('problems')
    expect(nav.state()).toMatchObject({
      page: 'problems',
      categoryId: null,
      history: [{ page: 'dashboard', categoryId: 'cat-1' }]
    })
  })

  it('clears playlist detail context when opening the Playlists overview', () => {
    expect(pageLocation('playlists', 'cat-1')).toEqual({
      page: 'playlists',
      categoryId: null,
      playlistId: null
    })
  })
})

describe('playlist and study navigation helpers', () => {
  it('builds playlist and study breadcrumbs with parent targets', () => {
    expect(buildBreadcrumbs('playlists', null, { playlistTitle: 'Backtracking' })).toEqual([
      { label: 'Playlists', target: { page: 'playlists', categoryId: null, playlistId: null } },
      { label: 'Backtracking' }
    ])
    const study = {
      videoId: 'dQw4w9WgXcQ',
      videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      title: 'Word Search',
      problemId: 'p1',
      problemTitle: 'Word Search',
      playlistId: 'pl-1',
      entryId: 'e1'
    }
    expect(buildBreadcrumbs('study', null, { study, studyPlaylistTitle: 'Backtracking' })).toEqual([
      { label: 'Playlists', target: { page: 'playlists', categoryId: null, playlistId: null } },
      {
        label: 'Backtracking',
        target: { page: 'playlists', categoryId: null, playlistId: 'pl-1' }
      },
      { label: 'Word Search' }
    ])
    expect(buildBreadcrumbs('study', null, { study: { ...study, playlistId: null } })).toEqual([
      { label: 'All Problems', target: { page: 'problems', categoryId: null, playlistId: null } },
      { label: 'Word Search' }
    ])
  })

  it('drops a deleted playlist from history', () => {
    const history: NavLocation[] = [{ page: 'playlists', categoryId: null, playlistId: 'gone' }]
    const popped = popHistory(history, new Set(), new Set(['other']))
    expect(popped.location).toEqual({ page: 'playlists', categoryId: null, playlistId: null })
  })

  it('treats different study videos as history changes', () => {
    const base = {
      page: 'study' as const,
      categoryId: null,
      playlistId: 'pl-1',
      study: {
        videoId: 'aaaaaaaaaaa',
        videoUrl: 'https://www.youtube.com/watch?v=aaaaaaaaaaa',
        title: 'A',
        problemId: null,
        problemTitle: null,
        playlistId: 'pl-1',
        entryId: 'e1'
      }
    }
    const next = {
      ...base,
      study: { ...base.study, videoId: 'bbbbbbbbbbb', title: 'B', entryId: 'e2' }
    }
    expect(pushHistory([], base, next)).toEqual([base])
    expect(pushHistory([], base, base)).toEqual([])
  })
})
