import type { ProblemCategoryRef, ProblemWithRelations } from './problem'

/** Resume context for the practice workflow. */
export interface PracticeResume {
  lastAttempted: ProblemWithRelations | null
  /** ISO-8601 timestamp of the last recorded attempt, when available. */
  lastAttemptedAt: string | null
  /** Valid recorded category context. Null when absent or deleted. */
  category: ProblemCategoryRef | null
  /** Next pending problem in the relevant category (or overall when no category). */
  nextPending: ProblemWithRelations | null
  /** Category of the next pending problem. Null for the overall workspace. */
  nextPendingCategory: ProblemCategoryRef | null
}

export interface PracticeNextPending {
  category: ProblemCategoryRef | null
  problem: ProblemWithRelations | null
}
