import { Check, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Circular completion control with checkbox semantics.
 * Uses the existing completion mutation through the caller's onChange handler.
 */
export function CompletionToggle({
  checked,
  busy = false,
  label,
  onChange
}: {
  checked: boolean
  busy?: boolean
  label: string
  onChange: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={busy}
      onClick={onChange}
      className={cn(
        'inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors duration-150',
        'disabled:cursor-not-allowed disabled:opacity-60',
        checked
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border bg-transparent text-transparent hover:border-primary hover:bg-hover'
      )}
    >
      {busy ? (
        <Loader2 className="size-3 animate-spin text-foreground" aria-hidden="true" />
      ) : (
        <Check
          className={cn(
            'size-3 transition-transform duration-150',
            checked ? 'scale-100' : 'scale-50'
          )}
          strokeWidth={3}
          aria-hidden="true"
        />
      )}
    </button>
  )
}
