import type { ProgressSummary } from './category'

export const PROBLEM_PLATFORMS = [
  'leetcode',
  'geeksforgeeks',
  'code360',
  'other',
  'unspecified'
] as const

export type ProblemPlatform = (typeof PROBLEM_PLATFORMS)[number]

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const

export type Difficulty = (typeof DIFFICULTIES)[number]

export interface Problem {
  id: string
  title: string
  normalizedTitle: string
  platform: ProblemPlatform
  platformProblemId: string | null
  slug: string | null
  problemUrl: string | null
  difficulty: Difficulty | null
  isSolved: boolean
  /** ISO-8601 timestamp. */
  solvedAt: string | null
  /** ISO-8601 timestamp. */
  lastAttemptedAt: string | null
  /** ISO-8601 timestamp. */
  createdAt: string
  /** ISO-8601 timestamp. */
  updatedAt: string
}

export interface ProblemCategoryRef {
  id: string
  name: string
}

export interface TutorialSource {
  id: string
  problemId: string
  playlistId: string | null
  youtubeVideoId: string | null
  videoUrl: string | null
  position: number | null
  /** ISO-8601 timestamp. */
  createdAt: string
}

export interface ProblemWithRelations extends Problem {
  categories: ProblemCategoryRef[]
  sources: TutorialSource[]
}

export type ProblemStatusFilter = 'all' | 'solved' | 'pending'

export type DifficultyFilter = Difficulty | 'unknown'

export interface ProblemListFilters {
  search?: string
  categoryId?: string
  uncategorized?: boolean
  platform?: ProblemPlatform
  difficulty?: DifficultyFilter
  status?: ProblemStatusFilter
}

export type ProblemStats = ProgressSummary

export type ConflictField = 'problemUrl' | 'platformProblemId'

/** Safe summary of an existing problem returned with a duplicate conflict. */
export interface ProblemConflictRef {
  id: string
  title: string
  platform: ProblemPlatform
  difficulty: Difficulty | null
  problemUrl: string | null
  isSolved: boolean
}

export interface ProblemConflictDetails {
  conflictFields: ConflictField[]
  existingProblems: ProblemConflictRef[]
}
