export type NavPage = 'dashboard' | 'problems' | 'categories' | 'playlists' | 'settings' | 'study'
export type TopLevelPage = Exclude<NavPage, 'study'>

export interface StudyLocation {
  videoId: string
  videoUrl: string
  /** Primary local label: canonical problem title when linked, otherwise the video title. */
  title: string
  /** Original YouTube title kept as secondary source metadata when available. */
  youtubeTitle?: string | null
  problemId: string | null
  problemTitle: string | null
  playlistId: string | null
  entryId: string | null
}

export interface NavLocation {
  page: NavPage
  categoryId: string | null
  /** Present when page is a playlist detail or a study workspace opened from a playlist. */
  playlistId?: string | null
  /** Present when page is 'study'. */
  study?: StudyLocation | null
}

export interface BreadcrumbItem {
  label: string
  /** Navigation target when the crumb is clickable. */
  target?: NavLocation
}

export interface BreadcrumbContext {
  playlistTitle?: string | null
  study?: StudyLocation | null
  studyPlaylistTitle?: string | null
}

export const SIDEBAR_STORAGE_KEY = 'algotrack.sidebarExpanded'
export const CATEGORY_SECTION_STORAGE_KEY = 'algotrack.sidebarCategoriesExpanded'
const MAX_HISTORY = 30

export function readBooleanPreference(
  storage: Pick<Storage, 'getItem'> | null,
  key: string,
  fallback: boolean
): boolean {
  if (!storage) return fallback
  try {
    const value = storage.getItem(key)
    if (value === 'true') return true
    if (value === 'false') return false
    return fallback
  } catch {
    return fallback
  }
}

export function writeBooleanPreference(
  storage: Pick<Storage, 'setItem'> | null,
  key: string,
  value: boolean
): void {
  if (!storage) return
  try {
    storage.setItem(key, value ? 'true' : 'false')
  } catch {
    // Storage may be unavailable; the preference still works in memory.
  }
}

/** Target location for a top-level page. Problems always opens the global list. */
export function pageLocation(page: TopLevelPage, selectedCategoryId: string | null): NavLocation {
  if (page === 'problems') return { page, categoryId: null }
  if (page === 'playlists') return { page, categoryId: null, playlistId: null }
  return { page, categoryId: selectedCategoryId }
}

export function locationsEqual(a: NavLocation, b: NavLocation): boolean {
  if (a.page !== b.page || a.categoryId !== b.categoryId) return false
  if ((a.playlistId ?? null) !== (b.playlistId ?? null)) return false
  if (a.page === 'study') {
    return (a.study?.videoId ?? null) === (b.study?.videoId ?? null)
  }
  return true
}

/** Push the current location before navigating to a different one. */
export function pushHistory(
  history: NavLocation[],
  current: NavLocation,
  next: NavLocation
): NavLocation[] {
  if (locationsEqual(current, next)) return history
  return [...history, current].slice(-MAX_HISTORY)
}

/**
 * Pop the previous location. Deleted or unknown categories fall back to All Problems
 * when returning to the problems workspace. Unknown playlists fall back to the
 * playlists overview.
 */
export function popHistory(
  history: NavLocation[],
  validCategoryIds: ReadonlySet<string>,
  validPlaylistIds?: ReadonlySet<string>
): { location: NavLocation | null; remaining: NavLocation[] } {
  if (history.length === 0) return { location: null, remaining: history }
  const location = { ...history[history.length - 1] }
  const remaining = history.slice(0, -1)
  if (location.categoryId && !validCategoryIds.has(location.categoryId)) {
    location.categoryId = null
  }
  if (validPlaylistIds && location.playlistId && !validPlaylistIds.has(location.playlistId)) {
    location.playlistId = null
    if (location.page === 'study' && location.study) {
      location.study = { ...location.study, playlistId: null, entryId: null }
    }
  }
  return { location, remaining }
}

/** Breadcrumbs for the current workspace. Top-level pages have one non-clickable crumb. */
export function buildBreadcrumbs(
  page: NavPage,
  selectedCategory: { id: string; name: string } | null,
  context: BreadcrumbContext = {}
): BreadcrumbItem[] {
  switch (page) {
    case 'dashboard':
      return [{ label: 'Dashboard' }]
    case 'categories':
      return [{ label: 'Categories' }]
    case 'playlists':
      if (context.playlistTitle) {
        return [
          { label: 'Playlists', target: { page: 'playlists', categoryId: null, playlistId: null } },
          { label: context.playlistTitle }
        ]
      }
      return [{ label: 'Playlists' }]
    case 'settings':
      return [{ label: 'Settings' }]
    case 'study': {
      const study = context.study
      const title = study?.title ?? 'Tutorial'
      if (study?.playlistId) {
        return [
          { label: 'Playlists', target: { page: 'playlists', categoryId: null, playlistId: null } },
          {
            label: context.studyPlaylistTitle ?? 'Playlist',
            target: {
              page: 'playlists',
              categoryId: null,
              playlistId: study.playlistId
            }
          },
          { label: title }
        ]
      }
      return [
        { label: 'All Problems', target: { page: 'problems', categoryId: null, playlistId: null } },
        { label: title }
      ]
    }
    case 'problems':
      if (selectedCategory) {
        return [
          { label: 'All Problems', target: { page: 'problems', categoryId: null } },
          { label: selectedCategory.name }
        ]
      }
      return [{ label: 'All Problems' }]
  }
}
