export interface ProgressSummary {
  total: number
  solved: number
  pending: number
  /** Whole percent, 0 to 100. A collection with no items reports 0. */
  completionPercentage: number
}

export interface Category {
  id: string
  name: string
  /** ISO-8601 timestamp. */
  createdAt: string
  /** ISO-8601 timestamp. */
  updatedAt: string
}

export interface CategoryWithProgress extends Category {
  progress: ProgressSummary
}

export interface CategoryDeletePreview {
  categoryId: string
  name: string
  /** Problems linked to this category. */
  totalProblems: number
  /** Problems linked only to this category (no other category). */
  exclusiveProblems: number
  /** Exclusive problems that can be deleted (not used by a saved playlist). */
  deletableProblems: number
  /** Exclusive problems kept because a saved playlist uses them. */
  protectedProblems: number
}

export interface CategoryDeleteResult {
  categoryId: string
  name: string
  deletedProblems: number
  keptSharedProblems: number
  keptProtectedProblems: number
}

export function toProgressSummary(total: number, solved: number): ProgressSummary {
  const safeTotal = Number.isFinite(total) ? Math.max(0, Math.trunc(total)) : 0
  const safeSolved = Number.isFinite(solved)
    ? Math.min(Math.max(0, Math.trunc(solved)), safeTotal)
    : 0
  return {
    total: safeTotal,
    solved: safeSolved,
    pending: safeTotal - safeSolved,
    completionPercentage: safeTotal === 0 ? 0 : Math.round((safeSolved / safeTotal) * 100)
  }
}
