import type {
  CategoryDeletePreview,
  CategoryDeleteResult,
  CategoryWithProgress,
  ProgressSummary
} from './types/category'
import type {
  ProblemWithRelations,
  ProblemListFilters,
  TutorialSource,
  ProblemStats
} from './types/problem'
import type {
  CreateCategoryInput,
  DeleteCategoryInput,
  UpdateCategoryInput
} from './schemas/category'
import type {
  CreateProblemInput,
  UpdateProblemInput,
  SetProblemSolvedInput,
  ProblemCategoryInput,
  SetProblemCategoriesInput
} from './schemas/problem'
import type { CreateProblemSourceInput, UpdateProblemSourceInput } from './schemas/problem-source'
import type {
  ParsedYouTubePlaylistUrl,
  YouTubeConfigStatus,
  YouTubeConnectionStatus,
  YouTubePlaylistResult
} from './types/youtube'
import type { PracticeNextPending, PracticeResume } from './types/practice'
import type {
  DeletePlaylistLocalDataResult,
  PlaylistDetail,
  PlaylistEntryView,
  PlaylistSummary
} from './types/playlist'
import type { ImportPreview, ImportResult } from './types/import'
import type { AppPreferences, SetEmbeddedPlaybackInput } from './types/preferences'
import type {
  SetPlaylistEntryWatchedInput,
  RemovePlaylistFromCategoryInput
} from './schemas/playlist'
import type { PrepareImportInput, PrepareResyncInput, ConfirmImportInput } from './schemas/import'
import type { GetNextPendingInput, RecordAttemptInput } from './schemas/practice'

export const IPC_CHANNELS = {
  getAppVersion: 'app:get-version',
  testDatabaseConnection: 'db:test-connection',
  openExternalUrl: 'app:open-external',
  copyText: 'app:copy-text',

  categoriesList: 'categories:list',
  categoriesGet: 'categories:get',
  categoriesCreate: 'categories:create',
  categoriesUpdate: 'categories:update',
  categoriesDeletePreview: 'categories:delete-preview',
  categoriesDelete: 'categories:delete',

  problemsList: 'problems:list',
  problemsGet: 'problems:get',
  problemsCreate: 'problems:create',
  problemsUpdate: 'problems:update',
  problemsDelete: 'problems:delete',
  problemsSetSolved: 'problems:set-solved',
  problemsAddToCategory: 'problems:add-to-category',
  problemsRemoveFromCategory: 'problems:remove-from-category',
  problemsSetCategories: 'problems:set-categories',
  problemsStats: 'problems:stats',

  problemSourcesList: 'problem-sources:list',
  problemSourcesCreate: 'problem-sources:create',
  problemSourcesUpdate: 'problem-sources:update',
  problemSourcesDelete: 'problem-sources:delete',

  playlistsList: 'playlists:list',
  playlistsGet: 'playlists:get',
  playlistsGetDetail: 'playlists:get-detail',
  playlistsListForCategory: 'playlists:list-for-category',
  playlistsRemoveFromCategory: 'playlists:remove-from-category',
  playlistsDeleteLocalData: 'playlists:delete-local-data',
  playlistsSetEntryWatched: 'playlists:set-entry-watched',

  preferencesGet: 'preferences:get',
  preferencesSetEmbeddedPlayback: 'preferences:set-embedded-playback',

  importsPrepare: 'imports:prepare',
  importsConfirm: 'imports:confirm',
  importsCancelPreview: 'imports:cancel-preview',
  importsPrepareResync: 'imports:prepare-resync',

  youtubeConfigurationStatus: 'youtube:configuration-status',
  youtubeTestConnection: 'youtube:test-connection',
  youtubeParsePlaylistUrl: 'youtube:parse-playlist-url',
  youtubeFetchPlaylist: 'youtube:fetch-playlist',

  practiceRecordAttempt: 'practice:record-attempt',
  practiceGetResume: 'practice:get-resume',
  practiceGetNextPending: 'practice:get-next-pending'
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

export type IpcErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'FORBIDDEN'
  | 'INTERNAL_ERROR'
  | 'YOUTUBE_NOT_CONFIGURED'
  | 'YOUTUBE_PLAYLIST_UNAVAILABLE'
  | 'YOUTUBE_QUOTA_EXCEEDED'
  | 'YOUTUBE_NETWORK_ERROR'
  | 'YOUTUBE_API_ERROR'
  | 'IMPORT_PREVIEW_EXPIRED'
  | 'IMPORT_PREVIEW_INCOMPLETE'
  | 'IMPORT_PREVIEW_COMPLETED'

export interface IpcSuccess<T> {
  ok: true
  data: T
}

export interface IpcFailure {
  ok: false
  error: {
    code: string
    message: string
    /** Optional safe structured context, for example duplicate conflict details. */
    details?: unknown
  }
}

export type IpcResult<T> = IpcSuccess<T> | IpcFailure

export interface DbConnectionResult {
  connected: boolean
  message: string
}

export interface AlgoTrackApi {
  getAppVersion: () => Promise<IpcResult<string>>
  testDatabaseConnection: () => Promise<IpcResult<DbConnectionResult>>
  openExternalUrl: (url: string) => Promise<IpcResult<null>>
  copyText: (text: string) => Promise<IpcResult<null>>
  categories: {
    list: () => Promise<IpcResult<CategoryWithProgress[]>>
    get: (id: string) => Promise<IpcResult<CategoryWithProgress>>
    create: (input: CreateCategoryInput) => Promise<IpcResult<CategoryWithProgress>>
    update: (input: UpdateCategoryInput) => Promise<IpcResult<CategoryWithProgress>>
    deletePreview: (id: string) => Promise<IpcResult<CategoryDeletePreview>>
    delete: (input: DeleteCategoryInput) => Promise<IpcResult<CategoryDeleteResult>>
  }
  problems: {
    list: (filters?: ProblemListFilters) => Promise<IpcResult<ProblemWithRelations[]>>
    get: (id: string) => Promise<IpcResult<ProblemWithRelations>>
    create: (input: CreateProblemInput) => Promise<IpcResult<ProblemWithRelations>>
    update: (input: UpdateProblemInput) => Promise<IpcResult<ProblemWithRelations>>
    delete: (id: string) => Promise<IpcResult<null>>
    setSolved: (input: SetProblemSolvedInput) => Promise<IpcResult<ProblemWithRelations>>
    addToCategory: (input: ProblemCategoryInput) => Promise<IpcResult<ProblemWithRelations>>
    removeFromCategory: (input: ProblemCategoryInput) => Promise<IpcResult<ProblemWithRelations>>
    setCategories: (input: SetProblemCategoriesInput) => Promise<IpcResult<ProblemWithRelations>>
    stats: () => Promise<IpcResult<ProblemStats>>
  }
  problemSources: {
    list: (problemId: string) => Promise<IpcResult<TutorialSource[]>>
    create: (input: CreateProblemSourceInput) => Promise<IpcResult<TutorialSource>>
    update: (input: UpdateProblemSourceInput) => Promise<IpcResult<TutorialSource>>
    delete: (id: string) => Promise<IpcResult<null>>
  }
  youtube: {
    getConfigurationStatus: () => Promise<IpcResult<YouTubeConfigStatus>>
    testConnection: () => Promise<IpcResult<YouTubeConnectionStatus>>
    parsePlaylistUrl: (input: string) => Promise<IpcResult<ParsedYouTubePlaylistUrl>>
    fetchPlaylist: (input: string) => Promise<IpcResult<YouTubePlaylistResult>>
  }
  practice: {
    recordAttempt: (input: RecordAttemptInput) => Promise<IpcResult<ProblemWithRelations>>
    getResume: () => Promise<IpcResult<PracticeResume>>
    getNextPending: (input?: GetNextPendingInput) => Promise<IpcResult<PracticeNextPending>>
  }
  playlists: {
    list: () => Promise<IpcResult<PlaylistSummary[]>>
    get: (id: string) => Promise<IpcResult<PlaylistSummary>>
    getDetail: (id: string) => Promise<IpcResult<PlaylistDetail>>
    listForCategory: (categoryId: string) => Promise<IpcResult<PlaylistSummary[]>>
    removeFromCategory: (input: RemovePlaylistFromCategoryInput) => Promise<IpcResult<null>>
    deleteLocalData: (id: string) => Promise<IpcResult<DeletePlaylistLocalDataResult>>
    setEntryWatched: (input: SetPlaylistEntryWatchedInput) => Promise<IpcResult<PlaylistEntryView>>
  }
  preferences: {
    get: () => Promise<IpcResult<AppPreferences>>
    setEmbeddedPlayback: (input: SetEmbeddedPlaybackInput) => Promise<IpcResult<AppPreferences>>
  }
  imports: {
    prepare: (input: PrepareImportInput) => Promise<IpcResult<ImportPreview>>
    confirm: (input: ConfirmImportInput) => Promise<IpcResult<ImportResult>>
    cancelPreview: (previewId: string) => Promise<IpcResult<null>>
    prepareResync: (input: PrepareResyncInput) => Promise<IpcResult<ImportPreview>>
  }
}

export type { ProgressSummary, PlaylistDetail, AppPreferences }
