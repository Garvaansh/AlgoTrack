export type NavPage = 'dashboard' | 'problems' | 'categories' | 'playlists' | 'settings'

export interface NavLocation {
  page: NavPage
  categoryId: string | null
}

export interface BreadcrumbItem {
  label: string
  /** Navigation target when the crumb is clickable. */
  target?: NavLocation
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

/** Push the current location before navigating to a different one. */
export function pushHistory(
  history: NavLocation[],
  current: NavLocation,
  next: NavLocation
): NavLocation[] {
  if (current.page === next.page && current.categoryId === next.categoryId) return history
  return [...history, current].slice(-MAX_HISTORY)
}

/**
 * Pop the previous location. Deleted or unknown categories fall back to All Problems
 * when returning to the problems workspace.
 */
export function popHistory(
  history: NavLocation[],
  validCategoryIds: ReadonlySet<string>
): { location: NavLocation | null; remaining: NavLocation[] } {
  if (history.length === 0) return { location: null, remaining: history }
  const location = { ...history[history.length - 1] }
  const remaining = history.slice(0, -1)
  if (location.categoryId && !validCategoryIds.has(location.categoryId)) {
    location.categoryId = null
  }
  return { location, remaining }
}

/** Breadcrumbs for the current workspace. Top-level pages have one non-clickable crumb. */
export function buildBreadcrumbs(
  page: NavPage,
  selectedCategory: { id: string; name: string } | null
): BreadcrumbItem[] {
  switch (page) {
    case 'dashboard':
      return [{ label: 'Dashboard' }]
    case 'categories':
      return [{ label: 'Categories' }]
    case 'playlists':
      return [{ label: 'Playlists' }]
    case 'settings':
      return [{ label: 'Settings' }]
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
