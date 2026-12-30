import { useEffect, useState } from 'react'
import {
  ChevronRight,
  Copy,
  ExternalLink,
  ListVideo,
  Play,
  RefreshCw,
  Tag,
  Trash2,
  Unlink,
  Upload
} from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'
import { ProgressBar } from '@/components/ui/primitives'
import {
  ActionMenu,
  ContextMenu,
  useContextMenu,
  type ActionMenuItem
} from '@/components/ui/action-menu'
import { Dialog } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States'
import { PlaylistDetailView } from '@/components/playlists/PlaylistDetailView'
import { formatPercent, pluralize } from '@/lib/format'
import { CLIPBOARD_MESSAGES, copyTextWithToast } from '@/lib/clipboard'
import { playlistContextActions } from '@/lib/context-actions'
import type { PlaylistSummary } from '@shared/types/playlist'

type PendingRemove = { playlist: PlaylistSummary; categoryId: string; categoryName: string } | null

export function Playlists(): React.JSX.Element {
  const selectedPlaylistId = useAppStore((state) => state.selectedPlaylistId)
  if (selectedPlaylistId) {
    return <PlaylistDetailView key={selectedPlaylistId} playlistId={selectedPlaylistId} />
  }
  return <PlaylistOverview />
}

function PlaylistOverview(): React.JSX.Element {
  const playlists = useAppStore((state) => state.playlists)
  const playlistsLoading = useAppStore((state) => state.playlistsLoading)
  const playlistsError = useAppStore((state) => state.playlistsError)
  const categories = useAppStore((state) => state.categories)
  const dataVersion = useAppStore((state) => state.dataVersion)
  const refreshPlaylists = useAppStore((state) => state.refreshPlaylists)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const openImportDialog = useAppStore((state) => state.openImportDialog)
  const openPlaylist = useAppStore((state) => state.openPlaylist)
  const addToast = useAppStore((state) => state.addToast)

  const [pendingRemove, setPendingRemove] = useState<PendingRemove>(null)
  const [pendingDelete, setPendingDelete] = useState<PlaylistSummary | null>(null)
  const [manageCategoriesFor, setManageCategoriesFor] = useState<PlaylistSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu()

  useEffect(() => {
    void refreshPlaylists()
  }, [refreshPlaylists, dataVersion])

  const categoryName = (categoryId: string): string =>
    categories.find((category) => category.id === categoryId)?.name ?? 'Unknown category'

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

  const buildPlaylistMenu = (playlist: PlaylistSummary): ActionMenuItem[] => {
    const title = playlist.title ?? 'YouTube playlist'
    const hasEntries = playlist.study.entryCount > 0
    const actions = playlistContextActions(hasEntries)
    return actions
      .map((action): ActionMenuItem | null => {
        switch (action) {
          case 'openPlaylist':
            return {
              label: 'Open playlist',
              icon: <ListVideo className="size-3.5" aria-hidden="true" />,
              onSelect: () => openPlaylist(playlist.id)
            }
          case 'continueLearning':
            return {
              label: 'Continue learning',
              icon: <Play className="size-3.5" aria-hidden="true" />,
              onSelect: () => openPlaylist(playlist.id)
            }
          case 'openOnYouTube':
            return {
              label: 'Open on YouTube',
              icon: <ExternalLink className="size-3.5" aria-hidden="true" />,
              onSelect: () => void openExternal(playlist.playlistUrl)
            }
          case 'copyPlaylistUrl':
            return {
              label: 'Copy playlist URL',
              icon: <Copy className="size-3.5" aria-hidden="true" />,
              onSelect: () => copy(playlist.playlistUrl, CLIPBOARD_MESSAGES.playlistUrl)
            }
          case 'copyPlaylistName':
            return {
              label: 'Copy playlist name',
              icon: <Copy className="size-3.5" aria-hidden="true" />,
              onSelect: () => copy(title, CLIPBOARD_MESSAGES.playlistName)
            }
          case 'resync':
            return {
              label: 'Resync playlist',
              icon: <RefreshCw className="size-3.5" aria-hidden="true" />,
              onSelect: () => openImportDialog({ mode: 'resync', playlist })
            }
          case 'importProblems':
            return {
              label: 'Import coding problems',
              icon: <Upload className="size-3.5" aria-hidden="true" />,
              onSelect: () =>
                openImportDialog({ mode: 'import', destination: 'problems', playlist })
            }
          case 'deleteLocalData':
            return {
              label: 'Delete local playlist data',
              icon: <Trash2 className="size-3.5" aria-hidden="true" />,
              danger: true,
              divider: true,
              onSelect: () => {
                setActionError(null)
                setPendingDelete(playlist)
              }
            }
          default:
            return null
        }
      })
      .filter((item): item is ActionMenuItem => Boolean(item))
  }

  const confirmRemove = async (): Promise<void> => {
    if (!pendingRemove || busy) return
    setBusy(true)
    setActionError(null)
    try {
      const response = await window.api.playlists.removeFromCategory({
        playlistId: pendingRemove.playlist.id,
        categoryId: pendingRemove.categoryId
      })
      if (response.ok) {
        addToast(
          `Removed the playlist from ${pendingRemove.categoryName}. Problems and progress stay.`
        )
        setPendingRemove(null)
        await refreshCore()
      } else {
        setActionError(response.error.message)
      }
    } catch {
      setActionError('The operation failed. The category link was not removed.')
    } finally {
      setBusy(false)
    }
  }

  const confirmDeleteLocal = async (): Promise<void> => {
    if (!pendingDelete || busy) return
    setBusy(true)
    setActionError(null)
    try {
      const response = await window.api.playlists.deleteLocalData(pendingDelete.id)
      if (response.ok) {
        addToast('Local playlist data deleted. Problems and progress stay.')
        setPendingDelete(null)
        await refreshCore()
      } else {
        setActionError(response.error.message)
      }
    } catch {
      setActionError('The operation failed. Local playlist data was not deleted.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      {playlistsError && (
        <ErrorState message={playlistsError} onRetry={() => void refreshPlaylists()} />
      )}

      {playlistsLoading && playlists.length === 0 && !playlistsError ? (
        <LoadingState label="Loading playlists..." />
      ) : playlists.length === 0 && !playlistsError ? (
        <EmptyState
          icon={<ListVideo className="size-5" aria-hidden="true" />}
          title="No saved playlists"
          description="Save a public YouTube playlist to track videos and watched progress."
          action={
            <Button
              variant="primary"
              onClick={() => openImportDialog({ mode: 'import', destination: 'playlist' })}
            >
              <ListVideo className="size-3.5" aria-hidden="true" />
              Import playlist
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {playlists.map((playlist) => {
            const title = playlist.title ?? 'YouTube playlist'
            const study = playlist.study
            const watchedPercent =
              study.entryCount > 0 ? (study.watchedCount / study.entryCount) * 100 : 0
            const solvedPercent =
              study.problemCount > 0 ? (study.solvedCount / study.problemCount) * 100 : 0
            const linkedCategories = playlist.categoryIds.map(categoryName)
            const canContinue = study.entryCount > 0 && study.watchedCount < study.entryCount
            const menuItems = buildPlaylistMenu(playlist)
            if (playlist.categoryIds.length > 0) {
              menuItems.splice(-1, 0, {
                label: 'Manage linked categories',
                icon: <Tag className="size-3.5" aria-hidden="true" />,
                onSelect: () => setManageCategoriesFor(playlist)
              })
            }
            return (
              <li
                key={playlist.id}
                onContextMenu={(event) => openContextMenu(event, menuItems, `Actions for ${title}`)}
                className="flex flex-col gap-2 rounded-md border border-border-subtle bg-card p-3 transition-colors hover:border-border"
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => openPlaylist(playlist.id)}
                    className="group flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-left"
                  >
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-panel text-muted-foreground group-hover:text-foreground">
                      <ListVideo className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-semibold text-foreground">
                        {title}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        {study.entryCount > 0
                          ? pluralize(study.entryCount, 'video')
                          : 'Video list not loaded yet'}
                        {study.problemCount > 0
                          ? ` · ${pluralize(study.problemCount, 'problem')}`
                          : ''}
                      </span>
                      {linkedCategories.length > 0 && (
                        <span className="mt-0.5 block truncate text-[11px] text-subtle-foreground">
                          {linkedCategories.join(', ')}
                        </span>
                      )}
                    </span>
                    <ChevronRight
                      className="mt-1 size-4 shrink-0 text-subtle-foreground transition-colors group-hover:text-foreground"
                      aria-hidden="true"
                    />
                  </button>
                  <ActionMenu triggerLabel={`Actions for ${title}`} items={menuItems} />
                </div>

                {study.entryCount > 0 ? (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-muted-foreground">Watched</span>
                      <span className="font-mono text-foreground tabular-nums">
                        {study.watchedCount}/{study.entryCount} · {formatPercent(watchedPercent)}
                      </span>
                    </div>
                    <ProgressBar
                      value={watchedPercent}
                      label={`${title} watched progress`}
                      size="sm"
                    />
                    {study.problemCount > 0 && (
                      <>
                        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-muted-foreground">Problems solved</span>
                          <span className="font-mono text-foreground tabular-nums">
                            {study.solvedCount}/{study.problemCount} ·{' '}
                            {formatPercent(solvedPercent)}
                          </span>
                        </div>
                        <ProgressBar
                          value={solvedPercent}
                          label={`${title} solved progress`}
                          size="sm"
                        />
                      </>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-subtle-foreground">
                    Resync to load videos and watched progress.
                  </p>
                )}

                <div className="mt-auto flex items-center justify-between gap-2 pt-0.5">
                  <Button
                    size="sm"
                    variant={canContinue ? 'primary' : 'secondary'}
                    onClick={() => openPlaylist(playlist.id)}
                  >
                    <Play className="size-3.5" aria-hidden="true" />
                    {canContinue ? 'Continue learning' : 'Open playlist'}
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {manageCategoriesFor && (
        <Dialog
          title="Linked categories"
          description={manageCategoriesFor.title ?? 'YouTube playlist'}
          onClose={() => setManageCategoriesFor(null)}
          size="md"
          footer={
            <Button variant="secondary" onClick={() => setManageCategoriesFor(null)}>
              Close
            </Button>
          }
        >
          {(() => {
            const current =
              playlists.find((item) => item.id === manageCategoriesFor.id) ?? manageCategoriesFor
            return current.categoryIds.length === 0 ? (
              <p className="text-xs text-muted-foreground">No linked categories.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border-subtle rounded-md border border-border-subtle">
                {current.categoryIds.map((categoryId) => (
                  <li
                    key={categoryId}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs"
                  >
                    <span className="min-w-0 truncate font-medium text-foreground">
                      {categoryName(categoryId)}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setManageCategoriesFor(null)
                        setPendingRemove({
                          playlist: current,
                          categoryId,
                          categoryName: categoryName(categoryId)
                        })
                      }}
                      aria-label={`Remove playlist from ${categoryName(categoryId)}`}
                    >
                      <Unlink className="size-3.5" aria-hidden="true" />
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            )
          })()}
        </Dialog>
      )}

      {pendingRemove && (
        <ConfirmDialog
          title="Remove playlist from category"
          confirmLabel="Remove category link"
          tone="danger"
          busy={busy}
          error={actionError}
          onCancel={() => {
            if (busy) return
            setPendingRemove(null)
            setActionError(null)
          }}
          onConfirm={() => void confirmRemove()}
        >
          <p>
            Remove{' '}
            <span className="font-medium text-foreground">
              &ldquo;{pendingRemove.playlist.title ?? 'YouTube playlist'}&rdquo;
            </span>{' '}
            from <span className="font-medium text-foreground">{pendingRemove.categoryName}</span>?
          </p>
          <p>
            Only this category link is removed. The playlist, its videos, other category links,
            tutorial links, problems, and completion progress stay.
          </p>
        </ConfirmDialog>
      )}

      {pendingDelete && (
        <ConfirmDialog
          title="Delete local playlist data"
          confirmLabel="Delete local data"
          tone="danger"
          busy={busy}
          error={actionError}
          onCancel={() => {
            if (busy) return
            setPendingDelete(null)
            setActionError(null)
          }}
          onConfirm={() => void confirmDeleteLocal()}
        >
          <p>
            Delete local data for{' '}
            <span className="font-medium text-foreground">
              &ldquo;{pendingDelete.title ?? 'YouTube playlist'}&rdquo;
            </span>
            ?
          </p>
          <p>
            This removes the saved playlist record, its video list and watched state, its category
            links, and its playlist-managed tutorial links from AlgoTrack. It does not delete the
            YouTube playlist or its videos. Problems, completion progress, and manual tutorial links
            stay.
          </p>
        </ConfirmDialog>
      )}
      <ContextMenu state={contextMenu} onClose={closeContextMenu} />
    </div>
  )
}
