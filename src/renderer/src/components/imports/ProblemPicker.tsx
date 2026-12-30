import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2, Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { formatDifficulty, formatPlatform } from '@/lib/format'
import type { ProblemWithRelations } from '@shared/types/problem'
import { cn } from '@/lib/utils'

const EMPTY_RESULTS: ProblemWithRelations[] = []

interface PickerResult {
  key: string
  items: ProblemWithRelations[]
  error: string | null
}

export function ProblemPicker({
  selectedId,
  onSelect,
  label = 'Search existing local problems'
}: {
  selectedId?: string
  onSelect: (problem: ProblemWithRelations) => void
  label?: string
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<PickerResult | null>(null)
  const [retryTick, setRetryTick] = useState(0)
  const debounced = useDebouncedValue(query, 220)
  const search = debounced.trim()
  const requestKey = `${search}::${retryTick}`

  useEffect(() => {
    let stale = false
    window.api.problems
      .list({ search: search || undefined })
      .then((response) => {
        if (stale) return
        if (response.ok) {
          setResult({ key: requestKey, items: response.data.slice(0, 12), error: null })
        } else {
          setResult({ key: requestKey, items: [], error: response.error.message })
        }
      })
      .catch(() => {
        if (!stale) {
          setResult({ key: requestKey, items: [], error: 'Could not search local problems.' })
        }
      })
    return () => {
      stale = true
    }
  }, [search, requestKey])

  const current = result?.key === requestKey ? result : null
  const loading = current === null
  const error = current?.error ?? null
  const results = current?.items ?? EMPTY_RESULTS

  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-border-subtle bg-input p-2">
      <div className="flex items-center gap-1.5">
        <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search local problems by title..."
          aria-label={label}
          className="h-7 flex-1 text-xs"
          autoFocus
        />
      </div>
      {loading ? (
        <p
          role="status"
          className="flex items-center gap-1.5 px-1 py-1 text-[11px] text-muted-foreground"
        >
          <Loader2 className="size-3 animate-spin" aria-hidden="true" />
          Searching local problems...
        </p>
      ) : error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 px-1 py-1 text-[11px] text-foreground"
        >
          <span>{error}</span>
          <button
            type="button"
            className="cursor-pointer underline"
            onClick={() => setRetryTick((tick) => tick + 1)}
          >
            Retry
          </button>
        </div>
      ) : results.length === 0 ? (
        <p className="px-1 py-1 text-[11px] text-muted-foreground">
          {query.trim()
            ? 'No local problems match this search.'
            : 'No local problems yet. Create a new problem instead.'}
        </p>
      ) : (
        <ul
          className="flex max-h-44 flex-col gap-0.5 overflow-y-auto"
          aria-label="Local problem results"
        >
          {results.map((problem) => {
            const selected = problem.id === selectedId
            return (
              <li key={problem.id}>
                <button
                  type="button"
                  onClick={() => onSelect(problem)}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs transition-colors',
                    selected ? 'bg-selected text-foreground' : 'hover:bg-hover'
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-foreground">
                      {problem.title}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      {formatPlatform(problem.platform)} · {formatDifficulty(problem.difficulty)} ·{' '}
                      {problem.isSolved ? 'Solved' : 'Pending'}
                    </span>
                  </span>
                  {selected && <CheckCircle2 className="size-3.5 shrink-0" aria-label="Selected" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {!loading && !error && results.length > 0 && (
        <p className="px-1 text-[10px] text-subtle-foreground">
          Showing up to 12 results. Type to narrow the search.
        </p>
      )}
    </div>
  )
}
