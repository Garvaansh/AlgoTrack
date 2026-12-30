import { useState } from 'react'
import { FolderPlus, Layers, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'
import { Badge, ProgressBar } from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States'
import type { CategoryWithProgress } from '@shared/types/category'

export function Categories(): React.JSX.Element {
  const categories = useAppStore((state) => state.categories)
  const categoriesLoading = useAppStore((state) => state.categoriesLoading)
  const categoriesError = useAppStore((state) => state.categoriesError)
  const selectedCategoryId = useAppStore((state) => state.selectedCategoryId)
  const refreshCategories = useAppStore((state) => state.refreshCategories)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const selectCategory = useAppStore((state) => state.selectCategory)
  const openCategoryDialog = useAppStore((state) => state.openCategoryDialog)
  const addToast = useAppStore((state) => state.addToast)

  const [pendingDelete, setPendingDelete] = useState<CategoryWithProgress | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const deleteCategory = async (): Promise<void> => {
    if (!pendingDelete || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const response = await window.api.categories.delete(pendingDelete.id)
      if (response.ok) {
        addToast(`Category "${pendingDelete.name}" deleted. Canonical problems were kept.`)
        if (selectedCategoryId === pendingDelete.id) selectCategory(null)
        setPendingDelete(null)
        await refreshCore()
      } else {
        setDeleteError(response.error.message)
      }
    } catch {
      setDeleteError('The operation failed. The category was not deleted.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-base font-semibold">Categories</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Create categories, track topic progress, and keep problems organized.
          </p>
        </div>
        <Button variant="primary" onClick={() => openCategoryDialog({ mode: 'create' })}>
          <Plus className="size-3.5" aria-hidden="true" />
          New category
        </Button>
      </header>

      {categoriesError && (
        <ErrorState message={categoriesError} onRetry={() => void refreshCategories()} />
      )}

      {categoriesLoading && categories.length === 0 && !categoriesError ? (
        <LoadingState label="Loading categories..." />
      ) : categories.length === 0 && !categoriesError ? (
        <EmptyState
          icon={<Layers className="size-5" aria-hidden="true" />}
          title="No categories yet"
          description="Create categories such as arrays, trees, or dynamic programming. You can add or move problems at any time."
          action={
            <Button variant="primary" onClick={() => openCategoryDialog({ mode: 'create' })}>
              <FolderPlus className="size-3.5" aria-hidden="true" />
              New category
            </Button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-md border border-border-subtle bg-card">
          <ul className="divide-y divide-border-subtle">
            {categories.map((category) => (
              <li
                key={category.id}
                className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => selectCategory(category.id)}
                      className="min-w-0 cursor-pointer truncate text-left text-[13px] font-medium text-foreground hover:underline"
                      title={`Open ${category.name}`}
                    >
                      {category.name}
                    </button>
                    {selectedCategoryId === category.id && <Badge tone="primary">Current</Badge>}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <ProgressBar
                      value={category.progress.completionPercentage}
                      label={`${category.name} completion`}
                      size="sm"
                      className="max-w-xs"
                    />
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                      {category.progress.solved}/{category.progress.total} solved ·{' '}
                      {category.progress.completionPercentage}%
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => selectCategory(category.id)}
                    aria-label={`Open problems in ${category.name}`}
                  >
                    Problems
                  </Button>
                  <Button
                    size="iconSm"
                    variant="ghost"
                    aria-label={`Rename category ${category.name}`}
                    title="Rename category"
                    onClick={() => openCategoryDialog({ mode: 'edit', category })}
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    size="iconSm"
                    variant="ghost"
                    aria-label={`Delete category ${category.name}`}
                    title="Delete category"
                    onClick={() => {
                      setDeleteError(null)
                      setPendingDelete(category)
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-[11px] text-subtle-foreground">
        Category totals can overlap. A problem in several categories counts once in overall progress.
        Deleting a category removes only its category links. Problems and progress stay.
      </p>

      {pendingDelete && (
        <ConfirmDialog
          title="Delete category"
          confirmLabel="Delete category"
          tone="danger"
          busy={deleting}
          error={deleteError}
          onCancel={() => {
            if (deleting) return
            setPendingDelete(null)
            setDeleteError(null)
          }}
          onConfirm={() => void deleteCategory()}
        >
          <p>
            Delete the category{' '}
            <span className="font-medium text-foreground">
              &ldquo;{pendingDelete.name}&rdquo;
            </span>?
          </p>
          <p>
            Its category links are removed. Canonical problems, completion progress, manual tutorial
            links, playlists, and other categories are preserved. This cannot be undone.
          </p>
        </ConfirmDialog>
      )}
    </div>
  )
}
