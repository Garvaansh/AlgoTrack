import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Loader2, RefreshCw, Search, ShieldCheck, X } from 'lucide-react'
import type { ImportPreview } from '@shared/types/import'
import type { DecisionsMap, EntryDecisionState, PreviewFilter } from '@/lib/import-review'
import {
  allAvailableProblemsAlreadyInDestination,
  entryKey,
  filterPreviewEntries,
  findNextAttentionKey,
  needsReview,
  summarizeDecisions
} from '@/lib/import-review'
import { formatRemovedSource, formatTime } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { Notice } from '@/components/ui/primitives'
import { ActionMenu } from '@/components/ui/action-menu'
import { ImportEntryRow } from './ImportEntryRow'

const FILTER_OPTIONS: Array<{ value: PreviewFilter; label: string }> = [
  { value: 'all', label: 'All entries' },
  { value: 'needs_review', label: 'Needs review' },
  { value: 'existing_problem', label: 'Existing' },
  { value: 'explicit_reference', label: 'New' },
  { value: 'conflict', label: 'Conflict' },
  { value: 'ambiguous', label: 'Ambiguous' },
  { value: 'unresolved', label: 'No link' },
  { value: 'unavailable', label: 'Unavailable' }
]

const PAGE_SIZE = 100

export interface ImportReviewProps {
  preview: ImportPreview
  decisions: DecisionsMap
  categoryName: string
  expired: boolean
  refreshing: boolean
  confirming: boolean
  confirmError: string | null
  onDecision: (key: string, state: EntryDecisionState) => void
  onBulkReady: () => void
  onBulkReliable: () => void
  onBulkNewDrafts: () => void
  onBulkSkipUndecided: () => void
  onBulkSkipUnresolved: () => void
  onBulkDeselectAll: () => void
  onRefreshPreview: () => void
  onConfirm: () => void
}

export function ImportReview({
  preview,
  decisions,
  categoryName,
  expired,
  refreshing,
  confirming,
  confirmError,
  onDecision,
  onBulkReady,
  onBulkReliable,
  onBulkNewDrafts,
  onBulkSkipUndecided,
  onBulkSkipUnresolved,
  onBulkDeselectAll,
  onRefreshPreview,
  onConfirm
}: ImportReviewProps): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<PreviewFilter>('all')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  const [focusRequest, setFocusRequest] = useState<{ key: string; tick: number } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const summary = useMemo(() => summarizeDecisions(preview, decisions), [preview, decisions])
  const filtered = useMemo(
    () => filterPreviewEntries(preview.entries, query, filter),
    [preview.entries, query, filter]
  )
  const visibleEntries = filtered.slice(0, visibleCount)
  const remainingCount = filtered.length - visibleEntries.length
  const isResync = preview.mode === 'resync'
  const alreadyInDestination = useMemo(
    () => allAvailableProblemsAlreadyInDestination(preview),
    [preview]
  )
  const hasAttention = preview.entries.some(
    (entry) =>
      entryKey(entry) &&
      needsReview(entry) &&
      (decisions[entryKey(entry)]?.action ?? 'undecided') === 'undecided'
  )

  useEffect(() => {
    if (!focusRequest) return
    const container = listRef.current
    if (!container) return
    const selector = `[data-entry-key="${CSS.escape(focusRequest.key)}"]`
    const element = container.querySelector<HTMLElement>(selector)
    if (element) {
      element.scrollIntoView({ block: 'center' })
      element.focus({ preventScroll: true })
    }
  }, [focusRequest, filtered, visibleCount])

  const goNextAttention = (): void => {
    const key = findNextAttentionKey(preview.entries, decisions, focusRequest?.key ?? null)
    if (!key) return
    const visibleNow = filtered.some((entry) => entryKey(entry) === key)
    let nextFilter = filter
    let nextQuery = query
    if (!visibleNow) {
      nextFilter = 'all'
      nextQuery = ''
      setFilter('all')
      setQuery('')
    }
    const nextList = filterPreviewEntries(preview.entries, nextQuery, nextFilter)
    const index = nextList.findIndex((entry) => entryKey(entry) === key)
    if (index >= 0) setVisibleCount((count) => Math.max(count, index + 1))
    setFocusRequest((previous) => ({ key, tick: (previous?.tick ?? 0) + 1 }))
  }

  const confirmBlocked =
    expired || refreshing || confirming || !preview.canConfirm || summary.missingDetailsEntries > 0
  const canRefresh = expired || !preview.canConfirm
  const bulkDisabled = confirming || refreshing || expired

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="truncate text-xs font-medium text-foreground">
            {preview.playlist.title ?? 'YouTube playlist'}
          </span>
          <span className="text-[11px] text-muted-foreground">{categoryName}</span>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            void window.api.openExternalUrl(preview.playlist.playlistUrl).catch(() => undefined)
          }}
        >
          Open playlist on YouTube
        </Button>
      </div>

      {alreadyInDestination && (
        <Notice tone="info" className="shrink-0">
          <p>
            All matched problems are already in{' '}
            {preview.categoryId ? 'this category' : 'your library'}. Confirm only to add new
            tutorial links.
          </p>
        </Notice>
      )}

      {!preview.isComplete && (
        <Notice tone="warning" title="Playlist retrieval was incomplete" className="shrink-0">
          <p>Some entries are missing. Prepare a fresh preview before confirming.</p>
        </Notice>
      )}

      {expired && (
        <Notice
          tone="error"
          title="This preview expired"
          className="shrink-0"
          actions={
            <Button
              size="sm"
              variant="secondary"
              onClick={onRefreshPreview}
              disabled={refreshing || confirming}
            >
              <RefreshCw
                className={refreshing ? 'size-3.5 animate-spin' : 'size-3.5'}
                aria-hidden="true"
              />
              {refreshing ? 'Refreshing...' : 'Refresh preview'}
            </Button>
          }
        >
          <p>Your decisions are kept when the same playlist items are refreshed.</p>
        </Notice>
      )}

      {isResync && preview.removedSources.length > 0 && (
        <details className="shrink-0 rounded-md border border-border-subtle bg-panel px-2.5 py-1.5 text-[11px]">
          <summary className="cursor-pointer text-foreground">
            {preview.removedSources.length} removed playlist video
            {preview.removedSources.length === 1 ? '' : 's'} lose their playlist tutorial link on
            confirm
          </summary>
          <ul className="mt-1 max-h-24 list-disc overflow-y-auto pl-4 text-muted-foreground">
            {preview.removedSources.map((source, index) => (
              <li key={`${source.problemId}-${source.videoId ?? index}`}>
                {formatRemovedSource(source)}
                {source.videoId && (
                  <span className="ml-1 font-mono text-[10px] text-subtle-foreground">
                    ({source.videoId})
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {summary.sharedReferenceEntries > 0 && (
        <Notice tone="info" className="shrink-0">
          <p className="text-foreground">
            {summary.sharedReferenceEntries} entr
            {summary.sharedReferenceEntries === 1 ? 'y uses' : 'ies use'} a problem link that
            another distinct video also uses. Review the highlighted entries.
          </p>
        </Notice>
      )}

      <div className="flex shrink-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setVisibleCount(PAGE_SIZE)
              }}
              placeholder="Search by title, video ID, or link..."
              aria-label="Search preview entries"
              className="h-7 bg-input pl-7 text-xs"
            />
          </div>
          <Select
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value as PreviewFilter)
              setVisibleCount(PAGE_SIZE)
            }}
            aria-label="Filter preview entries by status"
            className="h-7 w-auto min-w-32 text-xs"
          >
            {FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            variant="secondary"
            onClick={goNextAttention}
            disabled={!hasAttention || confirming}
          >
            <ChevronDown className="size-3.5" aria-hidden="true" />
            Next to review
          </Button>
          <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">
            {visibleEntries.length} / {filtered.length} shown
            {filtered.length !== preview.entries.length ? ` · ${preview.entries.length} total` : ''}
          </span>
        </div>
        <div
          className="flex flex-wrap items-center gap-1.5"
          title="Bulk actions change only entries that are still undecided. Manual decisions are kept."
        >
          <Button
            size="sm"
            variant="secondary"
            onClick={onBulkReady}
            disabled={summary.readyUndecidedEntries === 0 || bulkDisabled}
          >
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Select ready ({summary.readyUndecidedEntries})
          </Button>
          <ActionMenu
            triggerLabel="More bulk actions"
            triggerClassName="size-7 border border-border-subtle bg-card"
            items={[
              {
                label: `Existing only (${summary.reliableUndecidedEntries})`,
                icon: <Check className="size-3.5" aria-hidden="true" />,
                onSelect: onBulkReliable,
                disabled: summary.reliableUndecidedEntries === 0 || bulkDisabled
              },
              {
                label: `New drafts (${summary.readyNewDraftEntries})`,
                icon: <Check className="size-3.5" aria-hidden="true" />,
                onSelect: onBulkNewDrafts,
                disabled: summary.readyNewDraftEntries === 0 || bulkDisabled
              },
              {
                label: `Skip undecided (${summary.undecidedAvailableEntries})`,
                icon: <X className="size-3.5" aria-hidden="true" />,
                onSelect: onBulkSkipUndecided,
                disabled: summary.undecidedAvailableEntries === 0 || bulkDisabled
              },
              {
                label: 'Skip unresolved',
                icon: <X className="size-3.5" aria-hidden="true" />,
                onSelect: onBulkSkipUnresolved,
                disabled: summary.undecidedAvailableEntries === 0 || bulkDisabled
              },
              {
                label: 'Deselect all',
                icon: <X className="size-3.5" aria-hidden="true" />,
                onSelect: onBulkDeselectAll,
                disabled:
                  (summary.selectedEntries === 0 && summary.explicitlySkippedEntries === 0) ||
                  bulkDisabled
              }
            ]}
          />
        </div>
      </div>

      <div
        ref={listRef}
        className="min-h-0 flex-1 overflow-auto rounded-md border border-border-subtle bg-panel"
        aria-label="Playlist entries"
      >
        {visibleEntries.length === 0 ? (
          <p className="px-3 py-8 text-center text-xs text-muted-foreground">
            {preview.entries.length === 0
              ? 'This playlist has no entries.'
              : 'No entries match the current search and filter.'}
          </p>
        ) : (
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
            <caption className="sr-only">Playlist entries for import review</caption>
            <thead className="sticky top-0 z-10 bg-toolbar shadow-[inset_0_-1px_0_var(--border-subtle)]">
              <tr className="text-[11px] text-muted-foreground">
                <th scope="col" className="w-9 py-1.5 pl-2.5 pr-1">
                  <span className="sr-only">Selected</span>
                </th>
                <th scope="col" className="px-2 py-1.5 font-medium">
                  Problem / Video
                </th>
                <th scope="col" className="w-28 px-2 py-1.5 font-medium">
                  Resolution
                </th>
                <th scope="col" className="w-24 px-2 py-1.5 font-medium">
                  Platform
                </th>
                <th scope="col" className="w-24 py-1.5 pr-2 text-right font-medium">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleEntries.map((entry) => {
                const key = entryKey(entry)
                return (
                  <ImportEntryRow
                    key={entry.entryId}
                    entry={entry}
                    decision={decisions[key] ?? { action: 'undecided' }}
                    expanded={expandedKey === key}
                    onToggleExpand={() =>
                      setExpandedKey((current) => (current === key ? null : key))
                    }
                    onChange={(next) => onDecision(key, next)}
                  />
                )
              })}
            </tbody>
          </table>
        )}
        {remainingCount > 0 && (
          <div className="flex justify-center border-t border-border-subtle p-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
            >
              Show {Math.min(PAGE_SIZE, remainingCount)} more ({remainingCount} remaining)
            </Button>
          </div>
        )}
      </div>

      {confirmError && (
        <Notice tone="error" title="Could not complete the import" className="shrink-0">
          <p>{confirmError}</p>
        </Notice>
      )}

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-md border border-border-subtle bg-panel px-3 py-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
          <span>
            Selected{' '}
            <span className="font-semibold text-foreground tabular-nums">
              {summary.selectedEntries}
            </span>
          </span>
          <span>
            Existing{' '}
            <span className="text-foreground tabular-nums">{summary.uniqueExistingProblems}</span>
          </span>
          <span>
            New <span className="text-foreground tabular-nums">{summary.createEntries}</span>
          </span>
          <span>
            Skipped <span className="text-foreground tabular-nums">{summary.skippedEntries}</span>
          </span>
          {summary.missingDetailsEntries > 0 && (
            <span className="text-foreground">
              {summary.missingDetailsEntries} selected entr
              {summary.missingDetailsEntries === 1 ? 'y needs' : 'ies need'} details
            </span>
          )}
          {summary.undecidedEntries > 0 && (
            <span>{summary.undecidedEntries} undecided will be skipped</span>
          )}
          <span>Expires {formatTime(preview.expiresAt)}</span>
        </div>
        <div className="flex items-center gap-2">
          {canRefresh && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onRefreshPreview}
              disabled={refreshing || confirming}
            >
              <RefreshCw
                className={refreshing ? 'size-3.5 animate-spin' : 'size-3.5'}
                aria-hidden="true"
              />
              {refreshing ? 'Refreshing...' : 'Refresh preview'}
            </Button>
          )}
          <Button
            variant="primary"
            onClick={onConfirm}
            disabled={confirmBlocked}
            title={
              summary.missingDetailsEntries > 0
                ? 'Resolve entries that need details first.'
                : expired
                  ? 'Refresh the preview first.'
                  : undefined
            }
          >
            {confirming ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <ShieldCheck className="size-3.5" aria-hidden="true" />
            )}
            {confirming
              ? isResync
                ? 'Resynchronizing...'
                : 'Importing...'
              : isResync
                ? `Confirm resync (${summary.selectedEntries})`
                : `Confirm import (${summary.selectedEntries})`}
          </Button>
        </div>
      </div>
    </div>
  )
}

export type { ImportPreview }
