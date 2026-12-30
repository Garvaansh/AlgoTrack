import type { ReactNode } from 'react'
import { AlertCircle, AlertTriangle, Info } from 'lucide-react'
import { cn } from '@/lib/utils'

type BadgeTone = 'default' | 'primary' | 'accent' | 'muted' | 'outline'

const badgeTones: Record<BadgeTone, string> = {
  default: 'border-border bg-muted text-foreground',
  primary: 'border-[color-mix(in_srgb,var(--palette-primary)_65%,white)] bg-[color-mix(in_srgb,var(--palette-primary)_32%,transparent)] text-foreground',
  accent: 'border-[color-mix(in_srgb,var(--palette-accent)_70%,white)] bg-[color-mix(in_srgb,var(--palette-accent)_38%,transparent)] text-foreground',
  muted: 'border-border-subtle bg-transparent text-muted-foreground',
  outline: 'border-border bg-transparent text-muted-foreground'
}

export function Badge({
  children,
  tone = 'default',
  className
}: {
  children: ReactNode
  tone?: BadgeTone
  className?: string
}): React.JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[11px] leading-4 font-medium whitespace-nowrap',
        badgeTones[tone],
        className
      )}
    >
      {children}
    </span>
  )
}

export function ProgressBar({
  value,
  label,
  className,
  size = 'md'
}: {
  value: number
  label: string
  className?: string
  size?: 'sm' | 'md'
}): React.JSX.Element {
  const safeValue = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={safeValue}
      className={cn('w-full overflow-hidden rounded-full bg-muted', size === 'sm' ? 'h-1' : 'h-1.5', className)}
    >
      <div
        className="h-full rounded-full bg-chart-1 transition-[width] duration-200"
        style={{ width: `${safeValue}%` }}
      />
    </div>
  )
}

type NoticeTone = 'info' | 'warning' | 'error'

export function Notice({
  tone = 'info',
  title,
  children,
  className,
  actions
}: {
  tone?: NoticeTone
  title?: string
  children?: ReactNode
  className?: string
  actions?: ReactNode
}): React.JSX.Element {
  const Icon = tone === 'error' ? AlertCircle : tone === 'warning' ? AlertTriangle : Info
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-md border px-2.5 py-2 text-xs',
        tone === 'error'
          ? 'border-destructive bg-[color-mix(in_srgb,var(--palette-accent)_28%,transparent)] text-foreground'
          : tone === 'warning'
            ? 'border-[color-mix(in_srgb,var(--palette-primary)_70%,white)] bg-[color-mix(in_srgb,var(--palette-primary)_20%,transparent)] text-foreground'
            : 'border-border-subtle bg-muted text-foreground',
        className
      )}
    >
      <Icon className="mt-0.5 size-3.5 shrink-0 text-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn(title && 'mt-0.5', 'text-muted-foreground')}>{children}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  )
}

export function Tooltip({
  content,
  children,
  side = 'right'
}: {
  content: string
  children: ReactNode
  side?: 'right' | 'top' | 'bottom'
}): React.JSX.Element {
  const position =
    side === 'right'
      ? 'left-full top-1/2 ml-2 -translate-y-1/2'
      : side === 'top'
        ? 'bottom-full left-1/2 mb-1.5 -translate-x-1/2'
        : 'top-full left-1/2 mt-1.5 -translate-x-1/2'
  return (
    <span className="group relative inline-flex">
      {children}
      <span
        role="tooltip"
        className={cn(
          'pointer-events-none absolute z-[60] hidden whitespace-nowrap rounded border border-border bg-popover px-2 py-1 text-[11px] text-popover-foreground shadow-lg group-hover:block group-focus-within:block',
          position
        )}
      >
        {content}
      </span>
    </span>
  )
}
