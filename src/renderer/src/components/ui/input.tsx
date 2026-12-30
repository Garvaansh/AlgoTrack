import {
  forwardRef,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes
} from 'react'
import { cn } from '@/lib/utils'

const fieldBase =
  'w-full rounded-md border border-border bg-input px-2.5 text-[13px] text-foreground transition-colors ' +
  'placeholder:text-subtle-foreground hover:border-primary focus-visible:border-ring ' +
  'disabled:cursor-not-allowed disabled:opacity-55 aria-invalid:border-ring'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(fieldBase, 'h-8', className)} {...props} />
  }
)

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, rows = 3, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={cn(fieldBase, 'min-h-16 py-1.5', className)}
      {...props}
    />
  )
})

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...props }, ref) {
    return (
      <select ref={ref} className={cn(fieldBase, 'h-8 cursor-pointer pr-7', className)} {...props}>
        {children}
      </select>
    )
  }
)

export const Checkbox = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Checkbox({ className, type = 'checkbox', ...props }, ref) {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          'size-4 shrink-0 cursor-pointer rounded-sm border border-border bg-input accent-[var(--palette-primary)] disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        {...props}
      />
    )
  }
)

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className
}: {
  label: string
  htmlFor?: string
  hint?: string
  error?: string | null
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-[11px] text-subtle-foreground">{hint}</p>}
      {error && (
        <p role="alert" className="text-[11px] text-foreground">
          {error}
        </p>
      )}
    </div>
  )
}
