import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type {
  CategoryDeletePreview,
  CategoryDeleteResult,
  CategoryWithProgress
} from '@shared/types/category'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/primitives'
import { pluralize } from '@/lib/format'
import { cn } from '@/lib/utils'

type DeleteMode = 'category' | 'category-problems'

export function DeleteCategoryDialog({
  category,
  onClose,
  onDeleted
}: {
  category: CategoryWithProgress
  onClose: () => void
  onDeleted: (result: CategoryDeleteResult) => void
}): React.JSX.Element {
  const [preview, setPreview] = useState<CategoryDeletePreview | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [mode, setMode] = useState<DeleteMode>('category')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    window.api.categories
      .deletePreview(category.id)
      .then((response) => {
        if (cancelled) return
        if (response.ok) {
          setPreview(response.data)
          setLoadError(null)
        } else {
          setLoadError(response.error.message)
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load the deletion preview.')
      })
    return () => {
      cancelled = true
    }
  }, [category.id])

  const confirm = async (): Promise<void> => {
    if (!preview || busy) return
    setBusy(true)
    setError(null)
    try {
      const response = await window.api.categories.delete({
        id: category.id,
        deleteProblems: mode === 'category-problems'
      })
      if (response.ok) {
        onDeleted(response.data)
      } else {
        setError(response.error.message)
      }
    } catch {
      setError('The operation failed. The category was not deleted.')
    } finally {
      setBusy(false)
    }
  }

  const deletable = preview?.deletableProblems ?? 0
  const kept = preview ? preview.totalProblems - deletable : 0

  return (
    <Dialog
      title={`Delete ${category.name}?`}
      onClose={busy ? undefined : onClose}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void confirm()} disabled={busy || !preview}>
            {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
            Delete category
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2.5 text-xs">
        {loadError && (
          <Notice tone="error" title="Could not load deletion details">
            <p>{loadError}</p>
          </Notice>
        )}
        {!preview && !loadError && (
          <p role="status" className="flex items-center gap-1.5 text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            Checking what this category contains...
          </p>
        )}
        {preview && (
          <div role="radiogroup" aria-label="Deletion options" className="flex flex-col gap-2">
            <label
              className={cn(
                'flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 transition-colors',
                mode === 'category' ? 'border-primary bg-selected' : 'border-border-subtle bg-panel'
              )}
            >
              <input
                type="radio"
                name="category-delete-mode"
                value="category"
                checked={mode === 'category'}
                onChange={() => setMode('category')}
                className="mt-0.5 accent-[var(--palette-primary)]"
              />
              <span className="min-w-0">
                <span className="block font-medium text-foreground">Delete category only</span>
                <span className="mt-0.5 block text-muted-foreground">
                  Keep all {pluralize(preview.totalProblems, 'problem')}. Progress, tutorials, and
                  playlists stay.
                </span>
              </span>
            </label>
            <label
              className={cn(
                'flex items-start gap-2.5 rounded-md border px-3 py-2.5 transition-colors',
                deletable === 0
                  ? 'cursor-not-allowed border-border-subtle bg-panel opacity-60'
                  : mode === 'category-problems'
                    ? 'cursor-pointer border-primary bg-selected'
                    : 'cursor-pointer border-border-subtle bg-panel'
              )}
            >
              <input
                type="radio"
                name="category-delete-mode"
                value="category-problems"
                checked={mode === 'category-problems'}
                disabled={deletable === 0}
                onChange={() => setMode('category-problems')}
                className="mt-0.5 accent-[var(--palette-primary)]"
              />
              <span className="min-w-0">
                <span className="block font-medium text-foreground">
                  Delete category and its problems
                </span>
                <span className="mt-0.5 block text-muted-foreground">
                  {deletable === 0
                    ? 'No exclusive problems to delete. Problems shared with other categories or saved playlists are kept.'
                    : `Delete ${pluralize(deletable, 'exclusive problem')}. Keep ${pluralize(kept, 'problem')} used elsewhere.`}
                </span>
                {preview.protectedProblems > 0 && (
                  <span className="mt-0.5 block text-subtle-foreground">
                    {pluralize(preview.protectedProblems, 'problem')} in saved playlists are kept.
                  </span>
                )}
              </span>
            </label>
          </div>
        )}
        {preview && (
          <p className="text-[11px] text-subtle-foreground">
            This cannot be undone. To remove a shared problem everywhere, delete it from All
            Problems.
          </p>
        )}
        {error && (
          <Notice tone="error" title="Could not delete the category">
            <p>{error}</p>
          </Notice>
        )}
      </div>
    </Dialog>
  )
}
