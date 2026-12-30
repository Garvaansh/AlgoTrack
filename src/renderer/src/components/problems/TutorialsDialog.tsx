import { useEffect, useState } from 'react'
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  ListVideo,
  Lock,
  Pencil,
  Plus,
  Trash2
} from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/primitives'
import type { TutorialSource } from '@shared/types/problem'
import { isHttpUrl } from '@shared/url'

export function TutorialsDialog(): React.JSX.Element | null {
  const problem = useAppStore((state) => state.tutorialsDialogProblem)
  const close = useAppStore((state) => state.closeTutorialsDialog)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const addToast = useAppStore((state) => state.addToast)

  const [sources, setSources] = useState<TutorialSource[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [newUrl, setNewUrl] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editUrl, setEditUrl] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pendingRemoveId, setPendingRemoveId] = useState<string | null>(null)

  const problemId = problem?.id ?? null

  useEffect(() => {
    if (!problemId) return
    let cancelled = false
    window.api.problemSources
      .list(problemId)
      .then((response) => {
        if (cancelled) return
        if (response.ok) {
          setSources(response.data)
          setLoadError(null)
        } else {
          setLoadError(response.error.message)
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load tutorial sources.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [problemId, reloadTick])

  const reloadSources = (): void => setReloadTick((tick) => tick + 1)

  if (!problem) return null

  const openExternal = async (url: string): Promise<void> => {
    try {
      const response = await window.api.openExternalUrl(url)
      if (!response.ok) addToast(response.error.message, 'error')
    } catch {
      addToast('Could not open the link.', 'error')
    }
  }

  const addSource = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (adding) return
    setAddError(null)
    const trimmed = newUrl.trim()
    if (!trimmed) {
      setAddError('Enter a tutorial URL.')
      return
    }
    if (!isHttpUrl(trimmed)) {
      setAddError('Enter a valid http or https tutorial URL.')
      return
    }
    setAdding(true)
    try {
      const response = await window.api.problemSources.create({
        problemId: problem.id,
        videoUrl: trimmed
      })
      if (response.ok) {
        setNewUrl('')
        addToast('Tutorial link added.')
        reloadSources()
        await refreshCore()
      } else {
        setAddError(response.error.message)
      }
    } catch {
      setAddError('Could not add the tutorial link.')
    } finally {
      setAdding(false)
    }
  }

  const startEdit = (source: TutorialSource): void => {
    setActionError(null)
    setPendingRemoveId(null)
    setEditingId(source.id)
    setEditUrl(source.videoUrl ?? '')
  }

  const saveEdit = async (source: TutorialSource): Promise<void> => {
    if (busyId) return
    setActionError(null)
    const trimmed = editUrl.trim()
    if (!trimmed) {
      setActionError('Enter a tutorial URL.')
      return
    }
    if (!isHttpUrl(trimmed)) {
      setActionError('Enter a valid http or https tutorial URL.')
      return
    }
    setBusyId(source.id)
    try {
      const response = await window.api.problemSources.update({ id: source.id, videoUrl: trimmed })
      if (response.ok) {
        setEditingId(null)
        addToast('Tutorial link updated.')
        reloadSources()
        await refreshCore()
      } else {
        setActionError(response.error.message)
      }
    } catch {
      setActionError('Could not update the tutorial link.')
    } finally {
      setBusyId(null)
    }
  }

  const removeSource = async (source: TutorialSource): Promise<void> => {
    if (busyId) return
    setActionError(null)
    setBusyId(source.id)
    try {
      const response = await window.api.problemSources.delete(source.id)
      if (response.ok) {
        setPendingRemoveId(null)
        addToast('Tutorial link removed.')
        reloadSources()
        await refreshCore()
      } else {
        setActionError(response.error.message)
      }
    } catch {
      setActionError('Could not remove the tutorial link.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Dialog
      title={`Tutorial sources — ${problem.title}`}
      description="Manual links can be edited or removed. Playlist-managed links are read-only and change only through playlist resync."
      onClose={close}
      size="lg"
      footer={
        <Button variant="secondary" onClick={close}>
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <form onSubmit={(event) => void addSource(event)} className="flex flex-col gap-1.5">
          <label htmlFor="new-tutorial-url" className="text-xs font-medium text-muted-foreground">
            Add a manual tutorial link
          </label>
          <div className="flex gap-2">
            <Input
              id="new-tutorial-url"
              value={newUrl}
              onChange={(event) => setNewUrl(event.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="min-w-0 flex-1 font-mono text-xs"
              aria-invalid={Boolean(addError)}
              disabled={adding}
            />
            <Button type="submit" variant="primary" disabled={adding}>
              {adding ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="size-3.5" aria-hidden="true" />
              )}
              Add link
            </Button>
          </div>
          {addError && (
            <p role="alert" className="flex items-center gap-1.5 text-xs text-foreground">
              <AlertCircle className="size-3.5" aria-hidden="true" />
              {addError}
            </p>
          )}
        </form>

        {actionError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-destructive bg-destructive/15 px-2.5 py-2 text-xs"
          >
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        )}

        <div className="border-t border-border-subtle pt-2">
          {loading ? (
            <p role="status" className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              Loading tutorial sources...
            </p>
          ) : loadError ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-md border border-destructive px-2.5 py-2 text-xs"
            >
              <span>{loadError}</span>
              <Button size="sm" variant="secondary" onClick={reloadSources}>
                Retry
              </Button>
            </div>
          ) : sources.length === 0 ? (
            <p className="py-3 text-xs text-muted-foreground">
              No tutorial links yet. Add a manual link above, or import a YouTube playlist.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {sources.map((source) => {
                const manual = source.playlistId === null
                const isEditing = editingId === source.id
                const isBusy = busyId === source.id
                return (
                  <li
                    key={source.id}
                    className="flex flex-col gap-2 rounded-md border border-border-subtle bg-input px-2.5 py-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          {manual ? (
                            <Badge tone="default">Manual link</Badge>
                          ) : (
                            <Badge tone="accent">
                              <Lock className="size-3" aria-hidden="true" />
                              Playlist-managed
                            </Badge>
                          )}
                          {source.position !== null && !manual && (
                            <span className="text-[11px] text-muted-foreground">
                              Playlist position {source.position + 1}
                            </span>
                          )}
                        </div>
                        {isEditing ? (
                          <div className="flex flex-wrap gap-1.5">
                            <Input
                              value={editUrl}
                              onChange={(event) => setEditUrl(event.target.value)}
                              aria-label="Tutorial URL"
                              className="min-w-[220px] flex-1 font-mono text-xs"
                              disabled={isBusy}
                            />
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => void saveEdit(source)}
                              disabled={isBusy}
                            >
                              {isBusy && (
                                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                              )}
                              Save
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setEditingId(null)}
                              disabled={isBusy}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <p className="break-all font-mono text-[11px] text-foreground">
                            {source.videoUrl ?? 'No URL stored'}
                          </p>
                        )}
                        {!manual && (
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            Managed by playlist import. Use playlist resync to change it.
                          </p>
                        )}
                      </div>
                      {!isEditing && (
                        <div className="flex shrink-0 items-center gap-1">
                          {source.videoUrl && (
                            <Button
                              size="iconSm"
                              variant="ghost"
                              aria-label="Open tutorial link"
                              title="Open tutorial link"
                              onClick={() => void openExternal(source.videoUrl as string)}
                            >
                              {manual ? (
                                <ExternalLink className="size-3.5" aria-hidden="true" />
                              ) : (
                                <ListVideo className="size-3.5" aria-hidden="true" />
                              )}
                            </Button>
                          )}
                          {manual && (
                            <>
                              <Button
                                size="iconSm"
                                variant="ghost"
                                aria-label="Edit tutorial link"
                                title="Edit tutorial link"
                                onClick={() => startEdit(source)}
                                disabled={isBusy}
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                              </Button>
                              <Button
                                size="iconSm"
                                variant="ghost"
                                aria-label="Remove tutorial link"
                                title="Remove tutorial link"
                                onClick={() => {
                                  setActionError(null)
                                  setPendingRemoveId(source.id)
                                }}
                                disabled={isBusy}
                              >
                                <Trash2 className="size-3.5" aria-hidden="true" />
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                    {pendingRemoveId === source.id && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-2 py-1.5 text-xs">
                        <span>Remove this manual tutorial link?</span>
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setPendingRemoveId(null)}
                            disabled={isBusy}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => void removeSource(source)}
                            disabled={isBusy}
                          >
                            {isBusy && (
                              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                            )}
                            Remove
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </Dialog>
  )
}
