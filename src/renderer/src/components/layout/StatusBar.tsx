import { AlertCircle, CheckCircle2, Database, ListVideo, Loader2 } from 'lucide-react'
import { useAppStore } from '@/store/app'
import { cn } from '@/lib/utils'

export function StatusBar(): React.JSX.Element {
  const dbStatus = useAppStore((state) => state.dbStatus)
  const youtubeConfigured = useAppStore((state) => state.youtubeConfigured)
  const appVersion = useAppStore((state) => state.appVersion)

  const dbLabel =
    dbStatus.state === 'checking'
      ? 'Checking database...'
      : dbStatus.state === 'connected'
        ? 'Database connected'
        : 'Database unavailable'

  const youtubeLabel =
    youtubeConfigured === null
      ? 'YouTube API: status unknown'
      : youtubeConfigured
        ? 'YouTube API: configured (not verified)'
        : 'YouTube API: not configured'

  return (
    <footer
      aria-label="Application status"
      className="flex h-6 shrink-0 items-center justify-between gap-3 border-t border-border-subtle bg-[color-mix(in_srgb,var(--palette-surface)_45%,var(--palette-background))] px-3 text-[11px] text-muted-foreground"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex shrink-0 items-center gap-1.5" title={dbStatus.message}>
          {dbStatus.state === 'checking' ? (
            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
          ) : dbStatus.state === 'connected' ? (
            <CheckCircle2 className="size-3" aria-hidden="true" />
          ) : (
            <AlertCircle className="size-3" aria-hidden="true" />
          )}
          <Database className="size-3" aria-hidden="true" />
          <span className={cn(dbStatus.state === 'disconnected' && 'text-foreground')}>{dbLabel}</span>
        </span>
        <span className="hidden h-3 w-px bg-border-subtle sm:block" aria-hidden="true" />
        <span className="hidden min-w-0 items-center gap-1.5 truncate sm:flex" title="Configuration status only; use Settings to test the connection.">
          <ListVideo className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{youtubeLabel}</span>
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="hidden font-mono text-[10px] text-subtle-foreground md:inline">
          Ctrl+K quick search
        </span>
        <span className="font-mono text-[10px] text-subtle-foreground">
          AlgoTrack {appVersion || '0.1.0'}
        </span>
      </div>
    </footer>
  )
}
