import { useState } from 'react'
import {
  ChevronDown,
  LayoutDashboard,
  Layers,
  ListChecks,
  ListVideo,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings as SettingsIcon
} from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Tooltip } from '@/components/ui/primitives'
import {
  CATEGORY_SECTION_STORAGE_KEY,
  readBooleanPreference,
  writeBooleanPreference
} from '@/lib/navigation'
import { cn } from '@/lib/utils'
import { useCategoryActions } from '@/hooks/useCategoryActions'
import logoUrl from '@/assets/logo.svg'

const ICON_BUTTON =
  'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-offset-[-2px]'

function readCategorySectionPreference(): boolean {
  try {
    return readBooleanPreference(window.localStorage, CATEGORY_SECTION_STORAGE_KEY, true)
  } catch {
    return true
  }
}

export function Sidebar(): React.JSX.Element {
  const page = useAppStore((state) => state.page)
  const selectedCategoryId = useAppStore((state) => state.selectedCategoryId)
  const categories = useAppStore((state) => state.categories)
  const expanded = useAppStore((state) => state.sidebarExpanded)
  const toggleSidebar = useAppStore((state) => state.toggleSidebar)
  const navigate = useAppStore((state) => state.navigate)
  const selectCategory = useAppStore((state) => state.selectCategory)
  const openCategoryDialog = useAppStore((state) => state.openCategoryDialog)

  const { openCategoryMenu, categoryMenuElement } = useCategoryActions()

  const [categoriesOpen, setCategoriesOpen] = useState(readCategorySectionPreference)

  const toggleCategories = (): void => {
    setCategoriesOpen((value) => {
      const next = !value
      try {
        writeBooleanPreference(window.localStorage, CATEGORY_SECTION_STORAGE_KEY, next)
      } catch {
        // Ignore storage errors.
      }
      return next
    })
  }

  const navItemClass = (active: boolean): string =>
    cn(
      'relative flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] transition-colors',
      active
        ? 'bg-selected font-medium text-foreground'
        : 'text-muted-foreground hover:bg-hover hover:text-foreground'
    )

  const sideItem = (
    target: 'dashboard' | 'problems' | 'categories' | 'playlists' | 'settings',
    label: string,
    Icon: typeof LayoutDashboard,
    active: boolean,
    badge?: React.ReactNode
  ): React.JSX.Element => {
    const button = (
      <button
        key={target}
        type="button"
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        onClick={() => navigate(target)}
        className={cn(navItemClass(active), expanded ? 'px-2' : 'justify-center px-0')}
      >
        {active && (
          <span
            className="absolute top-1/2 left-0 h-4 w-0.5 -translate-y-1/2 rounded-full bg-primary"
            aria-hidden="true"
          />
        )}
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        {expanded && (
          <>
            <span className="min-w-0 flex-1 truncate text-left">{label}</span>
            {badge}
          </>
        )}
      </button>
    )
    return expanded ? (
      button
    ) : (
      <Tooltip key={target} content={label} side="right">
        {button}
      </Tooltip>
    )
  }

  return (
    <aside
      aria-label="Application navigation"
      className={cn(
        'flex h-full shrink-0 flex-col overflow-hidden border-r border-border-subtle bg-sidebar transition-[width] duration-150',
        expanded ? 'w-56' : 'w-14'
      )}
    >
      <div
        className={cn(
          'flex h-11 shrink-0 items-center gap-1.5 border-b border-border-subtle px-2',
          !expanded && 'justify-center px-0'
        )}
      >
        {expanded ? (
          <>
            <span className="min-w-0 flex-1 truncate pl-1 text-[13px] font-semibold tracking-tight text-foreground">
              AlgoTrack
            </span>
            <Tooltip content="Collapse sidebar" side="bottom">
              <button
                type="button"
                aria-label="Collapse sidebar"
                aria-expanded="true"
                onClick={toggleSidebar}
                className={ICON_BUTTON}
              >
                <PanelLeftClose className="size-4" aria-hidden="true" />
              </button>
            </Tooltip>
          </>
        ) : (
          <Tooltip content="Expand sidebar" side="right">
            <button
              type="button"
              aria-label="Expand sidebar"
              aria-expanded="false"
              onClick={toggleSidebar}
              className="group grid size-9 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-offset-[-2px]"
            >
              <img
                src={logoUrl}
                alt=""
                aria-hidden="true"
                draggable={false}
                className="col-start-1 row-start-1 size-6 transition-opacity duration-150 group-hover:opacity-0 group-focus-visible:opacity-0 motion-reduce:transition-none"
              />
              <PanelLeftOpen
                className="col-start-1 row-start-1 size-4 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </button>
          </Tooltip>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto p-2">
        {sideItem('dashboard', 'Dashboard', LayoutDashboard, page === 'dashboard')}
        {sideItem(
          'problems',
          'All Problems',
          ListChecks,
          page === 'problems' && !selectedCategoryId
        )}

        {expanded ? (
          <div className="mt-3 flex min-h-0 flex-col">
            <div className="flex items-center gap-0.5 px-1">
              <button
                type="button"
                aria-current={page === 'categories' ? 'page' : undefined}
                onClick={() => navigate('categories')}
                className={cn(
                  'flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-sm px-0.5 text-left text-[11px] font-semibold tracking-wider text-subtle-foreground uppercase transition-colors hover:text-foreground',
                  page === 'categories' && 'text-foreground'
                )}
              >
                <Layers className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">Categories</span>
              </button>
              <Tooltip
                content={categoriesOpen ? 'Hide category list' : 'Show category list'}
                side="bottom"
              >
                <button
                  type="button"
                  aria-label={categoriesOpen ? 'Hide category list' : 'Show category list'}
                  aria-expanded={categoriesOpen}
                  onClick={toggleCategories}
                  className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
                >
                  <ChevronDown
                    className={cn(
                      'size-3.5 transition-transform duration-150',
                      !categoriesOpen && '-rotate-90'
                    )}
                    aria-hidden="true"
                  />
                </button>
              </Tooltip>
              <Tooltip content="New category" side="bottom">
                <button
                  type="button"
                  aria-label="New category"
                  onClick={() => openCategoryDialog({ mode: 'create' })}
                  className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                </button>
              </Tooltip>
            </div>
            {categoriesOpen && (
              <div className="mt-0.5 ml-2 flex max-h-[42vh] min-h-0 flex-col gap-0.5 overflow-x-hidden overflow-y-auto border-l border-border-subtle pl-1.5">
                {categories.length === 0 ? (
                  <p className="px-2 py-1.5 text-[11px] text-subtle-foreground">
                    No categories yet.
                  </p>
                ) : (
                  categories.map((category) => {
                    const active = page === 'problems' && selectedCategoryId === category.id
                    const row = (
                      <button
                        key={category.id}
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        aria-label={`${category.name}: ${category.progress.solved} of ${category.progress.total} solved`}
                        onClick={() => selectCategory(category.id)}
                        onContextMenu={(event) => openCategoryMenu(event, category)}
                        className={cn(
                          'flex h-7 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-xs transition-colors',
                          active
                            ? 'bg-selected font-medium text-foreground'
                            : 'text-muted-foreground hover:bg-hover hover:text-foreground'
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">{category.name}</span>
                        <span className="shrink-0 text-[10px] text-subtle-foreground tabular-nums">
                          {category.progress.solved}/{category.progress.total}
                        </span>
                      </button>
                    )
                    return category.name.length > 18 ? (
                      <Tooltip key={category.id} content={category.name} side="right">
                        {row}
                      </Tooltip>
                    ) : (
                      row
                    )
                  })
                )}
              </div>
            )}
          </div>
        ) : (
          sideItem('categories', 'Categories', Layers, page === 'categories')
        )}

        {expanded && <div className="my-1.5 h-px bg-border-subtle" aria-hidden="true" />}
        {sideItem('playlists', 'Playlists', ListVideo, page === 'playlists')}
      </div>

      <div className="shrink-0 border-t border-border-subtle p-2">
        {sideItem('settings', 'Settings', SettingsIcon, page === 'settings')}
      </div>
      {categoryMenuElement}
    </aside>
  )
}
