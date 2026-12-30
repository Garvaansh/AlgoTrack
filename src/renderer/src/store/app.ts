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
import {
  buildWatchUrl,
  normalizeYouTubeVideoId,
  parseYouTubeVideoUrl
} from '../../../shared/youtube-video'
import { unexpectedError, type UiError } from '@/lib/errors'
import {
  SIDEBAR_STORAGE_KEY,
  locationsEqual,
  pageLocation,
  popHistory,
  pushHistory,
  readBooleanPreference,
  writeBooleanPreference,
  type NavLocation,
  type StudyLocation
} from '@/lib/navigation'

export type Page = 'dashboard' | 'problems' | 'categories' | 'playlists' | 'settings' | 'study'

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
  categoryId?: string | null
}

export interface CategoryDialogState {
  mode: 'create' | 'edit'
  category?: CategoryWithProgress
  selectOnCreate?: boolean
}

export interface ImportDialogState {
  mode: 'import' | 'resync'
  /** Primary destination inferred from the entry point. */
  destination?: 'playlist' | 'problems'
  /** Existing saved playlist for resync or problem import from a playlist. */
  playlist?: PlaylistSummary
  categoryId?: string | null
  /** Category entry points require a category for imported problems. */
  requireCategory?: boolean
}

export interface ToastItem {
  id: number
  message: string
  tone: 'info' | 'error'
}

export interface TutorialOpenInput {
  videoUrl?: string | null
  videoId?: string | null
  title: string
  problemId?: string | null
  problemTitle?: string | null
  playlistId?: string | null
  entryId?: string | null
}

interface AppState {
  bootstrapping: boolean
  dbStatus: DbStatus
  appVersion: string
  youtubeConfigured: boolean | null
  embeddedPlayback: boolean

  page: Page
  selectedCategoryId: string | null
  selectedPlaylistId: string | null
  study: StudyLocation | null
  history: NavLocation[]
  sidebarExpanded: boolean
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
  refreshPreferences: () => Promise<void>
  setEmbeddedPlayback: (enabled: boolean) => Promise<boolean>
  refreshCategories: () => Promise<void>
  refreshStats: () => Promise<void>
  refreshPlaylists: () => Promise<void>
  refreshCore: () => Promise<void>
  navigate: (page: Exclude<Page, 'study'>) => void
  openPlaylist: (playlistId: string) => void
  openStudy: (location: StudyLocation) => void
  openTutorial: (input: TutorialOpenInput) => Promise<void>
  goBack: () => void
  toggleSidebar: () => void
  setSidebarExpanded: (expanded: boolean) => void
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

function getStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function readStoredPage(): Exclude<Page, 'study'> | null {
  try {
    const value = window.localStorage.getItem(PAGE_STORAGE_KEY)
    return PAGES.includes(value as Page) ? (value as Exclude<Page, 'study'>) : null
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
    if (page === 'study') return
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

function toLocation(state: AppState): NavLocation {
  if (state.page === 'study') {
    return {
      page: 'study',
      categoryId: null,
      playlistId: state.study?.playlistId ?? null,
      study: state.study
    }
  }
  if (state.page === 'playlists') {
    return { page: 'playlists', categoryId: null, playlistId: state.selectedPlaylistId }
  }
  return { page: state.page, categoryId: state.selectedCategoryId }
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
  embeddedPlayback: true,

  page: 'dashboard',
  selectedCategoryId: null,
  selectedPlaylistId: null,
  study: null,
  history: [],
  sidebarExpanded: readBooleanPreference(getStorage(), SIDEBAR_STORAGE_KEY, true),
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

    await Promise.all([
      get().refreshYouTubeStatus(),
      get().refreshPreferences(),
      get().refreshCore()
    ])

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
      selectedPlaylistId: null,
      study: null,
      history: [],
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
        await Promise.all([
          get().refreshYouTubeStatus(),
          get().refreshPreferences(),
          get().refreshCore()
        ])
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

  refreshPreferences: async () => {
    try {
      const response = await window.api.preferences.get()
      if (response.ok) set({ embeddedPlayback: response.data.embeddedPlayback })
    } catch {
      // Keep default preference value.
    }
  },

  setEmbeddedPlayback: async (enabled) => {
    try {
      const response = await window.api.preferences.setEmbeddedPlayback({ enabled })
      if (response.ok) {
        set({ embeddedPlayback: response.data.embeddedPlayback })
        return response.data.embeddedPlayback
      }
      get().addToast(response.error.message, 'error')
    } catch {
      get().addToast('Could not save the playback preference.', 'error')
    }
    return get().embeddedPlayback
  },

  refreshCategories: async () => {
    const seq = ++categoriesSeq
    set({ categoriesLoading: true })
    try {
      const response = await window.api.categories.list()
      if (seq !== categoriesSeq) return
      if (response.ok) {
        const selected = get().selectedCategoryId
        const stillExists = selected
          ? response.data.some((category) => category.id === selected)
          : true
        if (!stillExists) storeCategoryId(null)
        set((state) => ({
          categories: response.data,
          categoriesError: null,
          categoriesLoading: false,
          ...(stillExists
            ? {}
            : {
                selectedCategoryId: null,
                history: state.history.filter((entry) => entry.categoryId !== selected)
              })
        }))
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
        set((state) => ({
          playlists: response.data,
          playlistsError: null,
          playlistsLoading: false,
          selectedPlaylistId:
            state.selectedPlaylistId &&
            !response.data.some((playlist) => playlist.id === state.selectedPlaylistId)
              ? null
              : state.selectedPlaylistId
        }))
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
    const state = get()
    const current = toLocation(state)
    const next: NavLocation = pageLocation(page, state.selectedCategoryId)
    if (locationsEqual(current, next)) return
    set({
      history: pushHistory(state.history, current, next),
      page,
      ...(page === 'problems' ? { selectedCategoryId: null } : {}),
      ...(page === 'playlists' ? { selectedPlaylistId: null } : {}),
      study: null
    })
    storePage(page)
    if (page === 'problems') storeCategoryId(null)
  },

  openPlaylist: (playlistId) => {
    const state = get()
    const current = toLocation(state)
    const next: NavLocation = { page: 'playlists', categoryId: null, playlistId }
    if (locationsEqual(current, next)) return
    set({
      history: pushHistory(state.history, current, next),
      page: 'playlists',
      selectedPlaylistId: playlistId,
      selectedCategoryId: null,
      study: null
    })
    storePage('playlists')
  },

  openStudy: (location) => {
    const state = get()
    const current = toLocation(state)
    const next: NavLocation = {
      page: 'study',
      categoryId: null,
      playlistId: location.playlistId,
      study: location
    }
    set({
      history: pushHistory(state.history, current, next),
      page: 'study',
      study: location
    })
  },

  openTutorial: async (input) => {
    const videoId =
      normalizeYouTubeVideoId(input.videoId) ?? parseYouTubeVideoUrl(input.videoUrl ?? null)
    const externalUrl = input.videoUrl?.trim() || (videoId ? buildWatchUrl(videoId) : null) || null
    if (videoId && get().embeddedPlayback) {
      const problemTitle = input.problemTitle ?? null
      get().openStudy({
        videoId,
        videoUrl: externalUrl ?? buildWatchUrl(videoId) ?? '',
        title: problemTitle ?? input.title,
        youtubeTitle: input.title,
        problemId: input.problemId ?? null,
        problemTitle,
        playlistId: input.playlistId ?? null,
        entryId: input.entryId ?? null
      })
      return
    }
    if (!externalUrl) {
      get().addToast('This tutorial has no valid link.', 'error')
      return
    }
    try {
      const response = await window.api.openExternalUrl(externalUrl)
      if (!response.ok) get().addToast(response.error.message, 'error')
    } catch {
      get().addToast('Could not open the tutorial.', 'error')
    }
  },

  goBack: () => {
    const state = get()
    const validCategories = new Set(state.categories.map((category) => category.id))
    const validPlaylists = new Set(state.playlists.map((playlist) => playlist.id))
    const popped = popHistory(state.history, validCategories, validPlaylists)
    if (!popped.location) return
    const location = popped.location
    set({
      history: popped.remaining,
      page: location.page,
      selectedCategoryId:
        location.page === 'problems' ? location.categoryId : state.selectedCategoryId,
      selectedPlaylistId:
        location.page === 'playlists' || location.page === 'study'
          ? location.page === 'study'
            ? (location.study?.playlistId ?? null)
            : (location.playlistId ?? null)
          : null,
      study: location.page === 'study' ? (location.study ?? null) : null
    })
    if (location.page === 'problems') {
      storeCategoryId(location.categoryId)
    }
    if (location.page !== 'study') storePage(location.page)
  },

  toggleSidebar: () => {
    const next = !get().sidebarExpanded
    writeBooleanPreference(getStorage(), SIDEBAR_STORAGE_KEY, next)
    set({ sidebarExpanded: next })
  },

  setSidebarExpanded: (expanded) => {
    writeBooleanPreference(getStorage(), SIDEBAR_STORAGE_KEY, expanded)
    set({ sidebarExpanded: expanded })
  },

  selectCategory: (categoryId) => {
    const state = get()
    const current = toLocation(state)
    const next: NavLocation = { page: 'problems', categoryId }
    if (locationsEqual(current, next)) return
    set({
      history: pushHistory(state.history, current, next),
      selectedCategoryId: categoryId,
      selectedPlaylistId: null,
      study: null,
      page: 'problems'
    })
    storePage('problems')
    storeCategoryId(categoryId)
  },

  setFilters: (patch) => set((state) => ({ filters: { ...state.filters, ...patch } })),

  clearFilters: () => set({ filters: { search: '', platform: '', difficulty: '', status: 'all' } }),

  focusProblemSearch: () => {
    const state = get()
    const current = toLocation(state)
    const next: NavLocation = { page: 'problems', categoryId: state.selectedCategoryId }
    set({
      history:
        state.page === 'problems' ? state.history : pushHistory(state.history, current, next),
      page: 'problems',
      searchFocusTick: state.searchFocusTick + 1
    })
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
