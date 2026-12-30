import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MoreHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface ActionMenuItem {
  label: string
  icon?: ReactNode
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
  /** Render a divider above this item to separate destructive actions. */
  divider?: boolean
}

interface MenuPosition {
  top: number
  left: number
}

const MENU_WIDTH = 208
const VIEWPORT_MARGIN = 8

function focusableItems(menu: HTMLDivElement | null): HTMLButtonElement[] {
  return Array.from(
    menu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []
  )
}

function MenuPanel({
  items,
  position,
  label,
  onClose,
  restoreFocus
}: {
  items: ActionMenuItem[]
  position: MenuPosition
  label: string
  onClose: (restoreFocus?: boolean) => void
  restoreFocus: () => void
}): React.JSX.Element {
  const menuRef = useRef<HTMLDivElement>(null)
  const [adjusted, setAdjusted] = useState<MenuPosition | null>(null)

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const rect = menu.getBoundingClientRect()
    const maxLeft = window.innerWidth - rect.width - VIEWPORT_MARGIN
    const maxTop = window.innerHeight - rect.height - VIEWPORT_MARGIN
    setAdjusted({
      left: Math.max(VIEWPORT_MARGIN, Math.min(maxLeft, position.left)),
      top: Math.max(VIEWPORT_MARGIN, Math.min(maxTop, position.top))
    })
    focusableItems(menu)[0]?.focus()
  }, [position.left, position.top])

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      if (menuRef.current?.contains(event.target as Node)) return
      onClose(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose(true)
      }
    }
    const onViewportChange = (): void => onClose(false)
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', onViewportChange)
    window.addEventListener('resize', onViewportChange)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('blur', onViewportChange)
      window.removeEventListener('resize', onViewportChange)
    }
  }, [onClose])

  const onMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Tab') {
      event.preventDefault()
      onClose(true)
      return
    }
    if (
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return
    }
    event.preventDefault()
    const buttons = focusableItems(menuRef.current)
    if (buttons.length === 0) return
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    let next: HTMLButtonElement | undefined
    if (event.key === 'Home') next = buttons[0]
    else if (event.key === 'End') next = buttons[buttons.length - 1]
    else if (event.key === 'ArrowDown') next = buttons[(index + 1) % buttons.length]
    else next = buttons[(index - 1 + buttons.length) % buttons.length]
    next?.focus()
  }

  const style = adjusted ?? position

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      onKeyDown={onMenuKeyDown}
      onContextMenu={(event) => event.preventDefault()}
      style={{ top: style.top, left: style.left, width: MENU_WIDTH }}
      className="fixed z-[80] rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-xl"
    >
      {items.map((item) => (
        <div key={item.label}>
          {item.divider && <div className="my-1 h-px bg-border-subtle" aria-hidden="true" />}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              onClose(false)
              restoreFocus()
              item.onSelect()
            }}
            className={cn(
              'flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-45',
              item.danger
                ? 'text-foreground hover:bg-destructive'
                : 'text-popover-foreground hover:bg-hover'
            )}
          >
            {item.icon && <span className="shrink-0">{item.icon}</span>}
            <span className="truncate">{item.label}</span>
          </button>
        </div>
      ))}
    </div>,
    document.body
  )
}

export function ActionMenu({
  items,
  triggerLabel = 'More actions',
  triggerClassName,
  align = 'right'
}: {
  items: ActionMenuItem[]
  triggerLabel?: string
  triggerClassName?: string
  align?: 'left' | 'right'
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<MenuPosition>({ top: 0, left: 0 })
  const triggerRef = useRef<HTMLButtonElement>(null)

  const restoreFocus = useCallback(() => triggerRef.current?.focus(), [])

  const close = useCallback(
    (returnFocus = false) => {
      setOpen(false)
      if (returnFocus) restoreFocus()
    },
    [restoreFocus]
  )

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const estimatedHeight = items.length * 32 + 12
    const left =
      align === 'right'
        ? Math.max(VIEWPORT_MARGIN, rect.right - MENU_WIDTH)
        : Math.min(window.innerWidth - MENU_WIDTH - VIEWPORT_MARGIN, rect.left)
    const spaceBelow = window.innerHeight - rect.bottom
    const top =
      spaceBelow < estimatedHeight && rect.top > estimatedHeight
        ? rect.top - estimatedHeight - 4
        : rect.bottom + 4
    setPosition({ top: Math.max(VIEWPORT_MARGIN, top), left })
  }, [align, items.length])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          if (open) close()
          else {
            updatePosition()
            setOpen(true)
          }
        }}
        className={cn(
          'inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground',
          triggerClassName
        )}
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </button>
      {open && (
        <MenuPanel
          items={items}
          position={position}
          label={triggerLabel}
          onClose={close}
          restoreFocus={restoreFocus}
        />
      )}
    </>
  )
}

export interface ContextMenuState {
  x: number
  y: number
  items: ActionMenuItem[]
  label: string
}

/**
 * Shared right-click menu state. Editable fields are ignored so the native
 * cut/copy/paste menu from the main process handles text inputs.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useContextMenu(): {
  contextMenu: ContextMenuState | null
  openContextMenu: (
    event: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    items: ActionMenuItem[],
    label: string
  ) => void
  closeContextMenu: () => void
} {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  const openContextMenu = useCallback(
    (
      event: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
      items: ActionMenuItem[],
      label: string
    ) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (items.length === 0) return
      event.preventDefault()
      event.stopPropagation()
      returnFocusRef.current = event.currentTarget
      const native = event as React.MouseEvent<HTMLElement>
      const hasPointer =
        typeof native.clientX === 'number' && (native.clientX !== 0 || native.clientY !== 0)
      let x = native.clientX
      let y = native.clientY
      if (!hasPointer) {
        const rect = event.currentTarget.getBoundingClientRect()
        x = rect.left + 8
        y = rect.bottom
      }
      setContextMenu({ x, y, items, label })
    },
    []
  )

  const closeContextMenu = useCallback(() => {
    setContextMenu(null)
    returnFocusRef.current?.focus?.()
  }, [])

  return {
    contextMenu,
    openContextMenu,
    closeContextMenu
  }
}

export function ContextMenu({
  state,
  onClose
}: {
  state: ContextMenuState | null
  onClose: () => void
}): React.JSX.Element | null {
  if (!state) return null
  return (
    <MenuPanel
      items={state.items}
      position={{ top: state.y, left: state.x }}
      label={state.label}
      onClose={() => onClose()}
      restoreFocus={() => undefined}
    />
  )
}
