import { LayoutDashboard, Layers, ListChecks, ListVideo, Settings } from 'lucide-react'
import { useAppStore, type Page } from '@/store/app'
import { Tooltip } from '@/components/ui/primitives'
import { cn } from '@/lib/utils'

const NAV_ITEMS: Array<{ page: Page; label: string; icon: typeof LayoutDashboard }> = [
  { page: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { page: 'problems', label: 'All Problems', icon: ListChecks },
  { page: 'categories', label: 'Categories', icon: Layers },
  { page: 'playlists', label: 'Playlists', icon: ListVideo },
  { page: 'settings', label: 'Settings', icon: Settings }
]

export function NavRail(): React.JSX.Element {
  const page = useAppStore((state) => state.page)
  const navigate = useAppStore((state) => state.navigate)

  return (
    <nav
      aria-label="Primary navigation"
      className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-border-subtle bg-card py-2"
    >
      <div
        className="mb-2 flex size-8 items-center justify-center rounded-md bg-primary text-[13px] font-bold text-primary-foreground"
        aria-hidden="true"
        title="AlgoTrack"
      >
        AT
      </div>
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon
        const active = page === item.page
        return (
          <Tooltip key={item.page} content={item.label}>
            <button
              type="button"
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              onClick={() => navigate(item.page)}
              className={cn(
                'relative flex size-9 cursor-pointer items-center justify-center rounded-md transition-colors',
                active
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-hover hover:text-foreground'
              )}
            >
              {active && (
                <span
                  className="absolute top-1/2 -left-2.5 h-5 w-0.5 -translate-y-1/2 rounded-full bg-primary"
                  aria-hidden="true"
                />
              )}
              <Icon className="size-[18px]" aria-hidden="true" />
            </button>
          </Tooltip>
        )
      })}
    </nav>
  )
}
