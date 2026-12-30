import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  FolderPlus,
  LayoutDashboard,
  Layers,
  ListChecks,
  ListVideo,
  Loader2,
  Plus,
  Search,
  Settings
} from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { useAppStore, type Page } from '@/store/app'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { formatPlatform } from '@/lib/format'
import type { ProblemWithRelations } from '@shared/types/problem'
import { cn } from '@/lib/utils'

interface PaletteItem {
  id: string
  group: string
  label: string
  hint?: string
  icon: ReactNode
  run: () => void
}

const EMPTY_PROBLEMS: ProblemWithRelations[] = []

const PAGE_ITEMS: Array<{ page: Exclude<Page, 'study'>; label: string; icon: ReactNode }> = [
  { page: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="size-3.5" /> },
  { page: 'problems', label: 'All Problems', icon: <ListChecks className="size-3.5" /> },
  { page: 'categories', label: 'Categories', icon: <Layers className="size-3.5" /> },
  { page: 'playlists', label: 'Playlists', icon: <ListVideo className="size-3.5" /> },
  { page: 'settings', label: 'Settings', icon: <Settings className="size-3.5" /> }
]

export function CommandPalette({ onClose }: { onClose: () => void }): React.JSX.Element {
  const categories = useAppStore((state) => state.categories)
  const navigate = useAppStore((state) => state.navigate)
  const selectCategory = useAppStore((state) => state.selectCategory)
  const setFilters = useAppStore((state) => state.setFilters)
  const openProblemDialog = useAppStore((state) => state.openProblemDialog)
  const openCategoryDialog = useAppStore((state) => state.openCategoryDialog)
  const openImportDialog = useAppStore((state) => state.openImportDialog)
  const selectedCategoryId = useAppStore((state) => state.selectedCategoryId)

  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [problemResults, setProblemResults] = useState<{
    term: string
    items: ProblemWithRelations[]
    error: string | null
  } | null>(null)
  const debouncedQuery = useDebouncedValue(query, 200)
  const term = debouncedQuery.trim()
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!term) return
    let stale = false
    window.api.problems
      .list({ search: term })
      .then((response) => {
        if (stale) return
        if (response.ok) {
          setProblemResults({ term, items: response.data.slice(0, 8), error: null })
        } else {
          setProblemResults({ term, items: [], error: response.error.message })
        }
      })
      .catch(() => {
        if (!stale) {
          setProblemResults({ term, items: [], error: 'Could not search problems.' })
        }
      })
    return () => {
      stale = true
    }
  }, [term])

  const currentResults = term && problemResults?.term === term ? problemResults : null
  const problems = currentResults?.items ?? EMPTY_PROBLEMS
  const problemsLoading = term.length > 0 && currentResults === null
  const problemsError = currentResults?.error ?? null

  const items = useMemo<PaletteItem[]>(() => {
    const trimmed = query.trim().toLowerCase()
    const matches = (label: string): boolean => !trimmed || label.toLowerCase().includes(trimmed)
    const list: PaletteItem[] = []

    for (const item of PAGE_ITEMS) {
      if (!matches(item.label)) continue
      list.push({
        id: `page-${item.page}`,
        group: 'Navigate',
        label: item.label,
        icon: item.icon,
        run: () => navigate(item.page)
      })
    }

    for (const category of categories) {
      if (!matches(category.name)) continue
      list.push({
        id: `category-${category.id}`,
        group: 'Categories',
        label: category.name,
        hint: `${category.progress.solved}/${category.progress.total} solved`,
        icon: <Layers className="size-3.5" />,
        run: () => selectCategory(category.id)
      })
      if (!trimmed && list.filter((item) => item.group === 'Categories').length >= 6) break
    }

    if (matches('New problem') || matches('Create problem')) {
      list.push({
        id: 'action-new-problem',
        group: 'Actions',
        label: 'New problem',
        hint: 'Ctrl+N',
        icon: <Plus className="size-3.5" />,
        run: () => openProblemDialog({ mode: 'create' })
      })
    }
    if (matches('Import playlist') || matches('YouTube playlist')) {
      list.push({
        id: 'action-import-playlist',
        group: 'Actions',
        label: 'Import YouTube playlist',
        icon: <ListVideo className="size-3.5" />,
        run: () =>
          openImportDialog({
            mode: 'import',
            destination: selectedCategoryId ? 'problems' : 'playlist',
            categoryId: selectedCategoryId,
            requireCategory: Boolean(selectedCategoryId)
          })
      })
    }
    if (matches('New category') || matches('Create category')) {
      list.push({
        id: 'action-new-category',
        group: 'Actions',
        label: 'New category',
        icon: <FolderPlus className="size-3.5" />,
        run: () => openCategoryDialog({ mode: 'create' })
      })
    }

    for (const problem of problems) {
      list.push({
        id: `problem-${problem.id}`,
        group: 'Problems',
        label: problem.title,
        hint: `${formatPlatform(problem.platform)}${problem.isSolved ? ' · Solved' : ''}`,
        icon: <ListChecks className="size-3.5" />,
        run: () => openProblemDialog({ mode: 'edit', problem })
      })
    }

    if (trimmed && problems.length > 0) {
      list.push({
        id: 'action-search-all',
        group: 'Problems',
        label: `Show all results for "${query.trim()}"`,
        icon: <Search className="size-3.5" />,
        run: () => {
          setFilters({ search: query.trim() })
          navigate('problems')
        }
      })
    }

    return list
  }, [
    query,
    categories,
    problems,
    navigate,
    selectCategory,
    setFilters,
    openProblemDialog,
    openCategoryDialog,
    openImportDialog,
    selectedCategoryId
  ])

  const active = items.length === 0 ? 0 : Math.min(activeIndex, items.length - 1)

  useEffect(() => {
    const activeElement = listRef.current?.querySelector<HTMLElement>('[data-active="true"]')
    activeElement?.scrollIntoView({ block: 'nearest' })
  }, [active, items.length])

  const runItem = (item: PaletteItem | undefined): void => {
    if (!item) return
    onClose()
    item.run()
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex(items.length === 0 ? 0 : (active + 1) % items.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex(items.length === 0 ? 0 : (active - 1 + items.length) % items.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      runItem(items[active])
    }
  }

  let lastGroup = ''
  let flatIndex = -1

  return (
    <Dialog
      title="Quick search"
      hideHeader
      onClose={onClose}
      size="md"
      className="w-[min(640px,94vw)]"
      bodyClassName="flex min-h-0 flex-col p-0"
    >
      <div className="flex items-center gap-2 border-b border-border-subtle px-3 py-2.5">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActiveIndex(0)
          }}
          onKeyDown={onKeyDown}
          placeholder="Search problems, categories, pages, or actions..."
          aria-label="Quick search"
          className="h-6 w-full bg-transparent text-[13px] text-foreground outline-none placeholder:text-subtle-foreground"
        />
        <kbd className="shrink-0 rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
          Esc
        </kbd>
      </div>
      <div
        ref={listRef}
        className="max-h-[min(460px,62vh)] overflow-y-auto p-1.5"
        role="listbox"
        aria-label="Quick search results"
      >
        {items.length === 0 && !problemsLoading && (
          <p className="px-2.5 py-6 text-center text-xs text-muted-foreground">
            {trimmed(query) ? `No results for "${query.trim()}".` : 'No results.'}
          </p>
        )}
        {items.map((item) => {
          flatIndex += 1
          const index = flatIndex
          const showGroup = item.group !== lastGroup
          lastGroup = item.group
          return (
            <div key={item.id}>
              {showGroup && (
                <p className="px-2 pt-2 pb-1 text-[10px] font-semibold tracking-wider text-subtle-foreground uppercase">
                  {item.group}
                </p>
              )}
              <button
                type="button"
                role="option"
                aria-selected={index === active}
                data-active={index === active}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => runItem(item)}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-xs transition-colors',
                  index === active ? 'bg-hover text-foreground' : 'text-muted-foreground'
                )}
              >
                <span className="shrink-0 text-foreground" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1 truncate text-foreground">{item.label}</span>
                {item.hint && (
                  <span className="shrink-0 text-[11px] text-muted-foreground">{item.hint}</span>
                )}
              </button>
            </div>
          )
        })}
        {problemsLoading && (
          <p
            role="status"
            className="flex items-center gap-2 px-2.5 py-2 text-[11px] text-muted-foreground"
          >
            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
            Searching problems...
          </p>
        )}
        {problemsError && (
          <p role="alert" className="px-2.5 py-2 text-[11px] text-foreground">
            {problemsError}
          </p>
        )}
      </div>
      <div className="flex items-center justify-between border-t border-border-subtle px-3 py-1.5 text-[10px] text-subtle-foreground">
        <span>Use Arrow keys and Enter to select.</span>
        <span>Ctrl+K to open</span>
      </div>
    </Dialog>
  )
}

function trimmed(value: string): boolean {
  return value.trim().length > 0
}
