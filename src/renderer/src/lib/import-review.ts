import type { ConfirmImportInput } from '@shared/schemas/import'
import { isHttpUrl } from '../../../shared/url'
import type { Difficulty, ProblemPlatform } from '@shared/types/problem'
import type {
  ImportPreview,
  ImportPreviewEntry,
  ImportResolutionStatus
} from '@shared/types/import'

export interface CreateProblemDraftForm {
  title: string
  platform: ProblemPlatform | ''
  platformProblemId: string
  problemUrl: string
  difficulty: Difficulty | ''
}

export interface PickedProblemInfo {
  title: string
  platform: ProblemPlatform
  difficulty: Difficulty | null
  isSolved: boolean
  problemUrl: string | null
}

export type EntryDecisionState =
  | { action: 'undecided' }
  | { action: 'skip' }
  | { action: 'use_existing'; problemId: string; picked?: PickedProblemInfo }
  | { action: 'create_problem'; draft: CreateProblemDraftForm }

export type PreviewFilter = 'all' | ImportResolutionStatus | 'needs_review'

export type DecisionsMap = Record<string, EntryDecisionState>

const UNDECIDED: EntryDecisionState = { action: 'undecided' }
const SKIP: EntryDecisionState = { action: 'skip' }

/** Stable client key across fresh previews of the same playlist items. */
export function entryKey(entry: ImportPreviewEntry): string {
  if (entry.playlistItemId) return entry.playlistItemId
  return `${entry.videoId ?? 'no-video'}:${entry.position ?? 'no-position'}`
}

export function emptyDraft(): CreateProblemDraftForm {
  return { title: '', platform: '', platformProblemId: '', problemUrl: '', difficulty: '' }
}

export function draftFromEntry(entry: ImportPreviewEntry): CreateProblemDraftForm {
  const link = entry.explicitProblemLinks.length === 1 ? entry.explicitProblemLinks[0] : null
  return {
    title: '',
    platform: link?.platform ?? '',
    platformProblemId: '',
    problemUrl: link?.canonicalUrl ?? '',
    difficulty: ''
  }
}

export function defaultDecision(entry: ImportPreviewEntry): EntryDecisionState {
  if (entry.availability === 'unavailable' || !entry.videoId) return SKIP
  return UNDECIDED
}

export function initialDecisions(preview: ImportPreview): DecisionsMap {
  const decisions: DecisionsMap = {}
  for (const entry of preview.entries) {
    decisions[entryKey(entry)] = defaultDecision(entry)
  }
  return decisions
}

/**
 * Keep user decisions when a fresh preview replaces an expired one.
 * Entries are matched by playlist item id (or video/position fallback).
 * Unavailable entries are always locked to skip.
 */
export function remapDecisions(previous: DecisionsMap, preview: ImportPreview): DecisionsMap {
  const decisions: DecisionsMap = {}
  for (const entry of preview.entries) {
    const key = entryKey(entry)
    if (entry.availability === 'unavailable' || !entry.videoId) {
      decisions[key] = SKIP
      continue
    }
    const kept = previous[key]
    if (!kept) {
      decisions[key] = UNDECIDED
    } else if (kept.action === 'use_existing' && !kept.problemId) {
      decisions[key] = UNDECIDED
    } else if (kept.action === 'create_problem') {
      decisions[key] = { action: 'create_problem', draft: { ...kept.draft } }
    } else {
      decisions[key] = { ...kept }
    }
  }
  return decisions
}

export function needsReview(entry: ImportPreviewEntry): boolean {
  if (entry.resolutionStatus === 'existing_problem') {
    return !entry.existingProblem
  }
  return (
    entry.resolutionStatus === 'explicit_reference' ||
    entry.resolutionStatus === 'ambiguous' ||
    entry.resolutionStatus === 'unresolved' ||
    entry.resolutionStatus === 'conflict'
  )
}

export function decisionNeedsDetails(decision: EntryDecisionState | undefined): boolean {
  if (!decision) return false
  if (decision.action === 'create_problem') {
    if (decision.draft.title.trim().length === 0) return true
    const url = decision.draft.problemUrl.trim()
    return url.length > 0 && !isHttpUrl(url)
  }
  if (decision.action === 'use_existing') {
    return decision.problemId.trim().length === 0
  }
  return false
}

/** Entries that need a user decision or more information. */
export function entryNeedsAttention(
  entry: ImportPreviewEntry,
  decision: EntryDecisionState | undefined
): boolean {
  if (entry.availability === 'unavailable' || !entry.videoId) return false
  const state = decision ?? UNDECIDED
  if (decisionNeedsDetails(state)) return true
  return needsReview(entry) && state.action === 'undecided'
}

export interface DecisionSummary {
  totalEntries: number
  selectedEntries: number
  useExistingEntries: number
  createEntries: number
  uniqueExistingProblems: number
  skippedEntries: number
  explicitlySkippedEntries: number
  undecidedEntries: number
  unavailableEntries: number
  missingDetailsEntries: number
  reliableUndecidedEntries: number
  undecidedAvailableEntries: number
}

export function summarizeDecisions(preview: ImportPreview, decisions: DecisionsMap): DecisionSummary {
  let selectedEntries = 0
  let useExistingEntries = 0
  let createEntries = 0
  let skippedEntries = 0
  let explicitlySkippedEntries = 0
  let undecidedEntries = 0
  let unavailableEntries = 0
  let missingDetailsEntries = 0
  let reliableUndecidedEntries = 0
  let undecidedAvailableEntries = 0
  const existingIds = new Set<string>()

  for (const entry of preview.entries) {
    const key = entryKey(entry)
    const state = decisions[key] ?? defaultDecision(entry)
    if (entry.availability === 'unavailable' || !entry.videoId) {
      unavailableEntries += 1
      skippedEntries += 1
      continue
    }
    if (state.action === 'use_existing') {
      if (!state.problemId) {
        missingDetailsEntries += 1
      }
      selectedEntries += 1
      useExistingEntries += 1
      if (state.problemId) existingIds.add(state.problemId)
      continue
    }
    if (state.action === 'create_problem') {
      selectedEntries += 1
      createEntries += 1
      if (!state.draft.title.trim()) missingDetailsEntries += 1
      continue
    }
    if (state.action === 'skip') {
      skippedEntries += 1
      explicitlySkippedEntries += 1
      continue
    }
    undecidedEntries += 1
    skippedEntries += 1
    undecidedAvailableEntries += 1
    if (entry.resolutionStatus === 'existing_problem' && entry.existingProblem) {
      reliableUndecidedEntries += 1
    }
  }

  return {
    totalEntries: preview.entries.length,
    selectedEntries,
    useExistingEntries,
    createEntries,
    uniqueExistingProblems: existingIds.size,
    skippedEntries,
    explicitlySkippedEntries,
    undecidedEntries,
    unavailableEntries,
    missingDetailsEntries,
    reliableUndecidedEntries,
    undecidedAvailableEntries
  }
}

/** Select all reliable existing matches that are still undecided. */
export function applyReliableMatches(
  preview: ImportPreview,
  decisions: DecisionsMap
): DecisionsMap {
  const next: DecisionsMap = { ...decisions }
  for (const entry of preview.entries) {
    const key = entryKey(entry)
    const state = decisions[key] ?? defaultDecision(entry)
    if (
      state.action === 'undecided' &&
      entry.availability !== 'unavailable' &&
      entry.videoId &&
      entry.resolutionStatus === 'existing_problem' &&
      entry.existingProblem
    ) {
      next[key] = { action: 'use_existing', problemId: entry.existingProblem.id }
    }
  }
  return next
}

/** Mark all still-undecided available entries as explicitly skipped. */
export function skipUndecided(preview: ImportPreview, decisions: DecisionsMap): DecisionsMap {
  const next: DecisionsMap = { ...decisions }
  for (const entry of preview.entries) {
    const key = entryKey(entry)
    const state = decisions[key] ?? defaultDecision(entry)
    if (state.action === 'undecided') next[key] = SKIP
  }
  return next
}

export function filterPreviewEntries(
  entries: ImportPreviewEntry[],
  query: string,
  filter: PreviewFilter
): ImportPreviewEntry[] {
  const trimmed = query.trim().toLowerCase()
  return entries.filter((entry) => {
    if (filter === 'needs_review') {
      if (!needsReview(entry)) return false
    } else if (filter !== 'all' && entry.resolutionStatus !== filter) {
      return false
    }
    if (!trimmed) return true
    const haystack = [
      entry.originalTitle ?? '',
      entry.videoId ?? '',
      entry.position !== null ? String(entry.position) : '',
      entry.existingProblem?.title ?? '',
      ...entry.explicitProblemLinks.flatMap((link) => [link.canonicalUrl, link.originalUrl])
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(trimmed)
  })
}

/**
 * Next entry needing user attention in preview order, starting after `afterKey`.
 * Returns null when nothing needs attention.
 */
export function findNextAttentionKey(
  entries: ImportPreviewEntry[],
  decisions: DecisionsMap,
  afterKey: string | null
): string | null {
  const candidates = entries.filter((entry) =>
    entryNeedsAttention(entry, decisions[entryKey(entry)])
  )
  if (candidates.length === 0) return null
  if (afterKey) {
    const index = entries.findIndex((entry) => entryKey(entry) === afterKey)
    if (index >= 0) {
      const after = candidates.find((entry) => entries.indexOf(entry) > index)
      if (after) return entryKey(after)
    }
  }
  return entryKey(candidates[0])
}

/** Build the exact confirmation payload sent to the backend. */
export function buildConfirmDecisions(
  preview: ImportPreview,
  decisions: DecisionsMap
): ConfirmImportInput['decisions'] {
  const list: ConfirmImportInput['decisions'] = []
  for (const entry of preview.entries) {
    const key = entryKey(entry)
    const state = decisions[key] ?? defaultDecision(entry)
    if (entry.availability === 'unavailable' || !entry.videoId) {
      list.push({ entryId: entry.entryId, action: 'skip' })
      continue
    }
    if (state.action === 'undecided') continue
    if (state.action === 'skip') {
      list.push({ entryId: entry.entryId, action: 'skip' })
      continue
    }
    if (state.action === 'use_existing') {
      if (!state.problemId) continue
      list.push({
        entryId: entry.entryId,
        action: 'use_existing',
        problemId: state.problemId
      })
      continue
    }
    list.push({
      entryId: entry.entryId,
      action: 'create_problem',
      problem: {
        title: state.draft.title.trim(),
        platform: state.draft.platform || '',
        platformProblemId: state.draft.platformProblemId.trim() || null,
        problemUrl: state.draft.problemUrl.trim() || null,
        difficulty: state.draft.difficulty || null
      }
    })
  }
  return list
}
