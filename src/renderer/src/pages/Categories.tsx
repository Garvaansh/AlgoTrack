import { useState } from 'react'
import { ChevronRight, FolderPlus, Layers, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'
import { ProgressBar } from '@/components/ui/primitives'
import { ActionMenu } from '@/components/ui/action-menu'
import { DeleteCategoryDialog } from '@/components/categories/DeleteCategoryDialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States'
import type { CategoryWithProgress, CategoryDeleteResult } from '@shared/types/category'
import { pluralize } from '@/lib/format'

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

  const handleDeleted = async (result: CategoryDeleteResult): Promise<void> => {
    const deleted = result.deletedProblems
    addToast(
      deleted > 0
        ? `Category "${result.name}" deleted with ${pluralize(deleted, 'problem')}.`
        : `Category "${result.name}" deleted. Problems were kept.`
    )
    if (selectedCategoryId === result.categoryId) selectCategory(null)
    setPendingDelete(null)
    await refreshCore()
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      {categoriesError && (
        <ErrorState message={categoriesError} onRetry={() => void refreshCategories()} />
      )}

      {categoriesLoading && categories.length === 0 && !categoriesError ? (
        <LoadingState label="Loading categories..." />
      ) : categories.length === 0 && !categoriesError ? (
        <EmptyState
          icon={<Layers className="size-5" aria-hidden="true" />}
          title="No categories yet"
          description="Create a category such as Arrays, Trees, or Dynamic Programming."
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
              <li key={category.id} className="flex items-center gap-2 pr-2">
                <button
                  type="button"
                  onClick={() => selectCategory(category.id)}
                  aria-label={`Open ${category.name}: ${category.progress.solved} of ${category.progress.total} solved`}
                  className="group flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-row-hover"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words text-[13px] font-medium text-foreground">
                        {category.name}
                      </span>
                      {selectedCategoryId === category.id && (
                        <span className="text-[10px] text-subtle-foreground">Current</span>
                      )}
                    </span>
                    <span className="mt-1.5 flex items-center gap-2">
                      <ProgressBar
                        value={category.progress.completionPercentage}
                        label={`${category.name} completion`}
                        size="sm"
                        className="max-w-xs"
                      />
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                        {category.progress.solved}/{category.progress.total} solved
                      </span>
                    </span>
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-subtle-foreground transition-colors group-hover:text-foreground"
                    aria-hidden="true"
                  />
                </button>
                <ActionMenu
                  triggerLabel={`Actions for ${category.name}`}
                  items={[
                    {
                      label: 'Rename category',
                      icon: <Pencil className="size-3.5" aria-hidden="true" />,
                      onSelect: () => openCategoryDialog({ mode: 'edit', category })
                    },
                    {
                      label: 'Delete category',
                      icon: <Trash2 className="size-3.5" aria-hidden="true" />,
                      danger: true,
                      onSelect: () => setPendingDelete(category)
                    }
                  ]}
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      {pendingDelete && (
        <DeleteCategoryDialog
          category={pendingDelete}
          onClose={() => setPendingDelete(null)}
          onDeleted={(result) => void handleDeleted(result)}
        />
      )}

      {categories.length > 0 && (
        <div>
          <Button size="sm" variant="ghost" onClick={() => openCategoryDialog({ mode: 'create' })}>
            <Plus className="size-3.5" aria-hidden="true" />
            New category
          </Button>
        </div>
      )}
    </div>
  )
}
