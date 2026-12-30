import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  Info,
  ListVideo,
  Play,
  RefreshCw,
  Search,
  Trash2,
  Upload
} from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'
import { CompletionToggle } from '@/components/ui/completion-toggle'
import { Input, Select } from '@/components/ui/input'
import { ProgressBar, Notice } from '@/components/ui/primitives'
import {
  ActionMenu,
  ContextMenu,
  useContextMenu,
  type ActionMenuItem
} from '@/components/ui/action-menu'
import { Dialog } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States'
import { formatDateTime, formatPercent, pluralize } from '@/lib/format'
import { CLIPBOARD_MESSAGES, copyTextWithToast } from '@/lib/clipboard'
import { solvedActionLabel, videoContextActions, watchedActionLabel } from '@/lib/context-actions'
import type { PlaylistDetail, PlaylistEntryView } from '@shared/types/playlist'
import { cn } from '@/lib/utils'

type WatchFilter = 'all' | 'watched' | 'unwatched'
type SolvedFilter = 'all' | 'solved' | 'pending'

const EMPTY_ENTRIES: PlaylistEntryView[] = []

export function PlaylistDetailView({ playlistId }: { playlistId: string }): React.JSX.Element {
  const categories = useAppStore((state) => state.categories)
  const playlists = useAppStore((state) => state.playlists)
  const dataVersion = useAppStore((state) => state.dataVersion)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const refreshPlaylists = useAppStore((state) => state.refreshPlaylists)
  const openTutorial = useAppStore((state) => state.openTutorial)
  const openImportDialog = useAppStore((state) => state.openImportDialog)
  const navigate = useAppStore((state) => state.navigate)
  const addToast = useAppStore((state) => state.addToast)

  const [detail, setDetail] = useState<PlaylistDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [query, setQuery] = useState('')
  const [watchFilter, setWatchFilter] = useState<WatchFilter>('all')
  const [solvedFilter, setSolvedFilter] = useState<SolvedFilter>('all')
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null)
  const [busyProblemId, setBusyProblemId] = useState<string | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu()

  const summary = playlists.find((playlist) => playlist.id === playlistId) ?? null

  useEffect(() => {
    let cancelled = false
    window.api.playlists
      .getDetail(playlistId)
      .then((response) => {
        if (cancelled) return
        if (response.ok) {
          setDetail(response.data)
          setError(null)
        } else {
          setError(response.error.message)
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not load this playlist.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [playlistId, dataVersion, reloadTick])

  const openExternal = async (url: string): Promise<void> => {
    try {
      const response = await window.api.openExternalUrl(url)
      if (!response.ok) addToast(response.error.message, 'error')
    } catch {
      addToast('Could not open the link.', 'error')
    }
  }

  const copy = (text: string | null | undefined, message: string): void => {
    if (!text) return
    void copyTextWithToast(text, message, addToast)
  }

  const entries = detail?.entries ?? EMPTY_ENTRIES
  const categoryNames = (detail?.playlist.categoryIds ?? summary?.categoryIds ?? [])
    .map((categoryId) => categories.find((category) => category.id === categoryId)?.name)
    .filter((name): name is string => Boolean(name))

  const watchedCount = entries.filter((entry) => entry.isWatched).length
  const problemEntries = entries.filter((entry) => entry.problemId)
  const uniqueProblemIds = [...new Set(problemEntries.map((entry) => entry.problemId))]
  const solvedCount = uniqueProblemIds.filter(
    (problemId) => problemEntries.find((entry) => entry.problemId === problemId)?.isSolved
  ).length
  const watchedPercent = entries.length === 0 ? 0 : (watchedCount / entries.length) * 100
  const solvedPercent =
    uniqueProblemIds.length === 0 ? 0 : (solvedCount / uniqueProblemIds.length) * 100

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return entries.filter((entry) => {
      if (watchFilter === 'watched' && !entry.isWatched) return false
      if (watchFilter === 'unwatched' && entry.isWatched) return false
      if (solvedFilter === 'solved' && entry.isSolved !== true) return false
      if (solvedFilter === 'pending' && entry.isSolved !== false) return false
      if (!needle) return true
      return [entry.title ?? '', entry.problemTitle ?? '', entry.problemUrl ?? '']
        .join(' ')
        .toLowerCase()
        .includes(needle)
    })
  }, [entries, query, watchFilter, solvedFilter])

  const continueEntry =
    entries.find((entry) => entry.videoId && !entry.isWatched) ??
    entries.find((entry) => entry.videoId) ??
    null

  const openEntry = (entry: PlaylistEntryView): void => {
    if (!entry.videoId) return
    void openTutorial({
      videoUrl: entry.videoUrl,
      videoId: entry.videoId,
      title: entry.title ?? entry.problemTitle ?? 'Tutorial',
      problemId: entry.problemId,
      problemTitle: entry.problemTitle,
      playlistId,
      entryId: entry.id
    })
  }

  const toggleWatched = async (entry: PlaylistEntryView): Promise<void> => {
    if (busyEntryId) return
    setBusyEntryId(entry.id)
    try {
      const response = await window.api.playlists.setEntryWatched({
        entryId: entry.id,
        watched: !entry.isWatched
      })
      if (response.ok) {
        setDetail((previous) =>
          previous
            ? {
                ...previous,
                entries: previous.entries.map((item) =>
                  item.id === entry.id ? response.data : item
                )
              }
            : previous
        )
        void refreshPlaylists()
      } else {
        addToast(response.error.message, 'error')
      }
    } catch {
      addToast('Could not update watched state.', 'error')
    } finally {
      setBusyEntryId(null)
    }
  }

  const toggleSolved = async (entry: PlaylistEntryView): Promise<void> => {
    if (!entry.problemId || busyProblemId) return
    setBusyProblemId(entry.problemId)
    const nextSolved = !entry.isSolved
    try {
      const response = await window.api.problems.setSolved({
        id: entry.problemId,
        isSolved: nextSolved
      })
      if (response.ok) {
        setDetail((previous) =>
          previous
            ? {
                ...previous,
                entries: previous.entries.map((item) =>
                  item.problemId === entry.problemId
                    ? { ...item, isSolved: response.data.isSolved }
                    : item
                )
              }
            : previous
        )
        await refreshCore()
      } else {
        addToast(response.error.message, 'error')
      }
    } catch {
      addToast('Could not update completion state.', 'error')
    } finally {
      setBusyProblemId(null)
    }
  }

  const deleteLocalData = async (): Promise<void> => {
    if (deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const response = await window.api.playlists.deleteLocalData(playlistId)
      if (response.ok) {
        addToast('Local playlist data deleted. Problems and progress stay.')
        setDeleteOpen(false)
        navigate('playlists')
        await refreshCore()
      } else {
        setDeleteError(response.error.message)
      }
    } catch {
      setDeleteError('Could not delete the local playlist data.')
    } finally {
      setDeleting(false)
    }
  }

  const resync = (): void => {
    const playlist = detail?.playlist ?? summary
    if (playlist) openImportDialog({ mode: 'resync', playlist })
  }

  const importProblems = (): void => {
    const playlist = detail?.playlist ?? summary
    if (playlist) openImportDialog({ mode: 'import', destination: 'problems', playlist })
  }

  const openEntryMenu = (event: React.MouseEvent<HTMLElement>, entry: PlaylistEntryView): void => {
    const actions = videoContextActions({
      hasVideo: Boolean(entry.videoId),
      hasProblem: Boolean(entry.problemId),
      hasProblemUrl: Boolean(entry.problemUrl)
    })
    const items = actions
      .map((action): ActionMenuItem | null => {
        switch (action) {
          case 'playVideo':
            return {
              label: 'Play video',
              icon: <Play className="size-3.5" aria-hidden="true" />,
              onSelect: () => openEntry(entry)
            }
          case 'openOnYouTube':
            return {
              label: 'Open on YouTube',
              icon: <ExternalLink className="size-3.5" aria-hidden="true" />,
              onSelect: () => {
                const url =
                  entry.videoUrl ??
                  (entry.videoId ? `https://www.youtube.com/watch?v=${entry.videoId}` : null)
                if (url) void openExternal(url)
              }
            }
          case 'copyVideoUrl':
            return {
              label: 'Copy video URL',
              icon: <Copy className="size-3.5" aria-hidden="true" />,
              onSelect: () => copy(entry.videoUrl, CLIPBOARD_MESSAGES.videoUrl)
            }
          case 'copyVideoTitle':
            return {
              label: 'Copy video title',
              icon: <Copy className="size-3.5" aria-hidden="true" />,
              onSelect: () => copy(entry.problemTitle ?? entry.title, CLIPBOARD_MESSAGES.videoTitle)
            }
          case 'toggleWatched':
            return {
              label: watchedActionLabel(entry.isWatched),
              icon: entry.isWatched ? (
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
              ) : (
                <Circle className="size-3.5" aria-hidden="true" />
              ),
              onSelect: () => void toggleWatched(entry)
            }
          case 'toggleSolved':
            return {
              label: solvedActionLabel(entry.isSolved === true),
              icon: <CheckCircle2 className="size-3.5" aria-hidden="true" />,
              onSelect: () => void toggleSolved(entry)
            }
          case 'openProblem':
            return {
              label: 'Open problem',
              icon: <ExternalLink className="size-3.5" aria-hidden="true" />,
              onSelect: () => entry.problemUrl && void openExternal(entry.problemUrl)
            }
          case 'copyProblemUrl':
            return {
              label: 'Copy problem URL',
              icon: <Copy className="size-3.5" aria-hidden="true" />,
              onSelect: () => copy(entry.problemUrl, CLIPBOARD_MESSAGES.problemUrl)
            }
          default:
            return null
        }
      })
      .filter((item): item is ActionMenuItem => Boolean(item))
    openContextMenu(event, items, 'Video actions')
  }

  const title = detail?.playlist.title ?? summary?.title ?? 'YouTube playlist'
  const playlistUrl = detail?.playlist.playlistUrl ?? summary?.playlistUrl ?? null
  const lastSyncedAt = detail?.playlist.lastSyncedAt ?? summary?.lastSyncedAt ?? null
  const metadataExpiresAt = detail?.playlist.metadataExpiresAt ?? summary?.metadataExpiresAt ?? null
  const youtubePlaylistId = detail?.playlist.youtubePlaylistId ?? summary?.youtubePlaylistId ?? ''

  if (loading && !detail) {
    return (
      <div className="p-4">
        <LoadingState label="Loading playlist..." />
      </div>
    )
  }

  if (error && !detail) {
    return (
      <div className="p-4">
        <ErrorState message={error} onRetry={() => setReloadTick((tick) => tick + 1)} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] text-muted-foreground">
            {pluralize(entries.length, 'video')}
            {categoryNames.length > 0 ? ` · ${categoryNames.join(', ')}` : ' · No linked category'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="primary"
            disabled={!continueEntry}
            onClick={() => continueEntry && openEntry(continueEntry)}
          >
            <Play className="size-3.5" aria-hidden="true" />
            Continue learning
          </Button>
          <ActionMenu
            triggerLabel="Playlist actions"
            triggerClassName="size-7 border border-border-subtle bg-card"
            items={[
              {
                label: 'Resync playlist',
                icon: <RefreshCw className="size-3.5" aria-hidden="true" />,
                onSelect: resync
              },
              {
                label: 'Open on YouTube',
                icon: <ExternalLink className="size-3.5" aria-hidden="true" />,
                onSelect: () => playlistUrl && void openExternal(playlistUrl)
              },
              {
                label: 'Copy playlist URL',
                icon: <Copy className="size-3.5" aria-hidden="true" />,
                onSelect: () => copy(playlistUrl, CLIPBOARD_MESSAGES.playlistUrl)
              },
              {
                label: 'Copy playlist name',
                icon: <Copy className="size-3.5" aria-hidden="true" />,
                onSelect: () => copy(title, CLIPBOARD_MESSAGES.playlistName)
              },
              {
                label: 'Import coding problems',
                icon: <Upload className="size-3.5" aria-hidden="true" />,
                onSelect: importProblems
              },
              {
                label: 'Playlist details',
                icon: <Info className="size-3.5" aria-hidden="true" />,
                onSelect: () => setDetailsOpen(true)
              },
              {
                label: 'Delete local playlist data',
                icon: <Trash2 className="size-3.5" aria-hidden="true" />,
                danger: true,
                onSelect: () => {
                  setDeleteError(null)
                  setDeleteOpen(true)
                }
              }
            ]}
          />
        </div>
      </div>

      {entries.length > 0 && (
        <div className="grid gap-3 rounded-md border border-border-subtle bg-card px-4 py-3 sm:grid-cols-2">
          <div>
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-foreground">Watched</span>
              <span className="font-mono text-muted-foreground tabular-nums">
                {watchedCount}/{entries.length} · {formatPercent(watchedPercent)}
              </span>
            </div>
            <ProgressBar
              value={watchedPercent}
              label="Playlist watched progress"
              size="sm"
              className="mt-2"
            />
          </div>
          {uniqueProblemIds.length > 0 && (
            <div>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">Problems solved</span>
                <span className="font-mono text-muted-foreground tabular-nums">
                  {solvedCount}/{uniqueProblemIds.length} · {formatPercent(solvedPercent)}
                </span>
              </div>
              <ProgressBar
                value={solvedPercent}
                label="Playlist solved progress"
                size="sm"
                className="mt-2"
              />
            </div>
          )}
        </div>
      )}

      {!detail?.hasEntries && entries.length === 0 ? (
        <div className="flex flex-col gap-2 rounded-md border border-border-subtle bg-card p-4">
          <Notice tone="info" title="No stored video list yet">
            <p>
              Resync to load its videos and watched progress. Existing problems and solved progress
              stay.
            </p>
          </Notice>
          <div>
            <Button size="sm" variant="secondary" onClick={resync}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Resync playlist
            </Button>
          </div>
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<ListVideo className="size-5" aria-hidden="true" />}
          title="No current videos"
          description="Resync the playlist to refresh its current videos."
          action={
            <Button variant="secondary" size="sm" onClick={resync}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Resync playlist
            </Button>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search this playlist..."
                aria-label="Search playlist videos"
                className="h-7 bg-input pl-7 text-xs"
              />
            </div>
            <Select
              value={watchFilter}
              onChange={(event) => setWatchFilter(event.target.value as WatchFilter)}
              aria-label="Filter by watched state"
              className="h-7 w-auto min-w-28 text-xs"
            >
              <option value="all">All videos</option>
              <option value="watched">Watched</option>
              <option value="unwatched">Unwatched</option>
            </Select>
            <Select
              value={solvedFilter}
              onChange={(event) => setSolvedFilter(event.target.value as SolvedFilter)}
              aria-label="Filter by solved state"
              className="h-7 w-auto min-w-28 text-xs"
            >
              <option value="all">All problems</option>
              <option value="solved">Solved</option>
              <option value="pending">Pending</option>
            </Select>
            <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">
              {filtered.length} / {entries.length} shown
            </span>
          </div>

          <div className="overflow-x-auto rounded-md border border-border-subtle bg-card">
            {filtered.length === 0 ? (
              <p className="px-3 py-8 text-center text-xs text-muted-foreground">
                No videos match the current search and filters.
              </p>
            ) : (
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <caption className="sr-only">Videos in {title}</caption>
                <thead>
                  <tr className="border-b border-border-subtle bg-toolbar text-[11px] text-muted-foreground">
                    <th scope="col" className="w-10 px-2 py-2 text-right font-medium">
                      #
                    </th>
                    <th scope="col" className="px-2 py-2 font-medium">
                      Video / Problem
                    </th>
                    <th scope="col" className="w-20 px-2 py-2 text-center font-medium">
                      Watched
                    </th>
                    <th scope="col" className="w-20 px-2 py-2 text-center font-medium">
                      Solved
                    </th>
                    <th scope="col" className="w-20 px-2 py-2 text-right font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((entry) => {
                    const busyWatch = busyEntryId === entry.id
                    const busySolve = Boolean(entry.problemId && busyProblemId === entry.problemId)
                    const displayTitle =
                      entry.problemTitle ??
                      entry.title ??
                      (entry.detailsAvailable
                        ? 'Untitled video'
                        : 'Details expired — resync to refresh')
                    const secondaryTitle =
                      entry.problemTitle && entry.title && entry.title !== entry.problemTitle
                        ? entry.title
                        : null
                    const hasProblem = Boolean(entry.problemId)
                    return (
                      <tr
                        key={entry.id}
                        onContextMenu={(event) => openEntryMenu(event, entry)}
                        className="border-b border-border-subtle align-middle last:border-b-0 hover:bg-row-hover"
                      >
                        <td className="px-2 py-1.5 text-right align-middle font-mono text-[10px] text-subtle-foreground tabular-nums">
                          {entry.position + 1}
                        </td>
                        <td className="max-w-0 px-2 py-1.5 align-middle">
                          <div className="flex min-w-0 flex-col">
                            {entry.videoId ? (
                              <button
                                type="button"
                                onClick={() => openEntry(entry)}
                                className="block max-w-full cursor-pointer truncate text-left text-[13px] font-medium text-foreground hover:underline"
                                title={displayTitle}
                              >
                                {displayTitle}
                              </button>
                            ) : (
                              <span
                                className="truncate text-[13px] font-medium text-muted-foreground"
                                title={displayTitle}
                              >
                                {displayTitle}
                              </span>
                            )}
                            {secondaryTitle && (
                              <span
                                className="block max-w-full truncate text-[11px] text-muted-foreground"
                                title={secondaryTitle}
                              >
                                {secondaryTitle}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-center align-middle">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={entry.isWatched}
                            disabled={busyWatch}
                            aria-label={
                              entry.isWatched
                                ? `Mark ${displayTitle} as unwatched`
                                : `Mark ${displayTitle} as watched`
                            }
                            title={entry.isWatched ? 'Watched. Click to unmark.' : 'Mark watched'}
                            onClick={() => void toggleWatched(entry)}
                            className={cn(
                              'inline-flex size-6 cursor-pointer items-center justify-center rounded-full transition-colors disabled:opacity-50',
                              entry.isWatched
                                ? 'text-foreground'
                                : 'text-subtle-foreground hover:bg-hover hover:text-foreground'
                            )}
                          >
                            {entry.isWatched ? (
                              <CheckCircle2 className="size-4" aria-hidden="true" />
                            ) : (
                              <Circle className="size-4" aria-hidden="true" />
                            )}
                          </button>
                        </td>
                        <td className="px-2 py-1.5 text-center align-middle">
                          {hasProblem ? (
                            <CompletionToggle
                              checked={entry.isSolved === true}
                              busy={busySolve}
                              label={
                                entry.isSolved
                                  ? `Mark ${entry.problemTitle ?? displayTitle} as pending`
                                  : `Mark ${entry.problemTitle ?? displayTitle} as solved`
                              }
                              onChange={() => void toggleSolved(entry)}
                            />
                          ) : (
                            <span
                              className="text-[11px] text-subtle-foreground"
                              title="No linked coding problem"
                            >
                              —
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-1.5 text-right align-middle">
                          <div className="flex items-center justify-end gap-0.5">
                            {entry.videoId && (
                              <Button
                                size="iconSm"
                                variant="ghost"
                                aria-label={`Play tutorial ${displayTitle}`}
                                title="Play tutorial"
                                onClick={() => openEntry(entry)}
                              >
                                <Play className="size-3.5" aria-hidden="true" />
                              </Button>
                            )}
                            {entry.problemUrl && (
                              <Button
                                size="iconSm"
                                variant="ghost"
                                aria-label={`Open coding problem for ${entry.problemTitle ?? displayTitle}`}
                                title="Open coding problem"
                                onClick={() => void openExternal(entry.problemUrl as string)}
                              >
                                <ExternalLink className="size-3.5" aria-hidden="true" />
                              </Button>
                            )}
                            {!entry.videoId && !entry.problemUrl && (
                              <span className="text-[11px] text-subtle-foreground">—</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {detailsOpen && (
        <Dialog title="Playlist details" onClose={() => setDetailsOpen(false)} size="md">
          <dl className="grid grid-cols-[140px_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
            <dt className="text-muted-foreground">YouTube playlist ID</dt>
            <dd className="min-w-0 break-all font-mono text-[11px] text-foreground">
              {youtubePlaylistId}
            </dd>
            <dt className="text-muted-foreground">Playlist URL</dt>
            <dd className="min-w-0 break-all font-mono text-[11px] text-foreground">
              {playlistUrl}
            </dd>
            <dt className="text-muted-foreground">Last synced</dt>
            <dd className="text-foreground">{formatDateTime(lastSyncedAt)}</dd>
            <dt className="text-muted-foreground">Retained YouTube metadata</dt>
            <dd className="text-foreground">
              {metadataExpiresAt
                ? `Temporary, refreshes by ${formatDateTime(metadataExpiresAt)}`
                : 'Expired or not retained. Resync to refresh titles and links.'}
            </dd>
          </dl>
        </Dialog>
      )}

      <ContextMenu state={contextMenu} onClose={closeContextMenu} />

      {deleteOpen && (
        <ConfirmDialog
          title="Delete local playlist data"
          confirmLabel="Delete local data"
          tone="danger"
          busy={deleting}
          error={deleteError}
          onCancel={() => {
            if (deleting) return
            setDeleteOpen(false)
            setDeleteError(null)
          }}
          onConfirm={() => void deleteLocalData()}
        >
          <p>
            Delete local data for{' '}
            <span className="font-medium text-foreground">&ldquo;{title}&rdquo;</span>?
          </p>
          <p>
            This removes the saved playlist record, its video list and watched state, its category
            links, and its playlist-managed tutorial links from AlgoTrack. It does not delete the
            YouTube playlist. Problems, solved progress, and manual tutorial links stay.
          </p>
        </ConfirmDialog>
      )}
    </div>
  )
}
