import { AlertCircle, Info, X } from 'lucide-react'
import { useAppStore } from '@/store/app'
import { cn } from '@/lib/utils'

export function Toasts(): React.JSX.Element | null {
  const toasts = useAppStore((state) => state.toasts)
  const dismissToast = useAppStore((state) => state.dismissToast)
  if (toasts.length === 0) return null

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-3 bottom-9 z-[80] flex w-[min(360px,80vw)] flex-col gap-1.5"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'pointer-events-auto flex items-start gap-2 rounded-md border px-2.5 py-2 text-xs shadow-xl',
            toast.tone === 'error'
              ? 'border-destructive bg-card text-foreground'
              : 'border-border bg-popover text-popover-foreground'
          )}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="min-w-0 flex-1 break-words">{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => dismissToast(toast.id)}
            className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-hover hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )
}
