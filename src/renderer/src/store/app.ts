import { create } from 'zustand'
import type { CategoryWithProgress } from '@shared/types/category'
import type {
  DifficultyFilter,
  ProblemPlatform,
  ProblemStats,
  ProblemStatusFilter,
  ProblemWithRelations
} from '@shared/types/problem'
import type { PlaylistSummary } from '@shared/types/playlist'
import { unexpectedError, type UiError } from '@/lib/errors'

export type Page = 'dashboard' | 'problems' | 'categories' | 'playlists' | 'settings'

export interface ProblemFiltersState {
  search: string
  platform: ProblemPlatform | ''
  difficulty: DifficultyFilter | ''
  status: ProblemStatusFilter
}

export interface DbStatus {
  state: 'checking' | 'connected' | 'disconnected'
  message: string
}

export interface ProblemDialogState {
  mode: 'create' | 'edit'
  problem?: ProblemWithRelations
}

export interface CategoryDialogState {
  mode: 'create' | 'edit'
  category?: CategoryWithProgress
  selectOnCreate?: boolean
}

export interface ImportDialogState {
  mode: 'import' | 'resync'
  playlist?: PlaylistSummary
  categoryId?: string | null
}

export interface ToastItem {
  id: number
  message: string
  tone: 'info' | 'error'
}

interface AppState {
  bootstrapping: boolean
  dbStatus: DbStatus
  appVersion: string
  youtubeConfigured: boolean | null

  page: Page
  selectedCategoryId: string | null
  filters: ProblemFiltersState
  searchFocusTick: number

  categories: CategoryWithProgress[]
  categoriesLoading: boolean
  categoriesError: string | null

  stats: ProblemStats | null
  statsLoading: boolean
  statsError: string | null

  playlists: PlaylistSummary[]
  playlistsLoading: boolean
  playlistsError: string | null

  /** Bumped after any mutation that can change progress, lists, or playlist links. */
  dataVersion: number

  problemDialog: ProblemDialogState | null
  categoryDialog: CategoryDialogState | null
  importDialog: ImportDialogState | null
  tutorialsDialogProblem: ProblemWithRelations | null

  toasts: ToastItem[]

  initialize: () => Promise<void>
  testDatabase: () => Promise<{ connected: boolean; message: string }>
  refreshYouTubeStatus: () => Promise<void>
  refreshCategories: () => Promise<void>
  refreshStats: () => Promise<void>
  refreshPlaylists: () => Promise<void>
  refreshCore: () => Promise<void>
  navigate: (page: Page) => void
  selectCategory: (categoryId: string | null) => void
  setFilters: (patch: Partial<ProblemFiltersState>) => void
  clearFilters: () => void
  focusProblemSearch: () => void
  openProblemDialog: (state: ProblemDialogState) => void
  closeProblemDialog: () => void
  openCategoryDialog: (state: CategoryDialogState) => void
  closeCategoryDialog: () => void
  openImportDialog: (state: ImportDialogState) => void
  closeImportDialog: () => void
  openTutorialsDialog: (problem: ProblemWithRelations) => void
  closeTutorialsDialog: () => void
  addToast: (message: string, tone?: ToastItem['tone']) => void
  dismissToast: (id: number) => void
}

const PAGE_STORAGE_KEY = 'algotrack.page'
const CATEGORY_STORAGE_KEY = 'algotrack.selectedCategoryId'

const PAGES: Page[] = ['dashboard', 'problems', 'categories', 'playlists', 'settings']

function readStoredPage(): Page | null {
  try {
    const value = window.localStorage.getItem(PAGE_STORAGE_KEY)
    return PAGES.includes(value as Page) ? (value as Page) : null
  } catch {
    return null
  }
}

function readStoredCategoryId(): string | null {
  try {
    return window.localStorage.getItem(CATEGORY_STORAGE_KEY)
  } catch {
    return null
  }
}

function storePage(page: Page): void {
  try {
    window.localStorage.setItem(PAGE_STORAGE_KEY, page)
  } catch {
    // Storage may be unavailable; navigation still works in memory.
  }
}

function storeCategoryId(categoryId: string | null): void {
  try {
    if (categoryId) window.localStorage.setItem(CATEGORY_STORAGE_KEY, categoryId)
    else window.localStorage.removeItem(CATEGORY_STORAGE_KEY)
  } catch {
    // Ignore storage errors.
  }
}

let categoriesSeq = 0
let statsSeq = 0
let playlistsSeq = 0
let toastSeq = 0

export const useAppStore = create<AppState>((set, get) => ({
  bootstrapping: true,
  dbStatus: { state: 'checking', message: 'Checking database connection...' },
  appVersion: '',
  youtubeConfigured: null,

  page: 'dashboard',
  selectedCategoryId: null,
  filters: { search: '', platform: '', difficulty: '', status: 'all' },
  searchFocusTick: 0,

  categories: [],
  categoriesLoading: false,
  categoriesError: null,

  stats: null,
  statsLoading: false,
  statsError: null,

  playlists: [],
  playlistsLoading: false,
  playlistsError: null,

  dataVersion: 0,

  problemDialog: null,
  categoryDialog: null,
  importDialog: null,
  tutorialsDialogProblem: null,

  toasts: [],

  initialize: async () => {
    set({
      bootstrapping: true,
      dbStatus: { state: 'checking', message: 'Checking database connection...' }
    })

    let connected = false
    let message: string
    try {
      const response = await window.api.testDatabaseConnection()
      if (response.ok) {
        connected = response.data.connected
        message = response.data.message
      } else {
        message = response.error.message
      }
    } catch (error) {
      message = unexpectedError(error).message
    }

    if (!connected) {
      set({ dbStatus: { state: 'disconnected', message }, bootstrapping: false })
      return
    }

    set({ dbStatus: { state: 'connected', message } })

    try {
      const version = await window.api.getAppVersion()
      if (version.ok) set({ appVersion: version.data })
    } catch {
      // Version is non-critical.
    }

    await Promise.all([get().refreshYouTubeStatus(), get().refreshCore()])

    const savedPage = readStoredPage()
    const savedCategoryId = readStoredCategoryId()
    const categories = get().categories
    const validCategoryId =
      savedCategoryId && categories.some((category) => category.id === savedCategoryId)
        ? savedCategoryId
        : null

    set({
      page: savedPage ?? 'dashboard',
      selectedCategoryId: validCategoryId,
      bootstrapping: false
    })
  },

  testDatabase: async () => {
    const previousState = get().dbStatus.state
    let result: { connected: boolean; message: string }
    try {
      const response = await window.api.testDatabaseConnection()
      if (response.ok) result = response.data
      else result = { connected: false, message: response.error.message }
    } catch (error) {
      result = { connected: false, message: unexpectedError(error).message }
    }

    if (result.connected) {
      set({ dbStatus: { state: 'connected', message: result.message } })
      if (previousState !== 'connected') {
        await Promise.all([get().refreshYouTubeStatus(), get().refreshCore()])
      }
    } else {
      set({ dbStatus: { state: 'disconnected', message: result.message } })
    }
    return result
  },

  refreshYouTubeStatus: async () => {
    try {
      const response = await window.api.youtube.getConfigurationStatus()
      if (response.ok) set({ youtubeConfigured: response.data.configured })
    } catch {
      // Leave status unknown.
    }
  },

  refreshCategories: async () => {
    const seq = ++categoriesSeq
    set({ categoriesLoading: true })
    try {
      const response = await window.api.categories.list()
      if (seq !== categoriesSeq) return
      if (response.ok) {
        const selected = get().selectedCategoryId
        const stillExists = selected ? response.data.some((category) => category.id === selected) : true
        if (!stillExists) storeCategoryId(null)
        set({
          categories: response.data,
          categoriesError: null,
          categoriesLoading: false,
          ...(stillExists ? {} : { selectedCategoryId: null })
        })
      } else {
        set({ categoriesError: response.error.message, categoriesLoading: false })
      }
    } catch (error) {
      if (seq !== categoriesSeq) return
      set({ categoriesError: unexpectedError(error).message, categoriesLoading: false })
    }
  },

  refreshStats: async () => {
    const seq = ++statsSeq
    set({ statsLoading: true })
    try {
      const response = await window.api.problems.stats()
      if (seq !== statsSeq) return
      if (response.ok) {
        set({ stats: response.data, statsError: null, statsLoading: false })
      } else {
        set({ statsError: response.error.message, statsLoading: false })
      }
    } catch (error) {
      if (seq !== statsSeq) return
      set({ statsError: unexpectedError(error).message, statsLoading: false })
    }
  },

  refreshPlaylists: async () => {
    const seq = ++playlistsSeq
    set({ playlistsLoading: true })
    try {
      const response = await window.api.playlists.list()
      if (seq !== playlistsSeq) return
      if (response.ok) {
        set({ playlists: response.data, playlistsError: null, playlistsLoading: false })
      } else {
        set({ playlistsError: response.error.message, playlistsLoading: false })
      }
    } catch (error) {
      if (seq !== playlistsSeq) return
      set({ playlistsError: unexpectedError(error).message, playlistsLoading: false })
    }
  },

  refreshCore: async () => {
    await Promise.all([get().refreshCategories(), get().refreshStats(), get().refreshPlaylists()])
    set((state) => ({ dataVersion: state.dataVersion + 1 }))
  },

  navigate: (page) => {
    set({ page })
    storePage(page)
  },

  selectCategory: (categoryId) => {
    set({ selectedCategoryId: categoryId, page: 'problems' })
    storePage('problems')
    storeCategoryId(categoryId)
  },

  setFilters: (patch) => set((state) => ({ filters: { ...state.filters, ...patch } })),

  clearFilters: () =>
    set({ filters: { search: '', platform: '', difficulty: '', status: 'all' } }),

  focusProblemSearch: () => {
    set((state) => ({ page: 'problems', searchFocusTick: state.searchFocusTick + 1 }))
    storePage('problems')
  },

  openProblemDialog: (problemDialog) => set({ problemDialog }),
  closeProblemDialog: () => set({ problemDialog: null }),
  openCategoryDialog: (categoryDialog) => set({ categoryDialog }),
  closeCategoryDialog: () => set({ categoryDialog: null }),
  openImportDialog: (importDialog) => set({ importDialog }),
  closeImportDialog: () => set({ importDialog: null }),
  openTutorialsDialog: (tutorialsDialogProblem) => set({ tutorialsDialogProblem }),
  closeTutorialsDialog: () => set({ tutorialsDialogProblem: null }),

  addToast: (message, tone = 'info') => {
    const id = ++toastSeq
    set((state) => ({ toasts: [...state.toasts, { id, message, tone }] }))
    window.setTimeout(() => {
      get().dismissToast(id)
    }, 5500)
  },

  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }))
}))

export function describeUiError(error: UiError): string {
  return error.message
}
