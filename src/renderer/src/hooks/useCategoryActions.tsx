import { useState, type ReactNode } from 'react'
import { Copy, FolderOpen, ListVideo, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAppStore } from '@/store/app'
import { ContextMenu, useContextMenu, type ActionMenuItem } from '@/components/ui/action-menu'
import { DeleteCategoryDialog } from '@/components/categories/DeleteCategoryDialog'
import { CLIPBOARD_MESSAGES, copyTextWithToast } from '@/lib/clipboard'
import { categoryContextActions } from '@/lib/context-actions'
import { pluralize } from '@/lib/format'
import type { CategoryWithProgress } from '@shared/types/category'

/**
 * Shared category context menu and safe delete dialog for the sidebar,
 * Categories overview and Dashboard category progress.
 */
export function useCategoryActions(): {
  openCategoryMenu: (event: React.MouseEvent<HTMLElement>, category: CategoryWithProgress) => void
  requestDeleteCategory: (category: CategoryWithProgress) => void
  categoryMenuElement: ReactNode
} {
  const selectCategory = useAppStore((state) => state.selectCategory)
  const openProblemDialog = useAppStore((state) => state.openProblemDialog)
  const openCategoryDialog = useAppStore((state) => state.openCategoryDialog)
  const openImportDialog = useAppStore((state) => state.openImportDialog)
  const selectedCategoryId = useAppStore((state) => state.selectedCategoryId)
  const addToast = useAppStore((state) => state.addToast)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu()
  const [pendingDelete, setPendingDelete] = useState<CategoryWithProgress | null>(null)

  const openCategoryMenu = (
    event: React.MouseEvent<HTMLElement>,
    category: CategoryWithProgress
  ): void => {
    const items = categoryContextActions()
      .map((action): ActionMenuItem | null => {
        switch (action) {
          case 'openCategory':
            return {
              label: 'Open category',
              icon: <FolderOpen className="size-3.5" aria-hidden="true" />,
              onSelect: () => selectCategory(category.id)
            }
          case 'addProblem':
            return {
              label: 'Add problem',
              icon: <Plus className="size-3.5" aria-hidden="true" />,
              onSelect: () => openProblemDialog({ mode: 'create', categoryId: category.id })
            }
          case 'importPlaylist':
            return {
              label: 'Import playlist into category',
              icon: <ListVideo className="size-3.5" aria-hidden="true" />,
              onSelect: () =>
                openImportDialog({
                  mode: 'import',
                  destination: 'problems',
                  categoryId: category.id,
                  requireCategory: true
                })
            }
          case 'renameCategory':
            return {
              label: 'Rename category',
              icon: <Pencil className="size-3.5" aria-hidden="true" />,
              onSelect: () => openCategoryDialog({ mode: 'edit', category })
            }
          case 'copyCategoryName':
            return {
              label: 'Copy category name',
              icon: <Copy className="size-3.5" aria-hidden="true" />,
              onSelect: () =>
                void copyTextWithToast(category.name, CLIPBOARD_MESSAGES.categoryName, addToast)
            }
          case 'deleteCategory':
            return {
              label: 'Delete category',
              icon: <Trash2 className="size-3.5" aria-hidden="true" />,
              danger: true,
              divider: true,
              onSelect: () => setPendingDelete(category)
            }
          default:
            return null
        }
      })
      .filter((item): item is ActionMenuItem => Boolean(item))
    openContextMenu(event, items, `Actions for ${category.name}`)
  }

  const handleDeleted = async (result: {
    categoryId: string
    name: string
    deletedProblems: number
  }): Promise<void> => {
    addToast(
      result.deletedProblems > 0
        ? `Category "${result.name}" deleted with ${pluralize(result.deletedProblems, 'problem')}.`
        : `Category "${result.name}" deleted. Problems were kept.`
    )
    if (selectedCategoryId === result.categoryId) selectCategory(null)
    setPendingDelete(null)
    await refreshCore()
  }

  return {
    openCategoryMenu,
    requestDeleteCategory: setPendingDelete,
    categoryMenuElement: (
      <>
        <ContextMenu state={contextMenu} onClose={closeContextMenu} />
        {pendingDelete && (
          <DeleteCategoryDialog
            category={pendingDelete}
            onClose={() => setPendingDelete(null)}
            onDeleted={(result) => void handleDeleted(result)}
          />
        )}
      </>
    )
  }
}
