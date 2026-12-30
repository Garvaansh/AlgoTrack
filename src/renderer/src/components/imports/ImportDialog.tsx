import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, FolderPlus, Loader2, RotateCw, Settings } from 'lucide-react'
import { useAppStore, type ImportDialogState } from '@/store/app'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/input'
import { Notice } from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ImportReview } from './ImportReview'
import {
  applyNewDrafts,
  applyReadyEntries,
  applyReliableMatches,
  buildConfirmDecisions,
  remapDecisions,
  skipAllAvailable,
  skipUndecided,
  skipUnresolved,
  summarizeDecisions,
  type DecisionsMap,
  type EntryDecisionState
} from '@/lib/import-review'
import { toUiError, unexpectedError, type UiError } from '@/lib/errors'
import { parseYouTubePlaylistUrl } from '@shared/youtube'
import type { CategoryWithProgress } from '@shared/types/category'
import type { ImportPreview, ImportResult } from '@shared/types/import'

type Step = 'setup' | 'loading' | 'review' | 'result'

function pickInitialCategory(
  categories: CategoryWithProgress[],
  selectedCategoryId: string | null,
  initial: ImportDialogState
): string {
  const ids = new Set(categories.map((category) => category.id))
  const playlistCategories = initial.playlist?.categoryIds ?? []
  const candidates: Array<string | null | undefined> = [
    initial.categoryId,
    playlistCategories.length === 1 ? playlistCategories[0] : null,
    initial.mode === 'resync' &&
    selectedCategoryId &&
    playlistCategories.includes(selectedCategoryId)
      ? selectedCategoryId
      : null,
    initial.mode === 'import' ? selectedCategoryId : null,
    playlistCategories[0]
  ]
  for (const candidate of candidates) {
    if (candidate && ids.has(candidate)) return candidate
  }
  return ''
}

export function ImportDialog({
  initial
}: {
  initial: ImportDialogState
}): React.JSX.Element | null {
  const categories = useAppStore((state) => state.categories)
  const selectedCategoryId = useAppStore((state) => state.selectedCategoryId)
  const youtubeConfigured = useAppStore((state) => state.youtubeConfigured)
  const closeImportDialog = useAppStore((state) => state.closeImportDialog)
  const refreshCategories = useAppStore((state) => state.refreshCategories)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const selectCategory = useAppStore((state) => state.selectCategory)
  const navigate = useAppStore((state) => state.navigate)
  const addToast = useAppStore((state) => state.addToast)

  const isResync = initial.mode === 'resync'
  const savedPlaylist = initial.playlist ?? null

  const [step, setStep] = useState<Step>('setup')
  const [playlistUrl, setPlaylistUrl] = useState('')
  const [categoryId, setCategoryId] = useState(() =>
    pickInitialCategory(categories, selectedCategoryId, initial)
  )
  const [newCategoryName, setNewCategoryName] = useState('')
  const [creatingCategory, setCreatingCategory] = useState(false)
  const [createCategoryError, setCreateCategoryError] = useState<string | null>(null)
  const [urlError, setUrlError] = useState<string | null>(null)
  const [categoryError, setCategoryError] = useState<string | null>(null)
  const [setupError, setSetupError] = useState<UiError | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [decisions, setDecisions] = useState<DecisionsMap>({})
  const [confirming, setConfirming] = useState(false)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [previewExpired, setPreviewExpired] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [refreshing, setRefreshing] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [discardOpen, setDiscardOpen] = useState(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (step !== 'review' || !preview) return
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000)
    return () => window.clearInterval(timer)
  }, [step, preview])

  const categoryName = useMemo(() => {
    const id = preview?.categoryId ?? result?.categoryId ?? categoryId
    return categories.find((category) => category.id === id)?.name ?? 'Selected category'
  }, [categories, preview, result, categoryId])

  const expired = preview ? previewExpired || nowMs >= new Date(preview.expiresAt).getTime() : false

  const hasReviewDecisions = useMemo(() => {
    if (!preview || step !== 'review') return false
    const summary = summarizeDecisions(preview, decisions)
    return summary.selectedEntries > 0 || summary.explicitlySkippedEntries > 0
  }, [preview, decisions, step])

  if (!savedPlaylist && isResync) {
    return (
      <Dialog title="Resynchronize playlist" onClose={closeImportDialog} size="sm">
        <Notice tone="error" title="Playlist data is missing">
          <p>Close this dialog and start the resync again from the Playlists page.</p>
        </Notice>
      </Dialog>
    )
  }

  const discardAndClose = (): void => {
    if (preview && step === 'review') {
      void window.api.imports.cancelPreview(preview.previewId).catch(() => undefined)
    }
    setDiscardOpen(false)
    closeImportDialog()
  }

  const handleClose = (): void => {
    if (preparing || confirming || refreshing) return
    if (hasReviewDecisions) {
      setDiscardOpen(true)
      return
    }
    if (preview && step === 'review') {
      void window.api.imports.cancelPreview(preview.previewId).catch(() => undefined)
    }
    closeImportDialog()
  }

  const validateSetup = (): boolean => {
    let ok = true
    if (!isResync) {
      const parsed = parseYouTubePlaylistUrl(playlistUrl)
      if (!parsed) {
        setUrlError('Enter a valid public YouTube playlist URL.')
        ok = false
      } else {
        setUrlError(null)
      }
    }
    if (!categoryId || !categories.some((category) => category.id === categoryId)) {
      setCategoryError('Select a target category.')
      ok = false
    } else {
      setCategoryError(null)
    }
    return ok
  }

  const prepareFromSetup = async (): Promise<void> => {
    if (preparing) return
    setSetupError(null)
    if (!validateSetup()) return
    setPreparing(true)
    setStep('loading')
    try {
      const response = isResync
        ? await window.api.imports.prepareResync({
            playlistId: savedPlaylist!.id,
            categoryId
          })
        : await window.api.imports.prepare({
            categoryId,
            playlistUrl: playlistUrl.trim()
          })
      if (!mountedRef.current) {
        if (response.ok)
          void window.api.imports.cancelPreview(response.data.previewId).catch(() => undefined)
        return
      }
      if (response.ok) {
        const freshPreview = response.data
        setPreview(freshPreview)
        setDecisions((previous) => remapDecisions(previous, freshPreview))
        setPreviewExpired(false)
        setConfirmError(null)
        setNowMs(Date.now())
        setStep('review')
      } else {
        setSetupError(toUiError(response))
        setStep('setup')
      }
    } catch (error) {
      if (!mountedRef.current) return
      setSetupError(unexpectedError(error, 'Could not retrieve the playlist.'))
      setStep('setup')
    } finally {
      if (mountedRef.current) setPreparing(false)
    }
  }

  const prepareFreshPreview = async (): Promise<void> => {
    if (refreshing || confirming) return
    setRefreshing(true)
    setConfirmError(null)
    try {
      const targetCategoryId = preview?.categoryId ?? categoryId
      const response = isResync
        ? await window.api.imports.prepareResync({
            playlistId: savedPlaylist!.id,
            categoryId: targetCategoryId
          })
        : await window.api.imports.prepare({
            categoryId: targetCategoryId,
            playlistUrl: playlistUrl.trim()
          })
      if (!mountedRef.current) {
        if (response.ok)
          void window.api.imports.cancelPreview(response.data.previewId).catch(() => undefined)
        return
      }
      if (response.ok) {
        const freshPreview = response.data
        setPreview(freshPreview)
        setDecisions((previous) => remapDecisions(previous, freshPreview))
        setPreviewExpired(false)
        setConfirmError(null)
        setNowMs(Date.now())
      } else {
        setConfirmError(response.error.message)
      }
    } catch (error) {
      if (!mountedRef.current) return
      setConfirmError(unexpectedError(error, 'Could not prepare a fresh preview.').message)
    } finally {
      if (mountedRef.current) setRefreshing(false)
    }
  }

  const createCategoryInline = async (): Promise<void> => {
    if (creatingCategory) return
    setCreateCategoryError(null)
    const name = newCategoryName.trim()
    if (!name) {
      setCreateCategoryError('Enter a category name.')
      return
    }
    if (name.length > 100) {
      setCreateCategoryError('Category name must be 100 characters or fewer.')
      return
    }
    setCreatingCategory(true)
    try {
      const response = await window.api.categories.create({ name })
      if (!mountedRef.current) return
      if (!response.ok) {
        setCreateCategoryError(response.error.message)
        return
      }
      await refreshCategories()
      if (!mountedRef.current) return
      setCategoryId(response.data.id)
      setCategoryError(null)
      setNewCategoryName('')
      addToast(`Category "${response.data.name}" created and selected.`)
    } catch {
      if (mountedRef.current) setCreateCategoryError('Could not create the category.')
    } finally {
      if (mountedRef.current) setCreatingCategory(false)
    }
  }

  const handleDecision = (key: string, state: EntryDecisionState): void => {
    setDecisions((previous) => ({ ...previous, [key]: state }))
  }

  const handleConfirm = async (): Promise<void> => {
    if (!preview || confirming || refreshing) return
    if (expired) {
      setConfirmError('This preview expired. Refresh the preview first.')
      return
    }
    setConfirmError(null)
    setConfirming(true)
    try {
      const response = await window.api.imports.confirm({
        previewId: preview.previewId,
        decisions: buildConfirmDecisions(preview, decisions)
      })
      if (!mountedRef.current) return
      if (response.ok) {
        setResult(response.data)
        setStep('result')
        addToast(isResync ? 'Playlist resync complete.' : 'Playlist import complete.')
        await refreshCore()
      } else if (
        response.error.code === 'IMPORT_PREVIEW_EXPIRED' ||
        response.error.code === 'IMPORT_PREVIEW_COMPLETED'
      ) {
        setPreviewExpired(true)
        setConfirmError(response.error.message)
      } else {
        setConfirmError(response.error.message)
      }
    } catch (error) {
      if (!mountedRef.current) return
      setConfirmError(unexpectedError(error, 'The import failed.').message)
    } finally {
      if (mountedRef.current) setConfirming(false)
    }
  }

  const goToCategory = (): void => {
    const id = result?.categoryId ?? preview?.categoryId ?? categoryId
    closeImportDialog()
    if (id) selectCategory(id)
    else navigate('problems')
  }

  const title =
    step === 'result'
      ? isResync
        ? 'Resync complete'
        : 'Import complete'
      : step === 'review' && preview
        ? `Review ${isResync ? 'resync' : 'import'} — ${preview.playlist.title ?? preview.playlist.youtubePlaylistId}`
        : step === 'loading'
          ? isResync
            ? 'Preparing resync'
            : 'Preparing import'
          : isResync
            ? 'Resynchronize YouTube playlist'
            : 'Import YouTube playlist'

  const description =
    step === 'result'
      ? `Target category: ${categoryName}`
      : step === 'review'
        ? `Target category: ${categoryName}`
        : step === 'loading'
          ? 'Retrieving playlist details and problem links from YouTube.'
          : isResync
            ? 'Refresh a saved playlist for one category. Nothing is saved until you confirm.'
            : 'Retrieve a YouTube playlist and review entries. Nothing is saved until you confirm.'

  const dialogSize = step === 'review' ? 'preview' : step === 'result' ? 'lg' : 'md'

  return (
    <>
      <Dialog
        title={title}
        description={description}
        onClose={step === 'loading' ? undefined : handleClose}
        size={dialogSize}
        bodyClassName={
          step === 'review' ? 'flex min-h-0 flex-1 flex-col overflow-hidden px-3 py-2.5' : undefined
        }
        footer={
          step === 'setup' ? (
            <>
              <Button variant="ghost" onClick={handleClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                type="submit"
                form="import-setup-form"
                disabled={preparing || youtubeConfigured === false}
              >
                <RotateCw className="size-3.5" aria-hidden="true" />
                {isResync ? 'Prepare resync' : 'Retrieve playlist'}
              </Button>
            </>
          ) : step === 'result' ? (
            <>
              <Button variant="secondary" onClick={handleClose}>
                Close
              </Button>
              <Button variant="primary" onClick={goToCategory}>
                Go to category
              </Button>
            </>
          ) : undefined
        }
      >
        {step === 'setup' && (
          <form
            id="import-setup-form"
            onSubmit={(event) => {
              event.preventDefault()
              void prepareFromSetup()
            }}
            className="flex flex-col gap-3"
            noValidate
          >
            {youtubeConfigured === false && (
              <Notice
                tone="warning"
                title="YouTube API is not configured"
                actions={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      closeImportDialog()
                      navigate('settings')
                    }}
                  >
                    <Settings className="size-3.5" aria-hidden="true" />
                    Settings
                  </Button>
                }
              >
                <p>Add YOUTUBE_API_KEY to .env and restart AlgoTrack.</p>
              </Notice>
            )}

            {setupError && (
              <Notice tone="error" title="Could not retrieve the playlist">
                <p>{setupError.message}</p>
                {setupError.code === 'YOUTUBE_NOT_CONFIGURED' && (
                  <p className="mt-1">Set YOUTUBE_API_KEY in .env and restart AlgoTrack.</p>
                )}
              </Notice>
            )}

            {isResync && savedPlaylist ? (
              <div className="rounded-md border border-border-subtle bg-input px-2.5 py-2 text-xs">
                <p className="font-medium text-foreground">
                  {savedPlaylist.title ?? 'YouTube title unavailable'}
                </p>
                <p className="mt-0.5 truncate font-mono text-[10px] text-subtle-foreground">
                  {savedPlaylist.playlistUrl}
                </p>
              </div>
            ) : (
              <Field label="YouTube playlist URL" htmlFor="import-playlist-url" error={urlError}>
                <Input
                  id="import-playlist-url"
                  value={playlistUrl}
                  onChange={(event) => setPlaylistUrl(event.target.value)}
                  placeholder="https://www.youtube.com/playlist?list=..."
                  aria-invalid={Boolean(urlError)}
                  className="font-mono text-xs"
                  autoFocus
                />
              </Field>
            )}

            <Field label="Target category" htmlFor="import-target-category" error={categoryError}>
              <Select
                id="import-target-category"
                value={categoryId}
                onChange={(event) => {
                  setCategoryId(event.target.value)
                  setCategoryError(null)
                }}
                aria-invalid={Boolean(categoryError)}
              >
                <option value="">Select a category...</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name} ({category.progress.solved}/{category.progress.total})
                  </option>
                ))}
              </Select>
            </Field>

            <div className="flex flex-col gap-1.5 rounded-md border border-border-subtle bg-panel p-2">
              <label
                htmlFor="import-new-category"
                className="text-[11px] font-medium text-muted-foreground"
              >
                New category
              </label>
              <div className="flex gap-1.5">
                <Input
                  id="import-new-category"
                  value={newCategoryName}
                  onChange={(event) => setNewCategoryName(event.target.value)}
                  placeholder="Category name"
                  maxLength={100}
                  aria-invalid={Boolean(createCategoryError)}
                  disabled={creatingCategory}
                  className="h-7 min-w-0 flex-1 text-xs"
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void createCategoryInline()
                    }
                  }}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void createCategoryInline()}
                  disabled={creatingCategory}
                >
                  {creatingCategory ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <FolderPlus className="size-3.5" aria-hidden="true" />
                  )}
                  Create
                </Button>
              </div>
              {createCategoryError && (
                <p role="alert" className="flex items-center gap-1.5 text-[11px] text-foreground">
                  <AlertCircle className="size-3.5" aria-hidden="true" />
                  {createCategoryError}
                </p>
              )}
            </div>

            <p className="text-[11px] text-subtle-foreground">
              Uses the YouTube Data API. Preview data stays in memory for 15 minutes.
            </p>
          </form>
        )}

        {step === 'loading' && (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <Loader2 className="size-6 animate-spin text-foreground" aria-hidden="true" />
            <p role="status" className="text-sm font-medium text-foreground">
              {isResync
                ? 'Retrieving playlist for resync...'
                : 'Retrieving playlist from YouTube...'}
            </p>
            <p className="max-w-md text-xs text-muted-foreground">
              Large playlists can take a moment.
            </p>
          </div>
        )}

        {step === 'review' && preview && (
          <ImportReview
            preview={preview}
            decisions={decisions}
            categoryName={categoryName}
            expired={expired}
            refreshing={refreshing}
            confirming={confirming}
            confirmError={confirmError}
            onDecision={handleDecision}
            onBulkReady={() => setDecisions((previous) => applyReadyEntries(preview, previous))}
            onBulkReliable={() =>
              setDecisions((previous) => applyReliableMatches(preview, previous))
            }
            onBulkNewDrafts={() => setDecisions((previous) => applyNewDrafts(preview, previous))}
            onBulkSkipUndecided={() => setDecisions((previous) => skipUndecided(preview, previous))}
            onBulkSkipUnresolved={() =>
              setDecisions((previous) => skipUnresolved(preview, previous))
            }
            onBulkDeselectAll={() =>
              setDecisions((previous) => skipAllAvailable(preview, previous))
            }
            onRefreshPreview={() => void prepareFreshPreview()}
            onConfirm={() => void handleConfirm()}
          />
        )}

        {step === 'result' && result && (
          <ImportResultView
            result={result}
            isResync={isResync}
            playlistLabel={preview?.playlist.title ?? preview?.playlist.youtubePlaylistId ?? ''}
            categoryName={categoryName}
          />
        )}
      </Dialog>

      {discardOpen && (
        <ConfirmDialog
          title="Discard import review?"
          confirmLabel="Discard review"
          tone="danger"
          onCancel={() => setDiscardOpen(false)}
          onConfirm={discardAndClose}
        >
          <p>
            Your import decisions have not been saved. Nothing has been written to the database.
          </p>
        </ConfirmDialog>
      )}
    </>
  )
}

function ImportResultView({
  result,
  isResync,
  playlistLabel,
  categoryName
}: {
  result: ImportResult
  isResync: boolean
  playlistLabel: string
  categoryName: string
}): React.JSX.Element {
  const stats: Array<{ label: string; value: number }> = [
    { label: 'Selected', value: result.selectedEntries },
    { label: 'Problems created', value: result.createdProblems },
    { label: 'Existing problems used', value: result.reusedProblems },
    { label: 'Category links added', value: result.newCategoryAssociations },
    { label: 'Tutorial links added', value: result.newTutorialAssociations },
    { label: 'Tutorial links refreshed', value: result.refreshedTutorialAssociations },
    { label: 'Tutorial links removed', value: result.removedTutorialAssociations },
    { label: 'Skipped', value: result.skippedEntries }
  ]

  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-center gap-1.5 text-xs text-foreground">
        <CheckCircle2 className="size-3.5" aria-hidden="true" />
        Saved to {categoryName}
        {playlistLabel ? ` · ${playlistLabel}` : ''}
      </p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-md border border-border-subtle bg-panel px-2.5 py-2"
          >
            <dt className="text-[11px] text-muted-foreground">{stat.label}</dt>
            <dd className="mt-0.5 font-mono text-base font-semibold text-foreground tabular-nums">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
      {isResync && result.removedTutorialAssociations > 0 && (
        <p className="text-[11px] text-muted-foreground">
          Removed links belonged only to the playlist. Problems and progress stay.
        </p>
      )}
    </div>
  )
}
