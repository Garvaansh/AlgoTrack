import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | 'preview'

const sizeClasses: Record<DialogSize, string> = {
  sm: 'w-[min(420px,94vw)]',
  md: 'w-[min(560px,94vw)]',
  lg: 'w-[min(760px,94vw)]',
  xl: 'w-[min(980px,95vw)]',
  preview: 'h-[min(920px,94vh)] w-[min(1440px,97vw)]'
}

export interface DialogProps {
  title: string
  description?: string
  onClose?: () => void
  size?: DialogSize
  children: ReactNode
  footer?: ReactNode
  bodyClassName?: string
  className?: string
  hideHeader?: boolean
}

export function Dialog({
  title,
  description,
  onClose,
  size = 'md',
  children,
  footer,
  bodyClassName,
  className,
  hideHeader = false
}: DialogProps): React.JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    if (!panel) return
    const timer = window.setTimeout(() => {
      if (!panel.contains(document.activeElement)) {
        const first = panel.querySelector<HTMLElement>(FOCUSABLE)
        ;(first ?? panel).focus()
      }
    }, 0)

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        if (onCloseRef.current) {
          event.stopPropagation()
          onCloseRef.current()
        }
        return
      }
      if (event.key !== 'Tab') return
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => element.getClientRects().length > 0
      )
      if (focusable.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || active === panel || !panel.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || !panel.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('keydown', onKeyDown, true)
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) {
        previous.focus()
      }
    }
  }, [])

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/75 p-3"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && onClose) onClose()
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={hideHeader ? title : undefined}
        aria-labelledby={hideHeader ? undefined : titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          'flex max-h-[94vh] flex-col overflow-hidden rounded-lg border border-border bg-elevated text-card-foreground shadow-2xl outline-none',
          sizeClasses[size],
          className
        )}
      >
        {!hideHeader && (
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border-subtle px-4 py-3">
            <div className="min-w-0">
              <h2 id={titleId} className="truncate text-sm font-semibold">
                {title}
              </h2>
              {description && (
                <p id={descriptionId} className="mt-0.5 text-xs text-muted-foreground">
                  {description}
                </p>
              )}
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            )}
          </header>
        )}
        <div className={cn('min-h-0 flex-1 overflow-y-auto px-4 py-3', bodyClassName)}>
          {children}
        </div>
        {footer && (
          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border-subtle px-4 py-2.5">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body
  )
}
