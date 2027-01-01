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
import type { ImportPreview, ImportPreviewEntry, ImportResult } from '@shared/types/import'

type Step = 'setup' | 'loading' | 'review' | 'result'

function pickInitialCategory(
  categories: CategoryWithProgress[],
  initial: ImportDialogState
): string {
  const ids = new Set(categories.map((category) => category.id))
  const candidates: Array<string | null | undefined> = [
    initial.categoryId,
    initial.playlist?.categoryIds?.length === 1 ? initial.playlist.categoryIds[0] : null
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
  const youtubeConfigured = useAppStore((state) => state.youtubeConfigured)
  const closeImportDialog = useAppStore((state) => state.closeImportDialog)
  const refreshCategories = useAppStore((state) => state.refreshCategories)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const selectCategory = useAppStore((state) => state.selectCategory)
  const openPlaylist = useAppStore((state) => state.openPlaylist)
  const navigate = useAppStore((state) => state.navigate)
  const addToast = useAppStore((state) => state.addToast)

  const isResync = initial.mode === 'resync'
  const savedPlaylist = initial.playlist ?? null
  const destination = initial.destination ?? 'playlist'
  const importingFromSavedPlaylist = !isResync && Boolean(savedPlaylist)
  const requireCategory = Boolean(initial.requireCategory)

  const [step, setStep] = useState<Step>('setup')
  const [playlistUrl, setPlaylistUrl] = useState('')
  const [categoryId, setCategoryId] = useState(() => pickInitialCategory(categories, initial))
  const [newCategoryName, setNewCategoryName] = useState('')
  const [creatingCategory, setCreatingCategory] = useState(false)
  const [createCategoryError, setCreateCategoryError] = useState<string | null>(null)
  const [urlError, setUrlError] = useState<string | null>(null)
  const [categoryError, setCategoryError] = useState<string | null>(null)
  const [setupError, setSetupError] = useState<UiError | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [savePlaylist, setSavePlaylist] = useState(isResync || destination === 'playlist')
  const [importProblems, setImportProblems] = useState(!isResync && destination === 'problems')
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
    if (!preview || step !== 'review' || !preview.importProblems) return false
    const summary = summarizeDecisions(preview, decisions)
    return summary.selectedEntries > 0 || summary.explicitlySkippedEntries > 0
  }, [preview, decisions, step])

  if (!savedPlaylist && isResync) {
    return (
      <Dialog title="Resync playlist" onClose={closeImportDialog} size="sm">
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
    if (!isResync && !importingFromSavedPlaylist) {
      const parsed = parseYouTubePlaylistUrl(playlistUrl)
      if (!parsed) {
        setUrlError('Enter a valid public YouTube playlist URL.')
        ok = false
      } else {
        setUrlError(null)
      }
    }
    if (importProblems && requireCategory) {
      if (!categoryId || !categories.some((category) => category.id === categoryId)) {
        setCategoryError('Select a target category.')
        ok = false
      } else {
        setCategoryError(null)
      }
    } else if (categoryId && !categories.some((category) => category.id === categoryId)) {
      setCategoryId('')
    }
    if (!savePlaylist && !importProblems) {
      ok = false
    }
    return ok
  }

  const buildPrepareInput = (): {
    targetCategoryId: string
    request: () => ReturnType<typeof window.api.imports.prepare>
  } => {
    const targetCategoryId = preview?.categoryId ?? categoryId
    if (isResync) {
      return {
        targetCategoryId: '',
        request: () => window.api.imports.prepareResync({ playlistId: savedPlaylist!.id })
      }
    }
    const category = importProblems && targetCategoryId ? targetCategoryId : undefined
    if (importingFromSavedPlaylist) {
      return {
        targetCategoryId,
        request: () =>
          window.api.imports.prepare({
            playlistId: savedPlaylist!.id,
            savePlaylist,
            importProblems,
            categoryId: category
          })
      }
    }
    return {
      targetCategoryId,
      request: () =>
        window.api.imports.prepare({
          playlistUrl: playlistUrl.trim(),
          savePlaylist,
          importProblems,
          categoryId: category
        })
    }
  }

  const prepareFromSetup = async (): Promise<void> => {
    if (preparing) return
    setSetupError(null)
    if (!validateSetup()) return
    setPreparing(true)
    setStep('loading')
    try {
      const response = await buildPrepareInput().request()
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
      const response = await buildPrepareInput().request()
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
      addToast(`Category "${response.data.name}" created.`)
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
    if (!preview.canConfirm) {
      setConfirmError('The playlist was not fully retrieved. Refresh the preview first.')
      return
    }
    setConfirmError(null)
    setConfirming(true)
    try {
      const response = await window.api.imports.confirm({
        previewId: preview.previewId,
        decisions: preview.importProblems ? buildConfirmDecisions(preview, decisions) : []
      })
      if (!mountedRef.current) return
      if (response.ok) {
        setResult(response.data)
        setStep('result')
        addToast(
          isResync
            ? 'Playlist resync complete.'
            : preview.savePlaylist && !preview.importProblems
              ? 'Playlist saved.'
              : preview.importProblems && !preview.savePlaylist
                ? 'Problem import complete.'
                : 'Import complete.'
        )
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

  const goToDestination = (): void => {
    const savedId = result?.playlistId ?? null
    const targetCategoryId = result?.categoryId ?? null
    closeImportDialog()
    if (result?.savedPlaylist && savedId) openPlaylist(savedId)
    else if (targetCategoryId) selectCategory(targetCategoryId)
    else navigate('problems')
  }

  const openSavedPlaylist = (playlistId: string): void => {
    if (preview && step === 'review') {
      void window.api.imports.cancelPreview(preview.previewId).catch(() => undefined)
    }
    closeImportDialog()
    openPlaylist(playlistId)
  }

  const playlistOnlyReview = Boolean(
    preview && step === 'review' && preview.savePlaylist && !preview.importProblems
  )

  const title =
    step === 'result'
      ? isResync
        ? 'Resync complete'
        : 'Import complete'
      : step === 'review' && preview
        ? preview.importProblems
          ? 'Review import'
          : isResync
            ? 'Review resync'
            : 'Save playlist'
        : step === 'loading'
          ? 'Retrieving playlist'
          : isResync
            ? 'Resync playlist'
            : !importProblems
              ? 'Save YouTube playlist'
              : destination === 'playlist' && savePlaylist
                ? 'Import playlist and problems'
                : importingFromSavedPlaylist
                  ? 'Import problems from playlist'
                  : 'Import coding problems'

  const dialogSize =
    step === 'review' && preview?.importProblems ? 'preview' : step === 'result' ? 'lg' : 'md'

  return (
    <>
      <Dialog
        title={title}
        onClose={step === 'loading' ? undefined : handleClose}
        size={dialogSize}
        bodyClassName={
          step === 'review' && preview?.importProblems
            ? 'flex min-h-0 flex-1 flex-col overflow-hidden px-3 py-2.5'
            : undefined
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
                {isResync
                  ? 'Prepare resync'
                  : importProblems && !savePlaylist
                    ? 'Find problems'
                    : 'Retrieve playlist'}
              </Button>
            </>
          ) : step === 'result' ? (
            <>
              <Button variant="secondary" onClick={handleClose}>
                Close
              </Button>
              <Button variant="primary" onClick={goToDestination}>
                {result?.savedPlaylist
                  ? 'Open playlist'
                  : result?.categoryId
                    ? 'Go to category'
                    : 'View problems'}
              </Button>
            </>
          ) : playlistOnlyReview ? (
            <>
              <Button variant="ghost" onClick={handleClose} disabled={confirming || refreshing}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={() => void handleConfirm()}
                disabled={confirming || refreshing || expired || !preview?.canConfirm}
              >
                {confirming && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                {isResync ? 'Resync playlist' : 'Save playlist'}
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

            {isResync || importingFromSavedPlaylist ? (
              savedPlaylist && (
                <div className="rounded-md border border-border-subtle bg-input px-2.5 py-2 text-xs">
                  <p className="font-medium text-foreground">
                    {savedPlaylist.title ?? 'YouTube playlist'}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-subtle-foreground">
                    {savedPlaylist.playlistUrl}
                  </p>
                </div>
              )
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

            {!isResync && destination === 'playlist' && (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={importProblems}
                  onChange={(event) => {
                    setImportProblems(event.target.checked)
                    if (!event.target.checked) setCategoryError(null)
                  }}
                  className="size-3.5 accent-[var(--palette-primary)]"
                />
                Also import coding problems
              </label>
            )}

            {!isResync && destination === 'problems' && (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={savePlaylist}
                  onChange={(event) => setSavePlaylist(event.target.checked)}
                  className="size-3.5 accent-[var(--palette-primary)]"
                />
                Also save playlist
              </label>
            )}

            {importProblems && !isResync && (
              <>
                <Field label="Category" htmlFor="import-target-category" error={categoryError}>
                  <Select
                    id="import-target-category"
                    value={categoryId}
                    onChange={(event) => {
                      setCategoryId(event.target.value)
                      setCategoryError(null)
                    }}
                    aria-invalid={Boolean(categoryError)}
                  >
                    <option value="">
                      {requireCategory ? 'Select a category...' : 'No category'}
                    </option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name} ({category.progress.solved}/{category.progress.total})
                      </option>
                    ))}
                  </Select>
                </Field>

                <details className="rounded-md border border-border-subtle bg-panel px-2.5 py-2 text-xs">
                  <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                    New category
                  </summary>
                  <div className="mt-2 flex flex-col gap-1.5">
                    <div className="flex gap-1.5">
                      <Input
                        id="import-new-category"
                        value={newCategoryName}
                        onChange={(event) => setNewCategoryName(event.target.value)}
                        placeholder="Category name"
                        maxLength={100}
                        aria-label="New category name"
                        aria-invalid={Boolean(createCategoryError)}
                        disabled={creatingCategory}
                        className="h-7 min-w-0 flex-1 text-xs"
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
                      <p
                        role="alert"
                        className="flex items-center gap-1.5 text-[11px] text-foreground"
                      >
                        <AlertCircle className="size-3.5" aria-hidden="true" />
                        {createCategoryError}
                      </p>
                    )}
                  </div>
                </details>
              </>
            )}
          </form>
        )}

        {step === 'loading' && (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <Loader2 className="size-6 animate-spin text-foreground" aria-hidden="true" />
            <p role="status" className="text-sm font-medium text-foreground">
              Retrieving playlist from YouTube...
            </p>
          </div>
        )}

        {step === 'review' && preview && preview.importProblems && (
          <ImportReview
            preview={preview}
            decisions={decisions}
            categoryName={preview.categoryId ? categoryName : 'No category'}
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

        {playlistOnlyReview && preview && (
          <div className="flex min-h-0 flex-col gap-2.5">
            {preview.playlist.id && (
              <Notice
                tone="info"
                title="Playlist already saved"
                actions={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => preview.playlist.id && openSavedPlaylist(preview.playlist.id)}
                  >
                    Open playlist
                  </Button>
                }
              >
                <p>Saving updates the playlist and its video list.</p>
              </Notice>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {preview.playlist.title ?? preview.playlist.youtubePlaylistId} ·{' '}
                {preview.entries.length} {preview.entries.length === 1 ? 'video' : 'videos'}
              </span>
              {confirmError && <span className="text-foreground">{confirmError}</span>}
            </div>
            {!preview.isComplete && (
              <Notice tone="warning" title="The playlist was not fully retrieved">
                <p>Refresh the preview before saving.</p>
              </Notice>
            )}
            {expired && (
              <Notice
                tone="warning"
                title="This preview expired"
                actions={
                  <Button size="sm" variant="secondary" onClick={() => void prepareFreshPreview()}>
                    Refresh
                  </Button>
                }
              />
            )}
            <ul className="max-h-[52vh] divide-y divide-border-subtle overflow-y-auto rounded-md border border-border-subtle bg-panel">
              {preview.entries.map((entry: ImportPreviewEntry, index) => (
                <li key={entry.entryId} className="flex items-center gap-2.5 px-2.5 py-1.5 text-xs">
                  <span className="w-6 shrink-0 text-right text-[10px] text-subtle-foreground tabular-nums">
                    {index + 1}
                  </span>
                  <span
                    className={cnText(entry.availability === 'unavailable')}
                    title={entry.originalTitle ?? undefined}
                  >
                    {entry.originalTitle ??
                      (entry.availability === 'unavailable'
                        ? 'Unavailable video'
                        : 'Untitled video')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {step === 'result' && result && (
          <ImportResultView
            result={result}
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
          <p>Your import decisions have not been saved.</p>
        </ConfirmDialog>
      )}
    </>
  )
}

function cnText(unavailable: boolean): string {
  return unavailable
    ? 'min-w-0 flex-1 truncate text-subtle-foreground line-through'
    : 'min-w-0 flex-1 truncate text-foreground'
}

function ImportResultView({
  result,
  playlistLabel,
  categoryName
}: {
  result: ImportResult
  playlistLabel: string
  categoryName: string
}): React.JSX.Element {
  const stats: Array<{ label: string; value: number }> = []
  const showProblemStats =
    !result.savedPlaylist ||
    result.selectedEntries > 0 ||
    result.createdProblems > 0 ||
    result.reusedProblems > 0 ||
    result.newTutorialAssociations > 0 ||
    result.skippedEntries > 0
  if (result.savedPlaylist)
    stats.push({ label: 'Playlist videos', value: result.savedPlaylistEntries })
  if (showProblemStats) {
    stats.push(
      { label: 'Selected', value: result.selectedEntries },
      { label: 'Problems created', value: result.createdProblems },
      { label: 'Existing problems used', value: result.reusedProblems }
    )
    if (result.categoryId) {
      stats.push({ label: 'Category links added', value: result.newCategoryAssociations })
    }
    stats.push(
      { label: 'Tutorial links added', value: result.newTutorialAssociations },
      { label: 'Tutorial links refreshed', value: result.refreshedTutorialAssociations },
      { label: 'Skipped', value: result.skippedEntries }
    )
  }
  if (result.removedTutorialAssociations > 0) {
    stats.push({ label: 'Tutorial links removed', value: result.removedTutorialAssociations })
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-center gap-1.5 text-xs text-foreground">
        <CheckCircle2 className="size-3.5" aria-hidden="true" />
        {result.savedPlaylist ? playlistLabel || 'Playlist' : categoryName}
        {result.savedPlaylist && result.categoryId ? ` · ${categoryName}` : ''}
      </p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-md border border-border-subtle bg-panel px-2.5 py-2"
          >
            <dt className="text-[11px] text-muted-foreground">{stat.label}</dt>
            <dd className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
