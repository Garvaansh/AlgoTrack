import { useEffect, useState } from 'react'
import {
  ExternalLink,
  ListVideo,
  RefreshCw,
  Trash2,
  Unlink
} from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States'
import { formatDateTime, formatTime, pluralize } from '@/lib/format'
import type { PlaylistSummary } from '@shared/types/playlist'

type PendingRemove = { playlist: PlaylistSummary; categoryId: string; categoryName: string } | null

export function Playlists(): React.JSX.Element {
  const playlists = useAppStore((state) => state.playlists)
  const playlistsLoading = useAppStore((state) => state.playlistsLoading)
  const playlistsError = useAppStore((state) => state.playlistsError)
  const categories = useAppStore((state) => state.categories)
  const selectedCategoryId = useAppStore((state) => state.selectedCategoryId)
  const dataVersion = useAppStore((state) => state.dataVersion)
  const refreshPlaylists = useAppStore((state) => state.refreshPlaylists)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const openImportDialog = useAppStore((state) => state.openImportDialog)
  const addToast = useAppStore((state) => state.addToast)

  const [pendingRemove, setPendingRemove] = useState<PendingRemove>(null)
  const [pendingDelete, setPendingDelete] = useState<PlaylistSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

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
        addToast(
          `Deleted local YouTube data for this playlist (${pluralize(
            response.data.removedTutorialAssociations,
            'playlist tutorial link'
          )} removed). Problems and progress stay.`
        )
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
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-base font-semibold">Playlists</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Saved YouTube playlists, their category links, and explicit resynchronization.
          </p>
        </div>
        <Button
          variant="primary"
          onClick={() => openImportDialog({ mode: 'import', categoryId: selectedCategoryId })}
        >
          <ListVideo className="size-3.5" aria-hidden="true" />
          Import playlist
        </Button>
      </header>

      <p className="text-[11px] text-subtle-foreground">
        AlgoTrack does not sync automatically in the background. Resync runs only when you start it.
        Removing a playlist or its local data never deletes anything on YouTube.
      </p>

      {playlistsError && <ErrorState message={playlistsError} onRetry={() => void refreshPlaylists()} />}

      {playlistsLoading && playlists.length === 0 && !playlistsError ? (
        <LoadingState label="Loading playlists..." />
      ) : playlists.length === 0 && !playlistsError ? (
        <EmptyState
          icon={<ListVideo className="size-5" aria-hidden="true" />}
          title="No saved playlists"
          description="Import a public YouTube playlist into a category. You review every entry before anything is saved."
          action={
            <Button
              variant="primary"
              onClick={() => openImportDialog({ mode: 'import', categoryId: selectedCategoryId })}
            >
              <ListVideo className="size-3.5" aria-hidden="true" />
              Import playlist
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2.5">
          {playlists.map((playlist) => {
            const titleMissing = !playlist.title
            const metadataExpired = !playlist.metadataExpiresAt
            return (
              <li
                key={playlist.id}
                className="flex flex-col gap-2 rounded-md border border-border-subtle bg-card p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                      <span className="min-w-0 break-words">
                        {playlist.title ?? 'YouTube title unavailable'}
                      </span>
                      {titleMissing && <Badge tone="muted">Title not retained</Badge>}
                    </h2>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      YouTube playlist ID:{' '}
                      <span className="font-mono text-[10px] text-foreground">
                        {playlist.youtubePlaylistId}
                      </span>
                    </p>
                    <p
                      className="mt-0.5 break-all font-mono text-[10px] text-subtle-foreground"
                      title={playlist.playlistUrl}
                    >
                      {playlist.playlistUrl}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Last synced: {playlist.lastSyncedAt ? formatDateTime(playlist.lastSyncedAt) : 'Never'}
                      {' · '}
                      {metadataExpired
                        ? 'No retained YouTube metadata'
                        : `YouTube metadata expires ${formatDateTime(playlist.metadataExpiresAt)} (${formatTime(playlist.metadataExpiresAt)})`}
                    </p>
                    {titleMissing && (
                      <p className="mt-0.5 text-[11px] text-subtle-foreground">
                        The YouTube title is missing or expired. A resync refreshes it after you
                        confirm. AlgoTrack never shows expired YouTube metadata.
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openImportDialog({ mode: 'resync', playlist })}
                    >
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                      Resync
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void openExternal(playlist.playlistUrl)}
                    >
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                      Open on YouTube
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setActionError(null)
                        setPendingDelete(playlist)
                      }}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Delete local data
                    </Button>
                  </div>
                </div>

                <div className="rounded-md border border-border-subtle bg-background/30 px-2.5 py-2">
                  <p className="text-[11px] font-medium text-muted-foreground">Linked categories</p>
                  {playlist.categoryIds.length === 0 ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      This playlist is not linked to a category. Use Resync to import it into a
                      category.
                    </p>
                  ) : (
                    <ul className="mt-1 flex flex-col divide-y divide-border-subtle">
                      {playlist.categoryIds.map((categoryId) => (
                        <li
                          key={categoryId}
                          className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs"
                        >
                          <span className="min-w-0 truncate font-medium text-foreground">
                            {categoryName(categoryId)}
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setPendingRemove({
                                playlist,
                                categoryId,
                                categoryName: categoryName(categoryId)
                              })
                            }
                            aria-label={`Remove playlist from ${categoryName(categoryId)}`}
                          >
                            <Unlink className="size-3.5" aria-hidden="true" />
                            Remove from category
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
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
              &ldquo;{pendingRemove.playlist.title ?? pendingRemove.playlist.youtubePlaylistId}&rdquo;
            </span>{' '}
            from{' '}
            <span className="font-medium text-foreground">{pendingRemove.categoryName}</span>?
          </p>
          <p>
            Only this category link is removed. The playlist record, other category links, tutorial
            links, problems, and completion progress stay.
          </p>
        </ConfirmDialog>
      )}

      {pendingDelete && (
        <ConfirmDialog
          title="Delete local YouTube data"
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
              &ldquo;{pendingDelete.title ?? pendingDelete.youtubePlaylistId}&rdquo;
            </span>
            ?
          </p>
          <p>
            This removes the saved playlist record, its category links, and its playlist-managed
            tutorial links from AlgoTrack. It does not delete the YouTube playlist or its videos.
            Canonical problems, completion progress, and manual tutorial links stay.
          </p>
        </ConfirmDialog>
      )}
    </div>
  )
}
