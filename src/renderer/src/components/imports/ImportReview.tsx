import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  SquareArrowOutUpRight
} from 'lucide-react'
import type { ImportPreview } from '@shared/types/import'
import type { DecisionsMap, EntryDecisionState, PreviewFilter } from '@/lib/import-review'
import {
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
import { ImportEntryCard } from './ImportEntryCard'

const FILTER_OPTIONS: Array<{ value: PreviewFilter; label: string }> = [
  { value: 'all', label: 'All entries' },
  { value: 'needs_review', label: 'Needs review' },
  { value: 'existing_problem', label: 'Existing match' },
  { value: 'explicit_reference', label: 'Problem link found' },
  { value: 'ambiguous', label: 'Ambiguous' },
  { value: 'unresolved', label: 'No reference' },
  { value: 'conflict', label: 'Conflict' },
  { value: 'unavailable', label: 'Unavailable' }
]

const PAGE_SIZE = 80

export function ImportReview({
  preview,
  decisions,
  categoryName,
  expired,
  refreshing,
  confirming,
  confirmError,
  onDecision,
  onBulkReliable,
  onBulkSkipUndecided,
  onRefreshPreview,
  onConfirm
}: {
  preview: ImportPreview
  decisions: DecisionsMap
  categoryName: string
  expired: boolean
  refreshing: boolean
  confirming: boolean
  confirmError: string | null
  onDecision: (key: string, state: EntryDecisionState) => void
  onBulkReliable: () => void
  onBulkSkipUndecided: () => void
  onRefreshPreview: () => void
  onConfirm: () => void
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<PreviewFilter>('all')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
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
  const hasAttention = preview.entries.some(
    (entry) => entryKey(entry) && needsReview(entry) && (decisions[entryKey(entry)]?.action ?? 'undecided') === 'undecided'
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
    const key = findNextAttentionKey(
      preview.entries,
      decisions,
      focusRequest?.key ?? null
    )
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
    if (index >= 0) {
      setVisibleCount((count) => Math.max(count, index + 1))
    }
    setFocusRequest((previous) => ({ key, tick: (previous?.tick ?? 0) + 1 }))
  }

  const confirmBlocked =
    expired || refreshing || confirming || !preview.canConfirm || summary.missingDetailsEntries > 0

  const canRefresh = expired || !preview.canConfirm

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="flex min-w-0 flex-col gap-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-border-subtle bg-background/35 px-2.5 py-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-foreground">
              YouTube playlist: {preview.playlist.title ?? 'Title unavailable'}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Playlist metadata and video titles come from YouTube. Video titles here are temporary for
              this review and are not stored.
            </p>
            <p className="mt-0.5 break-all font-mono text-[10px] text-subtle-foreground">
              {preview.playlist.playlistUrl}
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              void window.api.openExternalUrl(preview.playlist.playlistUrl).catch(() => undefined)
            }}
          >
            <SquareArrowOutUpRight className="size-3.5" aria-hidden="true" />
            Open playlist on YouTube
          </Button>
        </div>

        {!preview.isComplete && (
          <Notice tone="warning" title="Playlist retrieval was incomplete">
            <p>
              The playlist was not fully retrieved
              {preview.incompleteReason ? ` (${preview.incompleteReason})` : ''}. Confirmation is
              disabled until a complete preview is prepared.
            </p>
            {canRefresh && (
              <Button
                size="sm"
                variant="secondary"
                className="mt-1.5"
                onClick={onRefreshPreview}
                disabled={refreshing || confirming}
              >
                <RefreshCw
                  className={refreshing ? 'size-3.5 animate-spin' : 'size-3.5'}
                  aria-hidden="true"
                />
                Prepare fresh preview
              </Button>
            )}
          </Notice>
        )}

        {expired && (
          <Notice tone="error" title="This preview expired">
            <p>
              Previews last 15 minutes. Your decisions are kept when you prepare a fresh preview of
              the same playlist items.
            </p>
            <Button
              size="sm"
              variant="secondary"
              className="mt-1.5"
              onClick={onRefreshPreview}
              disabled={refreshing || confirming}
            >
              <RefreshCw
                className={refreshing ? 'size-3.5 animate-spin' : 'size-3.5'}
                aria-hidden="true"
              />
              {refreshing ? 'Preparing fresh preview...' : 'Prepare fresh preview'}
            </Button>
          </Notice>
        )}

        {isResync && (
          <Notice tone="info" title="Resynchronization behavior">
            <p>
              Removed playlist videos remove only their playlist-managed tutorial links. Canonical
              problems, category links, and practice progress stay. Entries you skip keep their
              current local records untouched.
            </p>
            {preview.removedSources.length > 0 ? (
              <>
                <p className="mt-1 font-medium text-foreground">
                  These {preview.removedSources.length} playlist video
                  {preview.removedSources.length === 1 ? ' is' : 's are'} no longer in the playlist
                  and will lose their playlist-managed tutorial link on confirm:
                </p>
                <ul className="mt-1 max-h-28 list-disc overflow-y-auto pl-4">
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
              </>
            ) : (
              <p className="mt-1">No playlist-managed tutorial links will be removed.</p>
            )}
          </Notice>
        )}

        <div className="flex flex-col gap-2 rounded-md border border-border-subtle bg-background/25 p-2">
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
                placeholder="Search preview by title, video id, problem title, or link..."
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
              className="h-7 w-auto min-w-36 text-xs"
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
              Next needing review
            </Button>
            <span className="ml-auto text-[11px] text-muted-foreground">
              Showing {visibleEntries.length} of {preview.entries.length}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={onBulkReliable}
              disabled={summary.reliableUndecidedEntries === 0 || confirming}
            >
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              Use reliable matches ({summary.reliableUndecidedEntries})
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={onBulkSkipUndecided}
              disabled={summary.undecidedAvailableEntries === 0 || confirming}
            >
              Skip undecided ({summary.undecidedAvailableEntries})
            </Button>
            <span className="text-[11px] text-muted-foreground">
              Bulk actions change only entries that are still undecided.
            </span>
          </div>
        </div>

        <div ref={listRef} className="flex flex-col gap-2" aria-label="Playlist entries">
          {visibleEntries.length === 0 ? (
            <p className="rounded-md border border-dashed border-border-subtle px-3 py-6 text-center text-xs text-muted-foreground">
              {preview.entries.length === 0
                ? 'This playlist has no entries.'
                : 'No entries match the current search and filter.'}
            </p>
          ) : (
            visibleEntries.map((entry) => {
              const key = entryKey(entry)
              return (
                <ImportEntryCard
                  key={entry.entryId}
                  entry={entry}
                  decision={decisions[key] ?? { action: 'undecided' }}
                  onChange={(next) => onDecision(key, next)}
                />
              )
            })
          )}
          {remainingCount > 0 && (
            <div className="flex justify-center">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              >
                Show {Math.min(PAGE_SIZE, remainingCount)} more entries ({remainingCount} remaining)
              </Button>
            </div>
          )}
        </div>
      </div>

      <aside className="h-fit rounded-md border border-border bg-[color-mix(in_srgb,var(--palette-surface)_55%,var(--palette-background))] p-3 lg:sticky lg:top-0">
        <div className="flex flex-col gap-2.5">
          <div>
            <h3 className="text-xs font-semibold text-foreground">
              {isResync ? 'Resync summary' : 'Import summary'}
            </h3>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Target category: <span className="font-medium text-foreground">{categoryName}</span>
            </p>
          </div>

          <dl className="divide-y divide-border-subtle border-y border-border-subtle text-xs">
            <SummaryRow label="Selected entries" value={summary.selectedEntries} />
            <SummaryRow label="Existing problems reused" value={summary.uniqueExistingProblems} />
            <SummaryRow label="New problems to create" value={summary.createEntries} />
            <SummaryRow label="Skipped entries" value={summary.skippedEntries} />
          </dl>

          {summary.undecidedEntries > 0 && (
            <p className="text-[11px] text-muted-foreground">
              {summary.undecidedEntries} undecided entr{summary.undecidedEntries === 1 ? 'y' : 'ies'}{' '}
              will be skipped. Unavailable entries are always skipped.
            </p>
          )}

          {summary.missingDetailsEntries > 0 && (
            <Notice tone="warning">
              <p className="font-medium text-foreground">
                {summary.missingDetailsEntries} selected entr
                {summary.missingDetailsEntries === 1 ? 'y needs' : 'ies need'} details.
              </p>
              <p className="mt-0.5">
                Add a problem title, fix an invalid URL, or select an existing problem before
                confirming.
              </p>
            </Notice>
          )}

          <p className="text-[10px] text-subtle-foreground">
            These counts describe the review plan. Final saved counts come from the database after
            confirmation.
          </p>

          <p className="text-[11px] text-muted-foreground">
            Preview expires at {formatTime(preview.expiresAt)}.
          </p>

          {confirmError && (
            <Notice tone="error" title="Could not complete the import">
              <p>{confirmError}</p>
            </Notice>
          )}

          {canRefresh && (
            <Button
              variant="secondary"
              onClick={onRefreshPreview}
              disabled={refreshing || confirming}
              className="w-full"
            >
              <RefreshCw
                className={refreshing ? 'size-3.5 animate-spin' : 'size-3.5'}
                aria-hidden="true"
              />
              {refreshing ? 'Preparing fresh preview...' : 'Prepare fresh preview'}
            </Button>
          )}

          <Button
            variant="primary"
            onClick={onConfirm}
            disabled={confirmBlocked}
            className="w-full"
            title={
              summary.missingDetailsEntries > 0
                ? 'Resolve entries that need details first.'
                : expired
                  ? 'Prepare a fresh preview first.'
                  : undefined
            }
          >
            {confirming ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-3.5" aria-hidden="true" />
            )}
            {confirming
              ? isResync
                ? 'Resynchronizing...'
                : 'Importing...'
              : isResync
                ? 'Confirm resync'
                : 'Confirm import'}
          </Button>
          <p className="text-[10px] text-subtle-foreground">
            Confirmation runs in one database transaction. If it fails, nothing is saved.
          </p>
        </div>
      </aside>
    </div>
  )
}

function SummaryRow({ label, value }: { label: string; value: number }): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-mono text-xs font-semibold text-foreground tabular-nums">{value}</dd>
    </div>
  )
}
