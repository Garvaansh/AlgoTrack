import { useEffect, useState } from 'react'
import { ArrowLeft, ListVideo, Plus, Search } from 'lucide-react'
import { useAppStore, type Page } from '@/store/app'
import { Sidebar } from './Sidebar'
import { StatusBar } from './StatusBar'
import { CategoryCombobox } from './CategoryCombobox'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/primitives'
import { CommandPalette } from '@/components/common/CommandPalette'
import { Toasts } from '@/components/common/Toasts'
import { Dashboard } from '@/pages/Dashboard'
import { Problems } from '@/pages/Problems'
import { Categories } from '@/pages/Categories'
import { Playlists } from '@/pages/Playlists'
import { Settings } from '@/pages/Settings'
import { StudyWorkspace } from '@/pages/StudyWorkspace'
import { ProblemFormDialog } from '@/components/problems/ProblemFormDialog'
import { TutorialsDialog } from '@/components/problems/TutorialsDialog'
import { CategoryFormDialog } from '@/components/categories/CategoryFormDialog'
import { ImportDialog } from '@/components/imports/ImportDialog'
import { buildBreadcrumbs, type NavLocation } from '@/lib/navigation'
import { cn } from '@/lib/utils'

const PAGE_LABELS: Record<Page, string> = {
  dashboard: 'Dashboard',
  problems: 'Problems',
  categories: 'Categories',
  playlists: 'Playlists',
  settings: 'Settings',
  study: 'Tutorial'
}

export function AppShell(): React.JSX.Element {
  const page = useAppStore((state) => state.page)
  const selectedCategoryId = useAppStore((state) => state.selectedCategoryId)
  const selectedPlaylistId = useAppStore((state) => state.selectedPlaylistId)
  const study = useAppStore((state) => state.study)
  const categories = useAppStore((state) => state.categories)
  const playlists = useAppStore((state) => state.playlists)
  const historyLength = useAppStore((state) => state.history.length)
  const sidebarExpanded = useAppStore((state) => state.sidebarExpanded)
  const goBack = useAppStore((state) => state.goBack)
  const navigate = useAppStore((state) => state.navigate)
  const openPlaylist = useAppStore((state) => state.openPlaylist)
  const selectCategory = useAppStore((state) => state.selectCategory)
  const problemDialog = useAppStore((state) => state.problemDialog)
  const categoryDialog = useAppStore((state) => state.categoryDialog)
  const importDialog = useAppStore((state) => state.importDialog)
  const tutorialsDialogProblem = useAppStore((state) => state.tutorialsDialogProblem)
  const openProblemDialog = useAppStore((state) => state.openProblemDialog)
  const openCategoryDialog = useAppStore((state) => state.openCategoryDialog)
  const openImportDialog = useAppStore((state) => state.openImportDialog)
  const showBack =
    page === 'study' ||
    (page === 'playlists' && Boolean(selectedPlaylistId)) ||
    (page === 'problems' && Boolean(selectedCategoryId))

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

  const selectedCategory = categories.find((category) => category.id === selectedCategoryId) ?? null
  const selectedPlaylist = playlists.find((playlist) => playlist.id === selectedPlaylistId) ?? null
  const studyPlaylist = study?.playlistId
    ? (playlists.find((playlist) => playlist.id === study.playlistId) ?? null)
    : null
  const crumbs = buildBreadcrumbs(
    page,
    selectedCategory ? { id: selectedCategory.id, name: selectedCategory.name } : null,
    {
      playlistTitle:
        page === 'playlists'
          ? (selectedPlaylist?.title ?? (selectedPlaylistId ? 'YouTube playlist' : null))
          : null,
      study,
      studyPlaylistTitle: studyPlaylist
        ? (studyPlaylist.title ?? 'YouTube playlist')
        : study?.playlistId
          ? 'YouTube playlist'
          : null
    }
  )

  const goToCrumb = (target: NavLocation): void => {
    if (target.page === 'problems') {
      selectCategory(target.categoryId)
    } else if (target.page === 'playlists' && target.playlistId) {
      openPlaylist(target.playlistId)
    } else if (target.page !== 'study') {
      navigate(target.page)
    }
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-toolbar px-3">
            <div className="flex min-w-0 items-center gap-2">
              {historyLength > 0 && showBack && (
                <Tooltip content="Back" side="bottom">
                  <button
                    type="button"
                    aria-label="Go back"
                    onClick={goBack}
                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
                  >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                  </button>
                </Tooltip>
              )}
              <nav aria-label="Breadcrumb" className="min-w-0">
                <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
                  {crumbs.map((crumb, index) => {
                    const isLast = index === crumbs.length - 1
                    return (
                      <li
                        key={`${crumb.label}-${index}`}
                        className="flex min-w-0 items-center gap-1.5"
                      >
                        {index > 0 && (
                          <span className="text-subtle-foreground" aria-hidden="true">
                            /
                          </span>
                        )}
                        {crumb.target && !isLast ? (
                          <button
                            type="button"
                            onClick={() => crumb.target && goToCrumb(crumb.target)}
                            className="min-w-0 cursor-pointer truncate text-muted-foreground transition-colors hover:text-foreground"
                          >
                            {crumb.label}
                          </button>
                        ) : (
                          <span
                            aria-current={isLast ? 'page' : undefined}
                            className={cn(
                              'min-w-0 truncate',
                              isLast
                                ? 'max-w-[46vw] font-medium text-foreground'
                                : 'max-w-[220px] text-muted-foreground'
                            )}
                          >
                            {crumb.label}
                          </span>
                        )}
                      </li>
                    )
                  })}
                </ol>
              </nav>
              {!sidebarExpanded && page === 'problems' && (
                <>
                  <span className="text-subtle-foreground" aria-hidden="true">
                    ·
                  </span>
                  <CategoryCombobox />
                </>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="Open quick search (Ctrl+K)"
                className="hidden h-8 cursor-pointer items-center gap-2 rounded-md border border-border-subtle bg-input px-2.5 text-xs text-muted-foreground transition-colors hover:border-border hover:text-foreground md:flex"
              >
                <Search className="size-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">Search</span>
                <kbd className="rounded border border-border px-1 py-0.5 font-mono text-[10px]">
                  Ctrl K
                </kbd>
              </button>
              {page === 'problems' && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openProblemDialog({ mode: 'create' })}
                  aria-label="New problem (Ctrl+N)"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">New problem</span>
                </Button>
              )}
              {page === 'categories' && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openCategoryDialog({ mode: 'create' })}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">New category</span>
                </Button>
              )}
              {page === 'playlists' && !selectedPlaylistId && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openImportDialog({ mode: 'import', destination: 'playlist' })}
                >
                  <ListVideo className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Import playlist</span>
                </Button>
              )}
              {page === 'problems' && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    openImportDialog({
                      mode: 'import',
                      destination: 'problems',
                      categoryId: selectedCategoryId,
                      requireCategory: Boolean(selectedCategoryId)
                    })
                  }
                >
                  <ListVideo className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Import playlist</span>
                </Button>
              )}
              {page === 'categories' && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    openImportDialog({
                      mode: 'import',
                      destination: 'problems',
                      categoryId: selectedCategoryId ?? '',
                      requireCategory: true
                    })
                  }
                >
                  <ListVideo className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Import playlist</span>
                </Button>
              )}
            </div>
          </header>

          <main
            className={cn(
              'min-h-0 flex-1',
              page === 'study' ? 'flex overflow-hidden' : 'overflow-y-auto'
            )}
            aria-label={`${PAGE_LABELS[page]} workspace`}
          >
            {page === 'dashboard' && <Dashboard />}
            {page === 'problems' && <Problems />}
            {page === 'categories' && <Categories />}
            {page === 'playlists' && <Playlists />}
            {page === 'settings' && <Settings />}
            {page === 'study' && study && (
              <StudyWorkspace
                key={`${study.videoId}:${study.entryId ?? ''}:${study.playlistId ?? ''}`}
                location={study}
              />
            )}
          </main>
        </div>
      </div>
      <StatusBar />

      {problemDialog && (
        <ProblemFormDialog key={`${problemDialog.mode}-${problemDialog.problem?.id ?? 'new'}`} />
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
      {tutorialsDialogProblem && <TutorialsDialog key={tutorialsDialogProblem.id} />}
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
      <Toasts />
    </div>
  )
}
