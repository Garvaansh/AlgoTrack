import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Layers, Plus, Search } from 'lucide-react'
import { useAppStore } from '@/store/app'
import { ProgressBar } from '@/components/ui/primitives'
import { cn } from '@/lib/utils'

export function CategoryCombobox(): React.JSX.Element {
  const categories = useAppStore((state) => state.categories)
  const stats = useAppStore((state) => state.stats)
  const selectedCategoryId = useAppStore((state) => state.selectedCategoryId)
  const selectCategory = useAppStore((state) => state.selectCategory)
  const openCategoryDialog = useAppStore((state) => state.openCategoryDialog)

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const listId = useId()

  const selected = categories.find((category) => category.id === selectedCategoryId) ?? null

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    if (!trimmed) return categories
    return categories.filter((category) => category.name.toLowerCase().includes(trimmed))
  }, [categories, query])

  const options = useMemo(
    () => [
      { id: null as string | null, label: 'All Problems' },
      ...filtered.map((category) => ({ id: category.id, label: category.name }))
    ],
    [filtered]
  )

  const close = (restoreFocus = false): void => {
    setOpen(false)
    setQuery('')
    if (restoreFocus) triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [open])

  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>('[data-active="true"]')
    active?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const choose = (categoryId: string | null): void => {
    close(true)
    selectCategory(categoryId)
  }

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => Math.min(options.length - 1, index + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => Math.max(0, index - 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const option = options[activeIndex]
      if (option) choose(option.id)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close(true)
    }
  }

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Category: ${selected ? selected.name : 'All Problems'}. Change category`}
        onClick={() => {
          if (open) close()
          else {
            setActiveIndex(0)
            setOpen(true)
          }
        }}
        className="flex h-8 max-w-[min(300px,38vw)] min-w-0 cursor-pointer items-center gap-2 rounded-md border border-border bg-input px-2.5 text-left text-[13px] transition-colors hover:border-primary"
      >
        <Layers className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="truncate font-medium text-foreground">
          {selected ? selected.name : 'All Problems'}
        </span>
        {selected && (
          <span className="shrink-0 text-[11px] text-muted-foreground">
            {selected.progress.solved}/{selected.progress.total}
          </span>
        )}
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute top-full left-0 z-40 mt-1 w-[min(320px,84vw)] overflow-hidden rounded-md border border-border bg-popover shadow-2xl">
          <div className="flex items-center gap-1.5 border-b border-border-subtle px-2 py-1.5">
            <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              ref={inputRef}
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={
                options[activeIndex] ? `${listId}-option-${activeIndex}` : undefined
              }
              aria-label="Search categories"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setActiveIndex(0)
              }}
              onKeyDown={onInputKeyDown}
              placeholder="Search categories..."
              className="h-6 w-full bg-transparent text-[13px] text-foreground outline-none placeholder:text-subtle-foreground"
            />
          </div>
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label="Categories"
            className="max-h-72 overflow-y-auto p-1"
          >
            {options.map((option, index) => {
              const category = option.id ? categories.find((item) => item.id === option.id) : null
              const isSelected =
                option.id === null ? selectedCategoryId === null : option.id === selectedCategoryId
              return (
                <button
                  key={option.id ?? 'all'}
                  id={`${listId}-option-${index}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-active={index === activeIndex}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(option.id)}
                  className={cn(
                    'flex w-full cursor-pointer flex-col gap-1 rounded-sm px-2 py-1.5 text-left text-xs transition-colors',
                    index === activeIndex ? 'bg-hover' : 'bg-transparent'
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                      {option.label}
                    </span>
                    {category && (
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {category.progress.solved}/{category.progress.total} ·{' '}
                        {category.progress.completionPercentage}%
                      </span>
                    )}
                    {option.id === null && stats && (
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {stats.solved}/{stats.total} · {stats.completionPercentage}%
                      </span>
                    )}
                    {isSelected && (
                      <Check className="size-3.5 shrink-0 text-foreground" aria-hidden="true" />
                    )}
                  </span>
                  {category && (
                    <ProgressBar
                      value={category.progress.completionPercentage}
                      label={`${category.name} completion`}
                      size="sm"
                    />
                  )}
                </button>
              )
            })}
            {filtered.length === 0 && (
              <p className="px-2 py-2 text-xs text-muted-foreground">
                No categories match &ldquo;{query.trim()}&rdquo;.
              </p>
            )}
          </div>
          <div className="border-t border-border-subtle p-1">
            <button
              type="button"
              onClick={() => {
                close()
                openCategoryDialog({ mode: 'create', selectOnCreate: true })
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-foreground hover:bg-hover"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              Create category
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
