import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertCircle, AlertTriangle, Info } from 'lucide-react'
import { cn } from '@/lib/utils'

type BadgeTone = 'default' | 'primary' | 'accent' | 'muted' | 'outline'

const badgeTones: Record<BadgeTone, string> = {
  default: 'border-border bg-muted text-foreground',
  primary: 'border-transparent bg-selected text-foreground',
  accent: 'border-border bg-muted text-foreground',
  muted: 'border-transparent bg-transparent text-muted-foreground',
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
      className={cn(
        'w-full overflow-hidden rounded-full bg-muted',
        size === 'sm' ? 'h-1' : 'h-1.5',
        className
      )}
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
          ? 'border-destructive bg-destructive/15 text-foreground'
          : tone === 'warning'
            ? 'border-border bg-card text-foreground'
            : 'border-border-subtle bg-panel text-foreground',
        className
      )}
    >
      <Icon className="mt-0.5 size-3.5 shrink-0 text-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && (
          <div className={cn(title && 'mt-0.5', 'text-muted-foreground')}>{children}</div>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  )
}

type TooltipSide = 'right' | 'top' | 'bottom'

/**
 * Tooltip rendered in a body portal with fixed positioning. It is never clipped by
 * scroll containers or sidebar overflow and stays inside the window bounds.
 */
export function Tooltip({
  content,
  children,
  side = 'right'
}: {
  content: string
  children: ReactNode
  side?: TooltipSide
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)
  const triggerRef = useRef<HTMLSpanElement>(null)
  const tipRef = useRef<HTMLSpanElement>(null)
  const tooltipId = useId()

  const show = (): void => {
    setPosition(null)
    setOpen(true)
  }

  useLayoutEffect(() => {
    if (!open) return
    const place = (): void => {
      const trigger = triggerRef.current
      const tip = tipRef.current
      if (!trigger || !tip) return
      const triggerRect = trigger.getBoundingClientRect()
      const tipRect = tip.getBoundingClientRect()
      const gap = 8
      let top: number
      let left: number
      if (side === 'right') {
        top = triggerRect.top + triggerRect.height / 2 - tipRect.height / 2
        left = triggerRect.right + gap
      } else if (side === 'top') {
        top = triggerRect.top - tipRect.height - gap
        left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2
      } else {
        top = triggerRect.bottom + gap
        left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2
      }
      const margin = 8
      left = Math.max(margin, Math.min(window.innerWidth - tipRect.width - margin, left))
      top = Math.max(margin, Math.min(window.innerHeight - tipRect.height - margin, top))
      setPosition({ top, left })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, side, content])

  return (
    <span
      ref={triggerRef}
      className="inline-flex"
      onMouseEnter={show}
      onMouseLeave={() => setOpen(false)}
      onFocus={show}
      onBlur={() => setOpen(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false)
      }}
    >
      {children}
      {open &&
        createPortal(
          <span
            ref={tipRef}
            id={tooltipId}
            role="tooltip"
            style={{
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              visibility: position ? 'visible' : 'hidden'
            }}
            className="pointer-events-none fixed z-[100] rounded border border-border bg-popover px-2 py-1 text-[11px] whitespace-nowrap text-popover-foreground shadow-lg"
          >
            {content}
          </span>,
          document.body
        )}
    </span>
  )
}
