import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
type ButtonSize = 'sm' | 'md' | 'icon' | 'iconSm'

const variants: Record<ButtonVariant, string> = {
  primary:
    'border border-transparent bg-primary text-primary-foreground hover:bg-primary-hover disabled:hover:bg-primary',
  secondary:
    'border border-border bg-secondary text-secondary-foreground hover:bg-secondary-hover disabled:hover:bg-secondary',
  ghost:
    'border border-transparent text-muted-foreground hover:bg-hover hover:text-foreground disabled:hover:bg-transparent',
  danger:
    'border border-transparent bg-destructive text-destructive-foreground hover:bg-destructive-hover disabled:hover:bg-destructive',
  outline:
    'border border-border bg-transparent text-foreground hover:bg-hover disabled:hover:bg-transparent'
}

const sizes: Record<ButtonSize, string> = {
  sm: 'h-7 gap-1.5 px-2.5 text-xs',
  md: 'h-8 gap-2 px-3 text-[13px]',
  icon: 'h-8 w-8',
  iconSm: 'h-7 w-7'
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'secondary', size = 'md', type = 'button', ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md font-medium whitespace-nowrap transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  )
})
