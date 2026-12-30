import type { ReactNode } from 'react'
import { AlertCircle, Loader2, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function LoadingState({ label = 'Loading...' }: { label?: string }): React.JSX.Element {
  return (
    <div role="status" className="flex items-center justify-center gap-2 px-4 py-10 text-xs text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border-subtle px-6 py-10 text-center">
      {icon && <div className="text-muted-foreground">{icon}</div>}
      <p className="text-sm font-medium text-foreground">{title}</p>
      {description && <p className="max-w-md text-xs text-muted-foreground">{description}</p>}
      {action && <div className="mt-1.5">{action}</div>}
    </div>
  )
}

export function ErrorState({
  title = 'Could not load this data',
  message,
  onRetry,
  retryLabel = 'Retry'
}: {
  title?: string
  message: string
  onRetry?: () => void
  retryLabel?: string
}): React.JSX.Element {
  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-md border border-destructive bg-[color-mix(in_srgb,var(--palette-accent)_28%,transparent)] px-3 py-3 text-xs"
    >
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-semibold text-foreground">{title}</p>
          <p className="mt-0.5 text-muted-foreground">{message}</p>
        </div>
      </div>
      {onRetry && (
        <div>
          <Button size="sm" variant="secondary" onClick={onRetry}>
            <RotateCw className="size-3.5" aria-hidden="true" />
            {retryLabel}
          </Button>
        </div>
      )}
    </div>
  )
}
