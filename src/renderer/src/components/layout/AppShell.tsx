import { useEffect, useState } from 'react'
import { ListVideo, Plus, Search } from 'lucide-react'
import { useAppStore, type Page } from '@/store/app'
import { NavRail } from './NavRail'
import { StatusBar } from './StatusBar'
import { CategoryCombobox } from './CategoryCombobox'
import { Button } from '@/components/ui/button'
import { CommandPalette } from '@/components/common/CommandPalette'
import { Toasts } from '@/components/common/Toasts'
import { Dashboard } from '@/pages/Dashboard'
import { Problems } from '@/pages/Problems'
import { Categories } from '@/pages/Categories'
import { Playlists } from '@/pages/Playlists'
import { Settings } from '@/pages/Settings'
import { ProblemFormDialog } from '@/components/problems/ProblemFormDialog'
import { TutorialsDialog } from '@/components/problems/TutorialsDialog'
import { CategoryFormDialog } from '@/components/categories/CategoryFormDialog'
import { ImportDialog } from '@/components/imports/ImportDialog'

const PAGE_LABELS: Record<Page, string> = {
  dashboard: 'Dashboard',
  problems: 'Problems',
  categories: 'Categories',
  playlists: 'Playlists',
  settings: 'Settings'
}

export function AppShell(): React.JSX.Element {
  const page = useAppStore((state) => state.page)
  const selectedCategoryId = useAppStore((state) => state.selectedCategoryId)
  const problemDialog = useAppStore((state) => state.problemDialog)
  const categoryDialog = useAppStore((state) => state.categoryDialog)
  const importDialog = useAppStore((state) => state.importDialog)
  const tutorialsDialogProblem = useAppStore((state) => state.tutorialsDialogProblem)
  const openProblemDialog = useAppStore((state) => state.openProblemDialog)
  const openImportDialog = useAppStore((state) => state.openImportDialog)

  const [paletteOpen, setPaletteOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const key = event.key.toLowerCase()
      const state = useAppStore.getState()
      const dialogOpen = Boolean(
        state.problemDialog ||
          state.categoryDialog ||
          state.importDialog ||
          state.tutorialsDialogProblem
      )

      if (key === 'k') {
        event.preventDefault()
        if (!dialogOpen) setPaletteOpen((open) => !open)
        return
      }
      if (key === 'f') {
        event.preventDefault()
        if (dialogOpen || paletteOpen) return
        state.focusProblemSearch()
        return
      }
      if (key === 'n') {
        event.preventDefault()
        if (dialogOpen || paletteOpen) return
        state.openProblemDialog({ mode: 'create' })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [paletteOpen])

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <div className="flex min-h-0 flex-1">
        <NavRail />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-[color-mix(in_srgb,var(--palette-surface)_55%,var(--palette-background))] px-3">
            <div className="flex min-w-0 items-center gap-2">
              <CategoryCombobox />
              <span className="hidden truncate text-[11px] text-muted-foreground xl:inline">
                / {PAGE_LABELS[page]}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="Open quick search (Ctrl+K)"
                className="hidden h-8 cursor-pointer items-center gap-2 rounded-md border border-border-subtle bg-input px-2.5 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-foreground md:flex"
              >
                <Search className="size-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">Search problems, categories...</span>
                <span className="lg:hidden">Search</span>
                <kbd className="rounded border border-border px-1 py-0.5 font-mono text-[10px]">
                  Ctrl K
                </kbd>
              </button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => openProblemDialog({ mode: 'create' })}
                aria-label="New problem (Ctrl+N)"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">New problem</span>
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  openImportDialog({ mode: 'import', categoryId: selectedCategoryId })
                }
              >
                <ListVideo className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Import playlist</span>
                <span className="sr-only sm:hidden">Import playlist</span>
              </Button>
            </div>
          </header>

          <main className="min-h-0 flex-1 overflow-y-auto" aria-label={`${PAGE_LABELS[page]} workspace`}>
            {page === 'dashboard' && <Dashboard />}
            {page === 'problems' && <Problems />}
            {page === 'categories' && <Categories />}
            {page === 'playlists' && <Playlists />}
            {page === 'settings' && <Settings />}
          </main>
        </div>
      </div>
      <StatusBar />

      {problemDialog && (
        <ProblemFormDialog
          key={`${problemDialog.mode}-${problemDialog.problem?.id ?? 'new'}`}
        />
      )}
      {categoryDialog && (
        <CategoryFormDialog
          key={`${categoryDialog.mode}-${categoryDialog.category?.id ?? 'new'}`}
        />
      )}
      {importDialog && (
        <ImportDialog
          key={`${importDialog.mode}-${importDialog.playlist?.id ?? 'new'}-${importDialog.categoryId ?? ''}`}
          initial={importDialog}
        />
      )}
      {tutorialsDialogProblem && (
        <TutorialsDialog key={tutorialsDialogProblem.id} />
      )}
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
      <Toasts />
    </div>
  )
}
