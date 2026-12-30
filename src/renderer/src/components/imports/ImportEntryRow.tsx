import { useState } from 'react'
import { AlertTriangle, Check, Copy, ExternalLink, ListVideo, Pencil, Plus, X } from 'lucide-react'
import type { Difficulty, ProblemPlatform } from '@shared/types/problem'
import type { ImportPreviewEntry } from '@shared/types/import'
import type { EntryDecisionState, EntryStatusKey } from '@/lib/import-review'
import {
  autoDecision,
  decisionNeedsDetails,
  draftFromEntry,
  effectiveProblemLink,
  entryStatusKey,
  suggestEntryTitle
} from '@/lib/import-review'
import {
  CONFLICT_REASON_LABELS,
  DIFFICULTY_LABELS,
  PLATFORM_LABELS,
  formatUnavailableReason,
  formatPlatform
} from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { ProblemPicker } from './ProblemPicker'
import { isHttpUrl } from '../../../../shared/url'
import { formatSlugToTitle, slugFromProblemUrl } from '../../../../shared/problem-title'
import { cn } from '@/lib/utils'

const STATUS_LABELS: Record<EntryStatusKey, string> = {
  new: 'New',
  existing: 'Existing',
  needs_review: 'Needs review',
  conflict: 'Conflict',
  unavailable: 'Unavailable',
  skipped: 'Skipped'
}

const STATUS_CLASSES: Record<EntryStatusKey, string> = {
  new: 'bg-selected text-foreground',
  existing: 'bg-selected text-foreground',
  needs_review: 'border border-border text-foreground',
  conflict: 'border border-destructive text-foreground',
  unavailable: 'text-subtle-foreground',
  skipped: 'text-subtle-foreground'
}

async function openExternal(url: string): Promise<void> {
  try {
    await window.api.openExternalUrl(url)
  } catch {
    // Links fail quietly; explicit actions show their own errors.
  }
}

async function copyLink(url: string): Promise<void> {
  try {
    await window.api.copyText(url)
  } catch {
    // Copy failures stay quiet here; the URL remains visible as a title.
  }
}

function entryPlatform(
  entry: ImportPreviewEntry,
  decision: EntryDecisionState
): ProblemPlatform | null {
  if (decision.action === 'create_problem' && decision.draft.platform)
    return decision.draft.platform
  if (decision.action === 'use_existing') {
    if (decision.picked) return decision.picked.platform
    if (entry.existingProblem) return entry.existingProblem.platform
  }
  if (entry.existingProblem) return entry.existingProblem.platform
  return effectiveProblemLink(entry)?.platform ?? null
}

function problemLinkFor(entry: ImportPreviewEntry, decision: EntryDecisionState): string | null {
  if (decision.action === 'create_problem') {
    const url = decision.draft.problemUrl.trim()
    if (url && isHttpUrl(url)) return url
  }
  if (decision.action === 'use_existing' && decision.picked?.problemUrl) {
    return decision.picked.problemUrl
  }
  if (entry.existingProblem?.problemUrl) return entry.existingProblem.problemUrl
  return effectiveProblemLink(entry)?.canonicalUrl ?? null
}

export function ImportEntryRow({
  entry,
  decision,
  expanded,
  onToggleExpand,
  onChange
}: {
  entry: ImportPreviewEntry
  decision: EntryDecisionState
  expanded: boolean
  onToggleExpand: () => void
  onChange: (next: EntryDecisionState) => void
}): React.JSX.Element {
  const [pickerOpen, setPickerOpen] = useState(false)

  const unavailable = entry.availability === 'unavailable' || !entry.videoId
  const key = entry.playlistItemId || `${entry.videoId ?? 'none'}:${entry.position ?? 'x'}`
  const effectiveDecision: EntryDecisionState = unavailable ? { action: 'skip' } : decision
  const statusKey = entryStatusKey(entry, effectiveDecision)
  const selected =
    effectiveDecision.action === 'use_existing' || effectiveDecision.action === 'create_problem'
  const attention = statusKey === 'needs_review' || statusKey === 'conflict'
  const missingDetails = !unavailable && decisionNeedsDetails(effectiveDecision)
  const suggestion = suggestEntryTitle(entry)
  const matched = entry.existingProblem
  const platform = entryPlatform(entry, effectiveDecision)

  const displayTitle =
    effectiveDecision.action === 'create_problem' && effectiveDecision.draft.title.trim()
      ? effectiveDecision.draft.title.trim()
      : effectiveDecision.action === 'use_existing'
        ? (effectiveDecision.picked?.title ?? matched?.title ?? 'Selected problem')
        : suggestion.title || 'Untitled video'
  const originalTitle = entry.originalTitle?.trim() || null
  const showOriginal = Boolean(originalTitle && originalTitle !== displayTitle)
  const sharedCount = Math.max(
    0,
    ...(entry.sharedReferences ?? []).map((reference) => reference.videoIds.length)
  )

  const toggleSelect = (): void => {
    if (unavailable) return
    if (selected) {
      setPickerOpen(false)
      onChange({ action: 'skip' })
      return
    }
    const auto = autoDecision(entry)
    if (auto.action !== 'undecided') {
      onChange(auto)
      return
    }
    onToggleExpand()
  }

  const startUseExisting = (): void => {
    if (effectiveDecision.action === 'use_existing') {
      setPickerOpen((value) => !value)
      return
    }
    if (matched) {
      setPickerOpen(false)
      onChange({ action: 'use_existing', problemId: matched.id })
      return
    }
    setPickerOpen(true)
    onChange({ action: 'use_existing', problemId: '' })
  }

  const startCreate = (): void => {
    setPickerOpen(false)
    if (effectiveDecision.action === 'create_problem') return
    onChange({ action: 'create_problem', draft: draftFromEntry(entry) })
  }

  const recommendedUrl = entry.recommendedLink?.canonicalUrl ?? null
  const orderedLinks = recommendedUrl
    ? [
        ...entry.explicitProblemLinks.filter((link) => link.canonicalUrl === recommendedUrl),
        ...entry.explicitProblemLinks.filter((link) => link.canonicalUrl !== recommendedUrl)
      ]
    : entry.explicitProblemLinks

  const applyLink = (canonicalUrl: string, linkPlatform: ProblemPlatform): void => {
    const slug = slugFromProblemUrl(canonicalUrl)
    const title = formatSlugToTitle(slug) ?? entry.originalTitle ?? ''
    onChange({
      action: 'create_problem',
      draft: {
        title,
        platform: linkPlatform,
        platformProblemId: '',
        problemUrl: canonicalUrl,
        difficulty: ''
      }
    })
  }

  const updateDraft = (
    patch: Partial<Extract<EntryDecisionState, { action: 'create_problem' }>['draft']>
  ): void => {
    if (effectiveDecision.action !== 'create_problem') return
    onChange({
      action: 'create_problem',
      draft: { ...effectiveDecision.draft, ...patch }
    })
  }

  const link = problemLinkFor(entry, effectiveDecision)
  const conflictDetails = entry.conflictDetails
  const selectedExisting =
    effectiveDecision.action === 'use_existing' && effectiveDecision.problemId
      ? matched && effectiveDecision.problemId === matched.id
        ? matched
        : effectiveDecision.picked
          ? { title: effectiveDecision.picked.title, platform: effectiveDecision.picked.platform }
          : null
      : null

  return (
    <>
      <tr
        data-entry-key={key}
        tabIndex={-1}
        aria-label={`Playlist entry ${entry.position !== null ? entry.position + 1 : ''}: ${displayTitle}`}
        className={cn(
          'border-b border-border-subtle align-middle outline-none last:border-b-0 hover:bg-row-hover focus-visible:ring-1 focus-visible:ring-ring',
          expanded && 'bg-row-hover',
          attention && !selected && 'bg-row-hover'
        )}
      >
        <td className="w-9 py-0 pl-2.5 pr-1">
          <button
            type="button"
            role="checkbox"
            aria-checked={selected}
            aria-label={
              unavailable
                ? 'Unavailable entry is skipped'
                : selected
                  ? `Deselect ${displayTitle}`
                  : `Select ${displayTitle}`
            }
            disabled={unavailable}
            onClick={toggleSelect}
            className={cn(
              'inline-flex size-4 items-center justify-center rounded-sm border transition-colors',
              unavailable && 'cursor-not-allowed opacity-40',
              selected
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-input text-transparent hover:border-primary'
            )}
          >
            <Check className="size-3" strokeWidth={3} aria-hidden="true" />
          </button>
        </td>
        <td className="max-w-0 px-2 py-1.5">
          <div className="flex min-w-0 flex-col">
            <span
              className={cn(
                'truncate text-[13px] font-medium',
                selected ? 'text-foreground' : 'text-muted-foreground'
              )}
              title={displayTitle}
            >
              {displayTitle}
            </span>
            {showOriginal && (
              <span
                className="truncate text-[11px] text-subtle-foreground"
                title={originalTitle ?? undefined}
              >
                {originalTitle}
              </span>
            )}
            {missingDetails && (
              <span className="text-[11px] text-foreground">Needs details before confirm</span>
            )}
          </div>
        </td>
        <td className="w-28 px-2 py-1.5">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
              STATUS_CLASSES[statusKey]
            )}
          >
            {statusKey === 'conflict' && <AlertTriangle className="size-3" aria-hidden="true" />}
            {STATUS_LABELS[statusKey]}
          </span>
          {sharedCount > 1 && (
            <span
              className="mt-0.5 block text-[10px] text-muted-foreground"
              title={`${sharedCount} distinct videos reference this problem link`}
            >
              Same link as {sharedCount - 1} other video{sharedCount - 1 === 1 ? '' : 's'}
            </span>
          )}
        </td>
        <td className="w-24 px-2 py-1.5 text-[11px] text-muted-foreground">
          {platform ? formatPlatform(platform) : <span className="text-subtle-foreground">—</span>}
        </td>
        <td className="w-24 py-1.5 pr-2">
          <div className="flex items-center justify-end gap-0.5">
            {link && (
              <button
                type="button"
                aria-label={`Open problem link for ${displayTitle}`}
                title="Open problem link"
                onClick={() => void openExternal(link)}
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </button>
            )}
            {entry.videoUrl && (
              <button
                type="button"
                aria-label={`Open tutorial video for ${displayTitle}`}
                title="Open tutorial on YouTube"
                onClick={() => void openExternal(entry.videoUrl as string)}
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
              >
                <ListVideo className="size-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              aria-label={expanded ? `Close edit for ${displayTitle}` : `Edit ${displayTitle}`}
              aria-expanded={expanded}
              title={expanded ? 'Close' : 'Edit'}
              disabled={unavailable}
              onClick={onToggleExpand}
              className={cn(
                'inline-flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35',
                expanded ? 'bg-selected text-foreground' : 'text-muted-foreground'
              )}
            >
              {expanded ? (
                <X className="size-3.5" aria-hidden="true" />
              ) : (
                <Pencil className="size-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </td>
      </tr>

      {expanded && (
        <tr className="border-b border-border-subtle bg-toolbar last:border-b-0">
          <td colSpan={5} className="px-3 py-2.5">
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2 text-[11px] text-muted-foreground">
                <div className="min-w-0">
                  <p className="text-foreground">
                    <span className="font-medium">Video:</span>{' '}
                    {entry.originalTitle ?? 'Title unavailable'}
                  </p>
                  <p className="mt-0.5">
                    YouTube metadata shown for this review only.
                    {entry.videoId && (
                      <>
                        {' '}
                        Video ID <span className="font-mono text-[10px]">{entry.videoId}</span>
                      </>
                    )}
                  </p>
                </div>
                {entry.videoUrl && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void openExternal(entry.videoUrl as string)}
                  >
                    <ListVideo className="size-3.5" aria-hidden="true" />
                    Open on YouTube
                  </Button>
                )}
              </div>

              {unavailable && (
                <p className="text-xs text-muted-foreground">
                  {formatUnavailableReason(entry.unavailableReason)}. This entry is skipped.
                </p>
              )}

              {entry.explicitProblemLinks.length > 0 && (
                <div className="flex flex-col gap-1">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Problem links in the video description
                  </p>
                  {orderedLinks.map((problemLink) => {
                    const isRecommended = problemLink.canonicalUrl === recommendedUrl
                    const readable =
                      formatSlugToTitle(slugFromProblemUrl(problemLink.canonicalUrl)) ??
                      problemLink.canonicalUrl
                    return (
                      <div
                        key={problemLink.canonicalUrl}
                        className={cn(
                          'flex flex-wrap items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-[11px]',
                          isRecommended && 'bg-selected'
                        )}
                      >
                        <span className="text-muted-foreground">
                          {formatPlatform(problemLink.platform)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void openExternal(problemLink.canonicalUrl)}
                          className="min-w-0 max-w-full cursor-pointer truncate text-left text-foreground underline-offset-2 hover:underline"
                          title={problemLink.canonicalUrl}
                        >
                          {readable}
                        </button>
                        {isRecommended && (
                          <span className="rounded-sm border border-border px-1 text-[10px] text-foreground">
                            Recommended
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => void openExternal(problemLink.canonicalUrl)}
                          className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-hover hover:text-foreground"
                          aria-label={`Open ${formatPlatform(problemLink.platform)} problem link`}
                        >
                          <ExternalLink className="size-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyLink(problemLink.canonicalUrl)}
                          className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-hover hover:text-foreground"
                          aria-label={`Copy ${formatPlatform(problemLink.platform)} problem link`}
                        >
                          <Copy className="size-3" aria-hidden="true" />
                        </button>
                        {!unavailable && (
                          <button
                            type="button"
                            onClick={() =>
                              applyLink(problemLink.canonicalUrl, problemLink.platform)
                            }
                            className="cursor-pointer rounded-sm border border-border-subtle px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
                          >
                            Use this link
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {sharedCount > 1 && (
                <div className="flex items-start gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-[11px] text-foreground">
                  <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                  <div>
                    <p>
                      {sharedCount} distinct videos reference this same problem link. Confirm they
                      belong to the same problem, or correct one of them.
                    </p>
                    <p className="mt-0.5 text-muted-foreground">
                      Confirmed videos share one problem record. This does not create duplicate
                      problems.
                    </p>
                  </div>
                </div>
              )}

              {conflictDetails && (
                <div className="flex items-start gap-1.5 rounded-md border border-destructive bg-card px-2.5 py-1.5 text-[11px] text-foreground">
                  <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-medium">
                      {CONFLICT_REASON_LABELS[conflictDetails.reason] ??
                        CONFLICT_REASON_LABELS.conflict}
                    </p>
                    {conflictDetails.existingProblems.length > 0 && (
                      <ul className="mt-1 list-disc pl-4 text-muted-foreground">
                        {conflictDetails.existingProblems.map((problem) => (
                          <li key={problem.id}>
                            {problem.title} ({formatPlatform(problem.platform)}
                            {problem.isSolved ? ', solved' : ', pending'})
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-1 text-muted-foreground">
                      Select a consistent existing problem, create a corrected problem, or skip.
                    </p>
                  </div>
                </div>
              )}

              {!unavailable && (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant={
                        effectiveDecision.action === 'use_existing' ? 'primary' : 'secondary'
                      }
                      aria-pressed={effectiveDecision.action === 'use_existing'}
                      onClick={startUseExisting}
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                      Use existing problem
                    </Button>
                    <Button
                      size="sm"
                      variant={
                        effectiveDecision.action === 'create_problem' ? 'primary' : 'secondary'
                      }
                      aria-pressed={effectiveDecision.action === 'create_problem'}
                      onClick={startCreate}
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      Create new problem
                    </Button>
                    <Button
                      size="sm"
                      variant={effectiveDecision.action === 'skip' ? 'primary' : 'ghost'}
                      aria-pressed={effectiveDecision.action === 'skip'}
                      onClick={() => {
                        setPickerOpen(false)
                        onChange({ action: 'skip' })
                      }}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                      Skip
                    </Button>
                    {effectiveDecision.action === 'undecided' && (
                      <span className="text-[11px] text-muted-foreground">
                        Not selected. Undecided entries are skipped.
                      </span>
                    )}
                  </div>

                  {effectiveDecision.action === 'use_existing' && (
                    <div className="flex flex-col gap-2">
                      {selectedExisting ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">
                              {selectedExisting.title}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {formatPlatform(selectedExisting.platform)}
                              {matched && matched.id === effectiveDecision.problemId
                                ? ` · ${matched.isSolved ? 'Solved' : 'Pending'}`
                                : ''}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setPickerOpen((value) => !value)}
                          >
                            {pickerOpen ? 'Close search' : 'Change problem'}
                          </Button>
                        </div>
                      ) : (
                        <p className="text-[11px] text-foreground">
                          Search and select an existing problem.
                        </p>
                      )}
                      {pickerOpen && (
                        <ProblemPicker
                          selectedId={effectiveDecision.problemId || undefined}
                          onSelect={(problem) => {
                            onChange({
                              action: 'use_existing',
                              problemId: problem.id,
                              picked: {
                                title: problem.title,
                                platform: problem.platform,
                                difficulty: problem.difficulty,
                                isSolved: problem.isSolved,
                                problemUrl: problem.problemUrl
                              }
                            })
                            setPickerOpen(false)
                          }}
                        />
                      )}
                    </div>
                  )}

                  {effectiveDecision.action === 'create_problem' && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="flex flex-col gap-1 sm:col-span-2">
                        <label
                          htmlFor={`import-title-${entry.entryId}`}
                          className="text-[11px] font-medium text-muted-foreground"
                        >
                          Problem title
                        </label>
                        <Input
                          id={`import-title-${entry.entryId}`}
                          value={effectiveDecision.draft.title}
                          onChange={(event) => updateDraft({ title: event.target.value })}
                          placeholder="Problem title"
                          maxLength={200}
                          aria-invalid={!effectiveDecision.draft.title.trim()}
                          className="h-7 text-xs"
                        />
                        <p className="text-[10px] text-subtle-foreground">
                          {suggestion.source === 'slug' &&
                          effectiveDecision.draft.title === suggestion.title
                            ? 'Suggested from the problem link. Edit it if needed.'
                            : suggestion.source === 'youtube' &&
                                originalTitle === effectiveDecision.draft.title
                              ? 'Video title used as a provisional label. Edit it if needed.'
                              : 'Stored only if you confirm this entry.'}
                        </p>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor={`import-platform-${entry.entryId}`}
                          className="text-[11px] font-medium text-muted-foreground"
                        >
                          Platform
                        </label>
                        <Select
                          id={`import-platform-${entry.entryId}`}
                          value={effectiveDecision.draft.platform}
                          onChange={(event) =>
                            updateDraft({ platform: event.target.value as ProblemPlatform | '' })
                          }
                          className="h-7 text-xs"
                        >
                          <option value="">Unspecified</option>
                          {(
                            [
                              'leetcode',
                              'geeksforgeeks',
                              'code360',
                              'other',
                              'unspecified'
                            ] as const
                          ).map((value) => (
                            <option key={value} value={value}>
                              {PLATFORM_LABELS[value]}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor={`import-difficulty-${entry.entryId}`}
                          className="text-[11px] font-medium text-muted-foreground"
                        >
                          Difficulty
                        </label>
                        <Select
                          id={`import-difficulty-${entry.entryId}`}
                          value={effectiveDecision.draft.difficulty}
                          onChange={(event) =>
                            updateDraft({ difficulty: event.target.value as Difficulty | '' })
                          }
                          className="h-7 text-xs"
                        >
                          <option value="">No difficulty</option>
                          {(['easy', 'medium', 'hard'] as const).map((value) => (
                            <option key={value} value={value}>
                              {DIFFICULTY_LABELS[value]}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="flex flex-col gap-1 sm:col-span-2">
                        <label
                          htmlFor={`import-url-${entry.entryId}`}
                          className="text-[11px] font-medium text-muted-foreground"
                        >
                          Problem URL (optional)
                        </label>
                        <Input
                          id={`import-url-${entry.entryId}`}
                          value={effectiveDecision.draft.problemUrl}
                          onChange={(event) => updateDraft({ problemUrl: event.target.value })}
                          placeholder="https://leetcode.com/problems/..."
                          aria-invalid={
                            Boolean(effectiveDecision.draft.problemUrl.trim()) &&
                            !isHttpUrl(effectiveDecision.draft.problemUrl.trim())
                          }
                          className="h-7 font-mono text-xs"
                        />
                        {Boolean(effectiveDecision.draft.problemUrl.trim()) &&
                          !isHttpUrl(effectiveDecision.draft.problemUrl.trim()) && (
                            <p className="text-[11px] text-foreground">
                              Enter a valid http or https URL.
                            </p>
                          )}
                      </div>
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor={`import-platform-id-${entry.entryId}`}
                          className="text-[11px] font-medium text-muted-foreground"
                        >
                          Platform identifier (optional)
                        </label>
                        <Input
                          id={`import-platform-id-${entry.entryId}`}
                          value={effectiveDecision.draft.platformProblemId}
                          onChange={(event) =>
                            updateDraft({ platformProblemId: event.target.value })
                          }
                          maxLength={100}
                          placeholder="Example: 673154"
                          className="h-7 font-mono text-xs"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}
