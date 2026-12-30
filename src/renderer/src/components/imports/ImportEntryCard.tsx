import { useState } from 'react'
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Lock,
  Plus,
  RotateCw,
  SquareArrowOutUpRight,
  X
} from 'lucide-react'
import type { Difficulty, ProblemPlatform } from '@shared/types/problem'
import type { ImportPreviewEntry } from '@shared/types/import'
import type { EntryDecisionState } from '@/lib/import-review'
import { decisionNeedsDetails, needsReview } from '@/lib/import-review'
import {
  CONFLICT_REASON_LABELS,
  DIFFICULTY_LABELS,
  PLATFORM_LABELS,
  RESOLUTION_LABELS,
  formatDifficulty,
  formatPlatform,
  formatUnavailableReason
} from '@/lib/format'
import { Badge, Notice } from '@/components/ui/primitives'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { ProblemPicker } from './ProblemPicker'
import { isHttpUrl } from '@shared/url'
import { cn } from '@/lib/utils'

const RESOLUTION_TONES: Record<
  ImportPreviewEntry['resolutionStatus'],
  'default' | 'primary' | 'accent' | 'muted' | 'outline'
> = {
  existing_problem: 'primary',
  explicit_reference: 'default',
  ambiguous: 'accent',
  unresolved: 'muted',
  unavailable: 'outline',
  conflict: 'accent'
}

async function openExternal(url: string): Promise<void> {
  try {
    await window.api.openExternalUrl(url)
  } catch {
    // The parent shows errors for explicit actions; links fail quietly here.
  }
}

export function ImportEntryCard({
  entry,
  decision,
  onChange
}: {
  entry: ImportPreviewEntry
  decision: EntryDecisionState
  onChange: (next: EntryDecisionState) => void
}): React.JSX.Element {
  const [pickerOpen, setPickerOpen] = useState(false)

  const unavailable = entry.availability === 'unavailable' || !entry.videoId
  const attention = !unavailable && needsReview(entry) && decision.action === 'undecided'
  const missingDetails = !unavailable && decisionNeedsDetails(decision)
  const effectiveDecision: EntryDecisionState = unavailable ? { action: 'skip' } : decision

  const matched = entry.existingProblem
  const selectedExisting =
    effectiveDecision.action === 'use_existing'
      ? effectiveDecision.problemId === matched?.id && matched
        ? {
            id: matched.id,
            title: matched.title,
            platform: matched.platform,
            difficulty: matched.difficulty,
            isSolved: matched.isSolved,
            problemUrl: matched.problemUrl
          }
        : effectiveDecision.problemId
          ? {
              id: effectiveDecision.problemId,
              title: effectiveDecision.picked?.title ?? 'Selected local problem',
              platform: effectiveDecision.picked?.platform ?? null,
              difficulty: effectiveDecision.picked?.difficulty ?? null,
              isSolved: effectiveDecision.picked?.isSolved ?? false,
              problemUrl: effectiveDecision.picked?.problemUrl ?? null
            }
          : null
      : null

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
  }

  const startCreate = (): void => {
    setPickerOpen(false)
    if (effectiveDecision.action === 'create_problem') return
    const link = entry.explicitProblemLinks.length === 1 ? entry.explicitProblemLinks[0] : null
    onChange({
      action: 'create_problem',
      draft: {
        title: '',
        platform: link?.platform ?? '',
        platformProblemId: '',
        problemUrl: link?.canonicalUrl ?? '',
        difficulty: ''
      }
    })
  }

  const updateDraft = (patch: Partial<Extract<EntryDecisionState, { action: 'create_problem' }>['draft']>): void => {
    if (effectiveDecision.action !== 'create_problem') return
    onChange({
      action: 'create_problem',
      draft: { ...effectiveDecision.draft, ...patch }
    })
  }

  const title = entry.originalTitle ?? 'Untitled video'
  const conflictDetails = entry.conflictDetails

  return (
    <article
      data-entry-key={entry.playlistItemId || `${entry.videoId ?? 'none'}:${entry.position ?? 'x'}`}
      tabIndex={-1}
      aria-label={`Playlist entry ${entry.position !== null ? entry.position + 1 : ''}: ${title}`}
      className={cn(
        'rounded-md border bg-[color-mix(in_srgb,var(--palette-surface)_34%,var(--palette-background))] px-2.5 py-2 outline-none focus-visible:border-ring',
        attention
          ? 'border-[color-mix(in_srgb,var(--palette-primary)_70%,white)]'
          : missingDetails
            ? 'border-destructive'
            : 'border-border-subtle'
      )}
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5 w-7 shrink-0 text-right font-mono text-[10px] text-subtle-foreground">
          {entry.position !== null ? `#${entry.position + 1}` : '—'}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="min-w-0 max-w-full truncate text-[13px] font-medium text-foreground" title={title}>
              {title}
            </h3>
            <Badge tone={RESOLUTION_TONES[entry.resolutionStatus]}>
              {RESOLUTION_LABELS[entry.resolutionStatus]}
            </Badge>
            {unavailable && (
              <Badge tone="outline">{formatUnavailableReason(entry.unavailableReason)}</Badge>
            )}
            {missingDetails && <Badge tone="accent">Needs details</Badge>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span>YouTube video metadata (temporary, for review only)</span>
            {entry.videoId && <span className="font-mono text-[10px]">{entry.videoId}</span>}
            {entry.videoUrl && (
              <button
                type="button"
                onClick={() => void openExternal(entry.videoUrl as string)}
                className="inline-flex cursor-pointer items-center gap-1 text-foreground underline-offset-2 hover:underline"
              >
                <SquareArrowOutUpRight className="size-3" aria-hidden="true" />
                Open on YouTube
              </button>
            )}
          </div>

          {unavailable && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              This video cannot be imported. It will be skipped.
            </p>
          )}

          {entry.explicitProblemLinks.length > 0 && (
            <div className="mt-1.5 flex flex-col gap-1">
              <p className="text-[11px] font-medium text-muted-foreground">
                Problem links found in the video description (not verified):
              </p>
              {entry.explicitProblemLinks.map((link) => (
                <div key={link.canonicalUrl} className="flex items-center gap-1.5 text-[11px]">
                  <Badge tone="outline">{formatPlatform(link.platform)}</Badge>
                  <a
                    href={link.canonicalUrl}
                    onClick={(event) => {
                      event.preventDefault()
                      void openExternal(link.canonicalUrl)
                    }}
                    className="min-w-0 truncate font-mono text-[10px] text-foreground underline-offset-2 hover:underline"
                    title={link.canonicalUrl}
                  >
                    {link.canonicalUrl}
                  </a>
                  <button
                    type="button"
                    aria-label={`Open ${formatPlatform(link.platform)} problem link`}
                    onClick={() => void openExternal(link.canonicalUrl)}
                    className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-hover hover:text-foreground"
                  >
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {matched && (
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              Local match: <span className="font-medium text-foreground">{matched.title}</span> ·{' '}
              {formatPlatform(matched.platform)} · {formatDifficulty(matched.difficulty)} ·{' '}
              {matched.isSolved ? 'Solved' : 'Pending'}
              {matched.categories.length > 0 && (
                <> · {matched.categories.map((category) => category.name).join(', ')}</>
              )}
            </p>
          )}

          {conflictDetails && (
            <Notice tone="warning" className="mt-2">
              <p className="flex items-start gap-1.5 font-medium text-foreground">
                <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                {CONFLICT_REASON_LABELS[conflictDetails.reason] ?? CONFLICT_REASON_LABELS.conflict}
              </p>
              {conflictDetails.existingProblems.length > 0 && (
                <ul className="mt-1 list-disc pl-4">
                  {conflictDetails.existingProblems.map((problem) => (
                    <li key={problem.id}>
                      {problem.title} ({formatPlatform(problem.platform)}
                      {problem.isSolved ? ', solved' : ', pending'})
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-1">
                Select a consistent existing problem, create a corrected problem, or skip this entry.
              </p>
            </Notice>
          )}

          {!unavailable && (
            <div className="mt-2 flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant={effectiveDecision.action === 'use_existing' ? 'primary' : 'secondary'}
                  aria-pressed={effectiveDecision.action === 'use_existing'}
                  onClick={startUseExisting}
                >
                  <Check className="size-3.5" aria-hidden="true" />
                  {matched ? 'Use existing match' : 'Use existing problem'}
                </Button>
                <Button
                  size="sm"
                  variant={effectiveDecision.action === 'create_problem' ? 'primary' : 'secondary'}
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
                    Not selected yet. Undecided entries are skipped.
                  </span>
                )}
              </div>

              {effectiveDecision.action === 'use_existing' && (
                <div className="rounded-md border border-border-subtle bg-background/35 p-2">
                  {selectedExisting ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">
                          Selected: {selectedExisting.title}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {selectedExisting.platform ? `${formatPlatform(selectedExisting.platform)} · ` : ''}
                          {formatDifficulty(selectedExisting.difficulty)} ·{' '}
                          {selectedExisting.isSolved ? 'Solved' : 'Pending'}
                        </p>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => setPickerOpen((value) => !value)}>
                        {pickerOpen ? 'Close search' : 'Change'}
                      </Button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-foreground">
                      No existing problem selected. Search and select a local problem below.
                    </p>
                  )}
                  {pickerOpen && (
                    <div className="mt-2">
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
                    </div>
                  )}
                </div>
              )}

              {effectiveDecision.action === 'create_problem' && (
                <div className="grid gap-2 rounded-md border border-border-subtle bg-background/35 p-2 sm:grid-cols-2">
                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <label
                      htmlFor={`import-title-${entry.entryId}`}
                      className="text-[11px] font-medium text-muted-foreground"
                    >
                      Problem title (required)
                    </label>
                    <Input
                      id={`import-title-${entry.entryId}`}
                      value={effectiveDecision.draft.title}
                      onChange={(event) => updateDraft({ title: event.target.value })}
                      placeholder="Enter the problem title you want to store"
                      maxLength={200}
                      aria-invalid={!effectiveDecision.draft.title.trim()}
                      className="h-7 text-xs"
                    />
                    {!effectiveDecision.draft.title.trim() && (
                      <p className="text-[11px] text-foreground">
                        A title is required before you can confirm this entry.
                      </p>
                    )}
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
                      {(['leetcode', 'geeksforgeeks', 'code360', 'other', 'unspecified'] as const).map(
                        (value) => (
                          <option key={value} value={value}>
                            {PLATFORM_LABELS[value]}
                          </option>
                        )
                      )}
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
                        <p className="text-[11px] text-foreground">Enter a valid http or https URL.</p>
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
                      onChange={(event) => updateDraft({ platformProblemId: event.target.value })}
                      maxLength={100}
                      placeholder="Example: 673154"
                      className="h-7 font-mono text-xs"
                    />
                  </div>
                  <p className="self-end text-[10px] text-subtle-foreground sm:col-span-1">
                    <Lock className="mr-1 inline size-3" aria-hidden="true" />
                    New problems start as pending. Category comes from the import target.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

/** Small helper used to show a retry indicator on sample buttons if needed. */
export function ImportRefreshIcon({ spinning }: { spinning: boolean }): React.JSX.Element {
  return <RotateCw className={cn('size-3.5', spinning && 'animate-spin')} aria-hidden="true" />
}
