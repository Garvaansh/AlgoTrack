import type { CategoryWithProgress, ProgressSummary } from './types/category'
import type {
  ProblemWithRelations,
  ProblemListFilters,
  TutorialSource,
  ProblemStats
} from './types/problem'
import type {
  CreateCategoryInput,
  UpdateCategoryInput
} from './schemas/category'
import type {
  CreateProblemInput,
  UpdateProblemInput,
  SetProblemSolvedInput,
  ProblemCategoryInput,
  SetProblemCategoriesInput
} from './schemas/problem'
import type {
  CreateProblemSourceInput,
  UpdateProblemSourceInput
} from './schemas/problem-source'
import type {
  ParsedYouTubePlaylistUrl,
  YouTubeConfigStatus,
  YouTubePlaylistResult
} from './types/youtube'

export const IPC_CHANNELS = {
  getAppVersion: 'app:get-version',
  testDatabaseConnection: 'db:test-connection',
  openExternalUrl: 'app:open-external',

  categoriesList: 'categories:list',
  categoriesGet: 'categories:get',
  categoriesCreate: 'categories:create',
  categoriesUpdate: 'categories:update',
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

  youtubeConfigurationStatus: 'youtube:configuration-status',
  youtubeParsePlaylistUrl: 'youtube:parse-playlist-url',
  youtubeFetchPlaylist: 'youtube:fetch-playlist'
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
  categories: {
    list: () => Promise<IpcResult<CategoryWithProgress[]>>
    get: (id: string) => Promise<IpcResult<CategoryWithProgress>>
    create: (input: CreateCategoryInput) => Promise<IpcResult<CategoryWithProgress>>
    update: (input: UpdateCategoryInput) => Promise<IpcResult<CategoryWithProgress>>
    delete: (id: string) => Promise<IpcResult<null>>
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
    parsePlaylistUrl: (input: string) => Promise<IpcResult<ParsedYouTubePlaylistUrl>>
    fetchPlaylist: (input: string) => Promise<IpcResult<YouTubePlaylistResult>>
  }
}

export type { ProgressSummary }
