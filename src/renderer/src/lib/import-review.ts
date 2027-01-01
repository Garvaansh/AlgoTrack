import type { ConfirmImportInput } from '@shared/schemas/import'
import { isHttpUrl } from '../../../shared/url'
import { formatSlugToTitle, slugFromProblemUrl } from '../../../shared/problem-title'
import { preferredProblemLink } from '../../../shared/problem-candidate'
import type { Difficulty, ProblemPlatform } from '@shared/types/problem'
import type {
  ImportPreview,
  ImportPreviewEntry,
  ImportResolutionStatus
} from '@shared/types/import'
import type { ExtractedProblemLink } from '@shared/types/youtube'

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

export type TitleSuggestionSource = 'existing' | 'slug' | 'youtube' | 'none'

export interface EntryTitleSuggestion {
  title: string
  source: TitleSuggestionSource
}

const UNDECIDED: EntryDecisionState = { action: 'undecided' }
const SKIP: EntryDecisionState = { action: 'skip' }

/** Stable client key across fresh previews of the same playlist items. */
export function entryKey(entry: ImportPreviewEntry): string {
  if (entry.playlistItemId) return entry.playlistItemId
  return `${entry.videoId ?? 'no-video'}:${entry.position ?? 'no-position'}`
}

function isUnavailable(entry: ImportPreviewEntry): boolean {
  return entry.availability === 'unavailable' || !entry.videoId
}

/** True when another distinct video in this preview references the same problem URL. */
export function isSharedReferenceEntry(entry: ImportPreviewEntry): boolean {
  return (entry.sharedReferences?.length ?? 0) > 0
}

/** The link used for title suggestion and drafts: recommended, or the only link. */
export function effectiveProblemLink(entry: ImportPreviewEntry): ExtractedProblemLink | null {
  return preferredProblemLink(
    entry.originalTitle,
    entry.explicitProblemLinks,
    entry.recommendedLink?.canonicalUrl
  )
}

function sharedForSelectedLink(entry: ImportPreviewEntry): boolean {
  const link = effectiveProblemLink(entry)
  if (!link) return isSharedReferenceEntry(entry)
  return (entry.sharedReferences ?? []).some(
    (reference) => reference.canonicalUrl === link.canonicalUrl
  )
}

export function emptyDraft(): CreateProblemDraftForm {
  return { title: '', platform: '', platformProblemId: '', problemUrl: '', difficulty: '' }
}

/**
 * Title shown for an entry before any manual edit:
 * 1. Existing canonical problem title.
 * 2. Title suggestion from a recognized coding problem URL slug.
 * 3. Original YouTube title as a provisional editable label.
 */
export function suggestEntryTitle(entry: ImportPreviewEntry): EntryTitleSuggestion {
  if (entry.existingProblem?.title) {
    return { title: entry.existingProblem.title, source: 'existing' }
  }
  const link = effectiveProblemLink(entry)
  const slugTitle = link ? formatSlugToTitle(slugFromProblemUrl(link.canonicalUrl)) : null
  if (slugTitle) return { title: slugTitle, source: 'slug' }
  const original = entry.originalTitle?.trim()
  if (original) return { title: original, source: 'youtube' }
  return { title: '', source: 'none' }
}

export function draftFromEntry(entry: ImportPreviewEntry): CreateProblemDraftForm {
  const link = effectiveProblemLink(entry)
  const suggestion = suggestEntryTitle(entry)
  return {
    title: suggestion.source === 'existing' ? '' : suggestion.title,
    platform: link?.platform ?? '',
    platformProblemId: '',
    problemUrl: link?.canonicalUrl ?? '',
    difficulty: ''
  }
}

/** True when a single clear problem reference can become a ready new problem draft. */
export function canAutoCreate(entry: ImportPreviewEntry): boolean {
  if (isUnavailable(entry)) return false
  if (entry.resolutionStatus !== 'explicit_reference') return false
  const link = effectiveProblemLink(entry)
  if (!link) return false
  if (entry.explicitProblemLinks.length > 1 && !entry.recommendedLink) return false
  if (sharedForSelectedLink(entry)) return false
  return formatSlugToTitle(slugFromProblemUrl(link.canonicalUrl)) !== null
}

/** Safe automatic decision for an entry. Ambiguous, conflicting, and shared references stay undecided. */
export function autoDecision(entry: ImportPreviewEntry): EntryDecisionState {
  if (isUnavailable(entry)) return SKIP
  if (entry.resolutionStatus === 'existing_problem' && entry.existingProblem) {
    return { action: 'use_existing', problemId: entry.existingProblem.id }
  }
  if (canAutoCreate(entry)) {
    return { action: 'create_problem', draft: draftFromEntry(entry) }
  }
  return UNDECIDED
}

export function defaultDecision(entry: ImportPreviewEntry): EntryDecisionState {
  if (isUnavailable(entry)) return SKIP
  return UNDECIDED
}

/** Initial review decisions: reliable matches and ready single-reference drafts are preselected. */
export function initialDecisions(preview: ImportPreview): DecisionsMap {
  const decisions: DecisionsMap = {}
  for (const entry of preview.entries) {
    decisions[entryKey(entry)] = autoDecision(entry)
  }
  return decisions
}

/**
 * Keep user decisions when a fresh preview replaces an expired one.
 * Entries are matched by playlist item id (or video/position fallback).
 * Unavailable entries are always locked to skip. New entries get automatic decisions.
 */
export function remapDecisions(previous: DecisionsMap, preview: ImportPreview): DecisionsMap {
  const decisions: DecisionsMap = {}
  for (const entry of preview.entries) {
    const key = entryKey(entry)
    if (isUnavailable(entry)) {
      decisions[key] = SKIP
      continue
    }
    const kept = previous[key]
    if (!kept) {
      decisions[key] = autoDecision(entry)
    } else if (kept.action === 'use_existing' && !kept.problemId) {
      decisions[key] = autoDecision(entry)
    } else if (kept.action === 'create_problem') {
      decisions[key] = { action: 'create_problem', draft: { ...kept.draft } }
    } else {
      decisions[key] = { ...kept }
    }
  }
  return decisions
}

/** Entries that are exceptions and need a user decision or detail fix. */
export function needsReview(entry: ImportPreviewEntry): boolean {
  if (isUnavailable(entry)) return false
  if (entry.resolutionStatus === 'existing_problem') return !entry.existingProblem
  if (entry.resolutionStatus === 'explicit_reference') {
    return sharedForSelectedLink(entry) || !canAutoCreate(entry)
  }
  return true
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
  if (isUnavailable(entry)) return false
  const state = decision ?? autoDecision(entry)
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
  readyNewDraftEntries: number
  readyUndecidedEntries: number
  undecidedAvailableEntries: number
  sharedReferenceEntries: number
}

export function summarizeDecisions(
  preview: ImportPreview,
  decisions: DecisionsMap
): DecisionSummary {
  let selectedEntries = 0
  let useExistingEntries = 0
  let createEntries = 0
  let skippedEntries = 0
  let explicitlySkippedEntries = 0
  let undecidedEntries = 0
  let unavailableEntries = 0
  let missingDetailsEntries = 0
  let reliableUndecidedEntries = 0
  let readyNewDraftEntries = 0
  let readyUndecidedEntries = 0
  let undecidedAvailableEntries = 0
  let sharedReferenceEntries = 0
  const existingIds = new Set<string>()

  for (const entry of preview.entries) {
    const key = entryKey(entry)
    const state = decisions[key] ?? autoDecision(entry)
    if (isUnavailable(entry)) {
      unavailableEntries += 1
      skippedEntries += 1
      continue
    }
    if (isSharedReferenceEntry(entry)) sharedReferenceEntries += 1
    if (state.action === 'use_existing') {
      if (decisionNeedsDetails(state)) missingDetailsEntries += 1
      selectedEntries += 1
      useExistingEntries += 1
      if (state.problemId) existingIds.add(state.problemId)
      continue
    }
    if (state.action === 'create_problem') {
      selectedEntries += 1
      createEntries += 1
      if (decisionNeedsDetails(state)) missingDetailsEntries += 1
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
      readyUndecidedEntries += 1
    } else if (canAutoCreate(entry)) {
      readyNewDraftEntries += 1
      readyUndecidedEntries += 1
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
    readyNewDraftEntries,
    readyUndecidedEntries,
    undecidedAvailableEntries,
    sharedReferenceEntries
  }
}

/** True when every available video already resolves to a problem in the chosen destination. */
export function allAvailableProblemsAlreadyInDestination(preview: ImportPreview): boolean {
  if (!preview.importProblems) return false
  const available = preview.entries.filter(
    (entry) => entry.availability !== 'unavailable' && Boolean(entry.videoId)
  )
  if (available.length === 0) return false
  return available.every(
    (entry) =>
      entry.resolutionStatus === 'existing_problem' &&
      Boolean(entry.existingProblem) &&
      (!preview.categoryId ||
        Boolean(
          entry.existingProblem?.categories.some((category) => category.id === preview.categoryId)
        ))
  )
}

function applyAutoToUndecided(
  preview: ImportPreview,
  decisions: DecisionsMap,
  accept: (entry: ImportPreviewEntry, auto: EntryDecisionState) => boolean
): DecisionsMap {
  const next: DecisionsMap = { ...decisions }
  for (const entry of preview.entries) {
    const key = entryKey(entry)
    const state = decisions[key] ?? autoDecision(entry)
    if (state.action !== 'undecided') continue
    const auto = autoDecision(entry)
    if (auto.action === 'undecided') continue
    if (accept(entry, auto)) next[key] = auto
  }
  return next
}

/** Select all ready entries (reliable matches and single-reference new drafts) that are still undecided. */
export function applyReadyEntries(preview: ImportPreview, decisions: DecisionsMap): DecisionsMap {
  return applyAutoToUndecided(preview, decisions, () => true)
}

/** Select all reliable existing matches that are still undecided. */
export function applyReliableMatches(
  preview: ImportPreview,
  decisions: DecisionsMap
): DecisionsMap {
  return applyAutoToUndecided(
    preview,
    decisions,
    (entry) => entry.resolutionStatus === 'existing_problem'
  )
}

/** Prepare all ready new problem drafts that are still undecided. */
export function applyNewDrafts(preview: ImportPreview, decisions: DecisionsMap): DecisionsMap {
  return applyAutoToUndecided(
    preview,
    decisions,
    (entry) => entry.resolutionStatus === 'explicit_reference'
  )
}

/** Explicitly skip every available entry that is still undecided. */
export function skipUndecided(preview: ImportPreview, decisions: DecisionsMap): DecisionsMap {
  const next: DecisionsMap = { ...decisions }
  for (const entry of preview.entries) {
    const key = entryKey(entry)
    const state = decisions[key] ?? autoDecision(entry)
    if (state.action === 'undecided') next[key] = SKIP
  }
  return next
}

/** Deselect every available entry (all become explicitly skipped). */
export function skipAllAvailable(preview: ImportPreview, decisions: DecisionsMap): DecisionsMap {
  const next: DecisionsMap = { ...decisions }
  for (const entry of preview.entries) {
    const key = entryKey(entry)
    if (isUnavailable(entry)) {
      next[key] = SKIP
      continue
    }
    next[key] = SKIP
  }
  return next
}

/** Explicitly skip entries with no reliable problem reference that are still undecided. */
export function skipUnresolved(preview: ImportPreview, decisions: DecisionsMap): DecisionsMap {
  const next: DecisionsMap = { ...decisions }
  for (const entry of preview.entries) {
    const key = entryKey(entry)
    const state = decisions[key] ?? autoDecision(entry)
    if (state.action !== 'undecided') continue
    if (
      entry.resolutionStatus === 'unresolved' ||
      entry.resolutionStatus === 'ambiguous' ||
      entry.resolutionStatus === 'conflict'
    ) {
      next[key] = SKIP
    }
  }
  return next
}

export type EntryStatusKey =
  'new' | 'existing' | 'needs_review' | 'conflict' | 'unavailable' | 'skipped'

/** Compact status shown in the review table. */
export function entryStatusKey(
  entry: ImportPreviewEntry,
  decision?: EntryDecisionState
): EntryStatusKey {
  if (isUnavailable(entry)) return 'unavailable'
  const state = decision ?? autoDecision(entry)
  if (state.action === 'skip') return 'skipped'
  if (entry.resolutionStatus === 'conflict') return 'conflict'
  if (entry.resolutionStatus === 'ambiguous' || entry.resolutionStatus === 'unresolved') {
    return 'needs_review'
  }
  if (entry.resolutionStatus === 'explicit_reference') {
    if (isSharedReferenceEntry(entry) && state.action === 'undecided') return 'needs_review'
    return 'new'
  }
  if (entry.resolutionStatus === 'existing_problem') {
    return entry.existingProblem ? 'existing' : 'needs_review'
  }
  return 'needs_review'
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
      suggestEntryTitle(entry).title,
      ...entry.explicitProblemLinks.flatMap((link) => [
        link.canonicalUrl,
        link.originalUrl,
        formatSlugToTitle(slugFromProblemUrl(link.canonicalUrl)) ?? ''
      ])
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
    const state = decisions[key] ?? autoDecision(entry)
    if (isUnavailable(entry)) {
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
