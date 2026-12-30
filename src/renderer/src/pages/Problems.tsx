import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  FolderMinus,
  ListVideo,
  Loader2,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X
} from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'
import { CompletionToggle } from '@/components/ui/completion-toggle'
import { Input, Select } from '@/components/ui/input'
import {
  ActionMenu,
  ContextMenu,
  useContextMenu,
  type ActionMenuItem
} from '@/components/ui/action-menu'
import { Badge } from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { DeleteCategoryDialog } from '@/components/categories/DeleteCategoryDialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { formatDifficulty, formatPercent, formatPlatform, pluralize } from '@/lib/format'
import { CLIPBOARD_MESSAGES, copyTextWithToast } from '@/lib/clipboard'
import { solvedActionLabel } from '@/lib/context-actions'
import type { CategoryDeleteResult } from '@shared/types/category'
import {
  DIFFICULTIES,
  PROBLEM_PLATFORMS,
  type DifficultyFilter,
  type ProblemPlatform,
  type ProblemStatusFilter,
  type ProblemWithRelations
} from '@shared/types/problem'

type PendingAction =
  | { type: 'delete'; problem: ProblemWithRelations }
  | { type: 'remove'; problem: ProblemWithRelations }
  | null

export function Problems(): React.JSX.Element {
  const categories = useAppStore((state) => state.categories)
  const selectedCategoryId = useAppStore((state) => state.selectedCategoryId)
  const filters = useAppStore((state) => state.filters)
  const setFilters = useAppStore((state) => state.setFilters)
  const clearFilters = useAppStore((state) => state.clearFilters)
  const searchFocusTick = useAppStore((state) => state.searchFocusTick)
  const dataVersion = useAppStore((state) => state.dataVersion)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const selectCategory = useAppStore((state) => state.selectCategory)
  const openProblemDialog = useAppStore((state) => state.openProblemDialog)
  const openCategoryDialog = useAppStore((state) => state.openCategoryDialog)
  const openImportDialog = useAppStore((state) => state.openImportDialog)
  const openTutorialsDialog = useAppStore((state) => state.openTutorialsDialog)
  const openTutorial = useAppStore((state) => state.openTutorial)
  const addToast = useAppStore((state) => state.addToast)

  const [problems, setProblems] = useState<ProblemWithRelations[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [solvingIds, setSolvingIds] = useState<Set<string>>(() => new Set())
  const [practicingId, setPracticingId] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<PendingAction>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [deleteCategoryOpen, setDeleteCategoryOpen] = useState(false)
  const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu()

  const searchInputRef = useRef<HTMLInputElement>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const debouncedSearch = useDebouncedValue(filters.search, 250)

  const selectedCategory = categories.find((category) => category.id === selectedCategoryId) ?? null

  useEffect(() => {
    let cancelled = false
    window.api.problems
      .list({
        search: debouncedSearch.trim() || undefined,
        categoryId: selectedCategoryId ?? undefined,
        platform: filters.platform || undefined,
        difficulty: filters.difficulty || undefined,
        status: filters.status
      })
      .then((response) => {
        if (cancelled) return
        if (response.ok) {
          setProblems(response.data)
          setError(null)
        } else {
          setProblems([])
          setError(response.error.message)
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not load problems.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [
    debouncedSearch,
    selectedCategoryId,
    filters.platform,
    filters.difficulty,
    filters.status,
    dataVersion,
    reloadTick
  ])

  useEffect(() => {
    if (searchFocusTick === 0) return
    searchInputRef.current?.focus()
    searchInputRef.current?.select()
  }, [searchFocusTick])

  const openExternal = async (url: string): Promise<void> => {
    try {
      const response = await window.api.openExternalUrl(url)
      if (!response.ok) addToast(response.error.message, 'error')
    } catch {
      addToast('Could not open the link.', 'error')
    }
  }

  const copy = (text: string | null | undefined, message: string): void => {
    if (!text) return
    void copyTextWithToast(text, message, addToast)
  }

  const recordPractice = async (
    problem: ProblemWithRelations,
    openAfter: boolean
  ): Promise<void> => {
    if (practicingId) return
    setPracticingId(problem.id)
    try {
      const response = await window.api.practice.recordAttempt({
        problemId: problem.id,
        categoryId: selectedCategoryId ?? null
      })
      if (!response.ok) {
        addToast(response.error.message, 'error')
        return
      }
      addToast('Practice attempt recorded.', 'info')
      if (openAfter && problem.problemUrl) {
        await openExternal(problem.problemUrl)
      }
      await refreshCore()
    } catch {
      addToast('Could not record the practice attempt.', 'error')
    } finally {
      setPracticingId(null)
    }
  }

  const toggleSolved = async (problem: ProblemWithRelations): Promise<void> => {
    if (solvingIds.has(problem.id)) return
    setSolvingIds((previous) => new Set(previous).add(problem.id))
    try {
      const response = await window.api.problems.setSolved({
        id: problem.id,
        isSolved: !problem.isSolved
      })
      if (response.ok) {
        setProblems((previous) =>
          previous.map((item) => (item.id === problem.id ? response.data : item))
        )
        void refreshCore()
      } else {
        addToast(response.error.message, 'error')
      }
    } catch {
      addToast('Could not update completion state. The problem was not changed.', 'error')
    } finally {
      setSolvingIds((previous) => {
        const next = new Set(previous)
        next.delete(problem.id)
        return next
      })
    }
  }

  const executePendingAction = async (): Promise<void> => {
    if (!pendingAction || actionBusy) return
    setActionBusy(true)
    setActionError(null)
    try {
      if (pendingAction.type === 'delete') {
        const problem = pendingAction.problem
        const response = await window.api.problems.delete(problem.id)
        if (response.ok) {
          setProblems((previous) => previous.filter((item) => item.id !== problem.id))
          setPendingAction(null)
          addToast(`Deleted "${problem.title}" and its progress.`)
          await refreshCore()
        } else {
          setActionError(response.error.message)
        }
        return
      }
      const problem = pendingAction.problem
      if (!selectedCategoryId) return
      const response = await window.api.problems.removeFromCategory({
        problemId: problem.id,
        categoryId: selectedCategoryId
      })
      if (response.ok) {
        setProblems((previous) => previous.filter((item) => item.id !== problem.id))
        setPendingAction(null)
        addToast(`Removed "${problem.title}" from ${selectedCategory?.name ?? 'this category'}.`)
        await refreshCore()
      } else {
        setActionError(response.error.message)
      }
    } catch {
      setActionError('The operation failed. The data was not changed.')
    } finally {
      setActionBusy(false)
    }
  }

  const handleCategoryDeleted = async (result: CategoryDeleteResult): Promise<void> => {
    addToast(
      result.deletedProblems > 0
        ? `Category "${result.name}" deleted with ${pluralize(result.deletedProblems, 'problem')}.`
        : `Category "${result.name}" deleted. Problems were kept.`
    )
    setDeleteCategoryOpen(false)
    if (selectedCategoryId === result.categoryId) selectCategory(null)
    await refreshCore()
  }

  const isFiltered = Boolean(
    filters.search.trim() ||
    filters.platform ||
    filters.difficulty ||
    filters.status !== 'all' ||
    selectedCategoryId
  )
  const hasActiveFiltersWithoutCategory = Boolean(
    filters.search.trim() || filters.platform || filters.difficulty || filters.status !== 'all'
  )

  const clearAllFilters = (): void => {
    clearFilters()
    if (selectedCategoryId) selectCategory(null)
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      {selectedCategory && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {selectedCategory.progress.solved}/{selectedCategory.progress.total} solved ·{' '}
            {formatPercent(selectedCategory.progress.completionPercentage)}
          </span>
          <Button
            size="iconSm"
            variant="ghost"
            aria-label={`Rename category ${selectedCategory.name}`}
            title="Rename category"
            onClick={() => openCategoryDialog({ mode: 'edit', category: selectedCategory })}
          >
            <Pencil className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="iconSm"
            variant="ghost"
            aria-label={`Delete category ${selectedCategory.name}`}
            title="Delete category"
            onClick={() => setDeleteCategoryOpen(true)}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      )}

      <section
        aria-label="Problem filters"
        className="flex flex-col gap-2 rounded-md border border-border-subtle bg-card p-2.5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={searchInputRef}
              value={filters.search}
              onChange={(event) => setFilters({ search: event.target.value })}
              placeholder="Search problems by title... (Ctrl+F)"
              aria-label="Search problems"
              className="pr-8 pl-8"
            />
            {filters.search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setFilters({ search: '' })
                  searchInputRef.current?.focus()
                }}
                className="absolute top-1/2 right-1.5 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-hover hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <Select
            value={filters.status}
            onChange={(event) => setFilters({ status: event.target.value as ProblemStatusFilter })}
            aria-label="Filter by completion status"
            className="w-auto min-w-[122px]"
          >
            <option value="all">All states</option>
            <option value="pending">Pending</option>
            <option value="solved">Solved</option>
          </Select>
          <Select
            value={filters.platform}
            onChange={(event) =>
              setFilters({ platform: event.target.value as ProblemPlatform | '' })
            }
            aria-label="Filter by platform"
            className="w-auto min-w-[132px]"
          >
            <option value="">All platforms</option>
            {PROBLEM_PLATFORMS.map((platform) => (
              <option key={platform} value={platform}>
                {formatPlatform(platform)}
              </option>
            ))}
          </Select>
          <Select
            value={filters.difficulty}
            onChange={(event) =>
              setFilters({ difficulty: event.target.value as DifficultyFilter | '' })
            }
            aria-label="Filter by difficulty"
            className="w-auto min-w-[132px]"
          >
            <option value="">All difficulties</option>
            {DIFFICULTIES.map((difficulty) => (
              <option key={difficulty} value={difficulty}>
                {formatDifficulty(difficulty)}
              </option>
            ))}
            <option value="unknown">No difficulty</option>
          </Select>
          {hasActiveFiltersWithoutCategory && (
            <Button size="sm" variant="ghost" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span role="status" className="inline-flex items-center gap-1">
            {loading && problems.length > 0 && (
              <>
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                Refreshing...
              </>
            )}
          </span>
          <span>
            {pluralize(problems.length, 'problem')}
            {isFiltered ? ' in view' : ''}
          </span>
        </div>
      </section>

      {error && <ErrorState message={error} onRetry={() => setReloadTick((tick) => tick + 1)} />}

      {loading && problems.length === 0 && !error ? (
        <LoadingState label="Loading problems..." />
      ) : problems.length === 0 && !error ? (
        isFiltered ? (
          <EmptyState
            icon={<Search className="size-5" aria-hidden="true" />}
            title="No problems match these filters"
            description="Change the search text or filters to see more problems."
            action={
              <Button variant="secondary" onClick={clearAllFilters}>
                Clear all filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Circle className="size-5" aria-hidden="true" />}
            title="No problems yet"
            description="Create a problem with only a title, or import a YouTube playlist."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" onClick={() => openProblemDialog({ mode: 'create' })}>
                  <Plus className="size-3.5" aria-hidden="true" />
                  New problem
                </Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    openImportDialog({
                      mode: 'import',
                      destination: 'problems',
                      categoryId: selectedCategoryId,
                      requireCategory: Boolean(selectedCategoryId)
                    })
                  }
                >
                  <ListVideo className="size-3.5" aria-hidden="true" />
                  Import playlist
                </Button>
              </div>
            }
          />
        )
      ) : (
        <div className="overflow-x-auto rounded-md border border-border-subtle bg-card">
          <table className="w-full min-w-[660px] border-collapse text-left text-xs">
            <caption className="sr-only">
              Problems {selectedCategory ? `in category ${selectedCategory.name}` : 'in AlgoTrack'}
            </caption>
            <thead>
              <tr className="border-b border-border-subtle bg-toolbar text-[11px] text-muted-foreground">
                <th scope="col" className="w-10 px-2 py-2 text-center font-medium">
                  <span className="sr-only">Completion</span>
                  <CheckCircle2 className="mx-auto size-3.5" aria-hidden="true" />
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  Problem
                </th>
                <th scope="col" className="hidden w-24 px-2 py-2 font-medium sm:table-cell">
                  Difficulty
                </th>
                <th scope="col" className="hidden w-28 px-2 py-2 font-medium lg:table-cell">
                  Platform
                </th>
                <th scope="col" className="hidden w-48 px-2 py-2 font-medium xl:table-cell">
                  Categories
                </th>
                <th scope="col" className="w-20 px-2 py-2 font-medium">
                  Links
                </th>
                <th scope="col" className="w-10 px-2 py-2 text-right font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {problems.map((problem) => {
                const solving = solvingIds.has(problem.id)
                const tutorialSources = problem.sources.filter((source) => source.videoUrl)
                const tutorialSource = tutorialSources[0] ?? null
                const tutorialUrl = tutorialSource?.videoUrl ?? null
                const inSelectedCategory =
                  Boolean(selectedCategoryId) &&
                  problem.categories.some((category) => category.id === selectedCategoryId)
                const menuItems: ActionMenuItem[] = []
                if (problem.problemUrl) {
                  menuItems.push({
                    label: 'Open problem in browser',
                    icon: <ExternalLink className="size-3.5" aria-hidden="true" />,
                    onSelect: () => void openExternal(problem.problemUrl as string)
                  })
                }
                if (tutorialUrl) {
                  if (tutorialSources.length === 1) {
                    menuItems.push(
                      {
                        label: 'Watch tutorial',
                        icon: <Play className="size-3.5" aria-hidden="true" />,
                        onSelect: () =>
                          void openTutorial({
                            videoUrl: tutorialUrl,
                            videoId: tutorialSource?.youtubeVideoId,
                            title: problem.title,
                            problemId: problem.id,
                            problemTitle: problem.title,
                            playlistId: tutorialSource?.playlistId ?? null
                          })
                      },
                      {
                        label: 'Open tutorial in browser',
                        icon: <ExternalLink className="size-3.5" aria-hidden="true" />,
                        onSelect: () => void openExternal(tutorialUrl)
                      }
                    )
                  } else {
                    tutorialSources.forEach((source, index) => {
                      const suffix = ` (${source.youtubeVideoId ?? index + 1})`
                      menuItems.push(
                        {
                          label: `Watch tutorial${suffix}`,
                          icon: <Play className="size-3.5" aria-hidden="true" />,
                          onSelect: () =>
                            void openTutorial({
                              videoUrl: source.videoUrl,
                              videoId: source.youtubeVideoId,
                              title: problem.title,
                              problemId: problem.id,
                              problemTitle: problem.title,
                              playlistId: source.playlistId
                            })
                        },
                        {
                          label: `Open tutorial in browser${suffix}`,
                          icon: <ExternalLink className="size-3.5" aria-hidden="true" />,
                          onSelect: () => source.videoUrl && void openExternal(source.videoUrl)
                        }
                      )
                    })
                  }
                }
                menuItems.push(
                  {
                    label: solvedActionLabel(problem.isSolved),
                    icon: <CheckCircle2 className="size-3.5" aria-hidden="true" />,
                    onSelect: () => void toggleSolved(problem)
                  },
                  {
                    label: 'Practice & open',
                    icon: <Play className="size-3.5" aria-hidden="true" />,
                    onSelect: () => void recordPractice(problem, true),
                    disabled: !problem.problemUrl
                  },
                  {
                    label: 'Mark as current',
                    icon: <Play className="size-3.5" aria-hidden="true" />,
                    onSelect: () => void recordPractice(problem, false)
                  },
                  {
                    label: 'Copy problem title',
                    icon: <Copy className="size-3.5" aria-hidden="true" />,
                    onSelect: () => copy(problem.title, CLIPBOARD_MESSAGES.problemTitle)
                  }
                )
                if (problem.problemUrl) {
                  menuItems.push({
                    label: 'Copy problem URL',
                    icon: <Copy className="size-3.5" aria-hidden="true" />,
                    onSelect: () => copy(problem.problemUrl, CLIPBOARD_MESSAGES.problemUrl)
                  })
                }
                if (tutorialUrl) {
                  if (tutorialSources.length === 1) {
                    menuItems.push({
                      label: 'Copy tutorial URL',
                      icon: <Copy className="size-3.5" aria-hidden="true" />,
                      onSelect: () => copy(tutorialUrl, CLIPBOARD_MESSAGES.tutorialUrl)
                    })
                  } else {
                    tutorialSources.forEach((source, index) => {
                      menuItems.push({
                        label: `Copy tutorial URL (${source.youtubeVideoId ?? index + 1})`,
                        icon: <Copy className="size-3.5" aria-hidden="true" />,
                        onSelect: () => copy(source.videoUrl, CLIPBOARD_MESSAGES.tutorialUrl)
                      })
                    })
                  }
                }
                menuItems.push(
                  {
                    label: 'Edit problem',
                    icon: <Pencil className="size-3.5" aria-hidden="true" />,
                    onSelect: () => openProblemDialog({ mode: 'edit', problem }),
                    divider: true
                  },
                  {
                    label: 'Manage categories',
                    icon: <ListVideo className="size-3.5" aria-hidden="true" />,
                    onSelect: () => openProblemDialog({ mode: 'edit', problem })
                  },
                  {
                    label: 'Manage tutorial sources',
                    icon: <ListVideo className="size-3.5" aria-hidden="true" />,
                    onSelect: () => openTutorialsDialog(problem)
                  }
                )
                if (inSelectedCategory) {
                  menuItems.push({
                    label: 'Remove from category',
                    icon: <FolderMinus className="size-3.5" aria-hidden="true" />,
                    onSelect: () => {
                      setActionError(null)
                      setPendingAction({ type: 'remove', problem })
                    }
                  })
                }
                menuItems.push({
                  label: 'Delete problem',
                  icon: <Trash2 className="size-3.5" aria-hidden="true" />,
                  danger: true,
                  divider: true,
                  onSelect: () => {
                    setActionError(null)
                    setPendingAction({ type: 'delete', problem })
                  }
                })
                return (
                  <tr
                    key={problem.id}
                    onContextMenu={(event) =>
                      openContextMenu(event, menuItems, `Actions for ${problem.title}`)
                    }
                    className="border-b border-border-subtle last:border-b-0 hover:bg-row-hover"
                  >
                    <td className="px-2 py-1.5 text-center align-middle">
                      <CompletionToggle
                        checked={problem.isSolved}
                        busy={solving}
                        label={
                          problem.isSolved
                            ? `Mark ${problem.title} as pending`
                            : `Mark ${problem.title} as solved`
                        }
                        onChange={() => void toggleSolved(problem)}
                      />
                    </td>
                    <td className="max-w-0 px-2 py-1.5 align-middle">
                      <div className="flex min-w-0 flex-col">
                        <button
                          type="button"
                          onClick={() => openProblemDialog({ mode: 'edit', problem })}
                          className="block max-w-full cursor-pointer truncate text-left text-[13px] font-medium text-foreground hover:underline"
                          title={problem.title}
                        >
                          {problem.title}
                        </button>
                        <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                          {problem.isSolved && (
                            <span className="inline-flex items-center gap-0.5">
                              <CheckCircle2 className="size-3" aria-hidden="true" />
                              Solved
                            </span>
                          )}
                          {problem.platformProblemId && (
                            <span className="truncate font-mono text-[10px]">
                              ID {problem.platformProblemId}
                            </span>
                          )}
                          {problem.categories.length > 0 && (
                            <span className="truncate xl:hidden">
                              {problem.categories.map((category) => category.name).join(', ')}
                            </span>
                          )}
                        </span>
                      </div>
                    </td>
                    <td className="hidden px-2 py-1.5 align-middle sm:table-cell">
                      {problem.difficulty ? (
                        <Badge tone="outline">{formatDifficulty(problem.difficulty)}</Badge>
                      ) : (
                        <span className="text-[11px] text-subtle-foreground">—</span>
                      )}
                    </td>
                    <td className="hidden px-2 py-1.5 align-middle text-[11px] text-muted-foreground lg:table-cell">
                      {formatPlatform(problem.platform)}
                    </td>
                    <td className="hidden px-2 py-1.5 align-middle xl:table-cell">
                      {problem.categories.length === 0 ? (
                        <span className="text-[11px] text-subtle-foreground">Uncategorized</span>
                      ) : (
                        <span className="flex flex-wrap items-center gap-1">
                          {problem.categories.slice(0, 2).map((category) => (
                            <Badge
                              key={category.id}
                              tone="muted"
                              className="max-w-[110px] truncate"
                            >
                              {category.name}
                            </Badge>
                          ))}
                          {problem.categories.length > 2 && (
                            <span
                              className="text-[10px] text-muted-foreground"
                              title={problem.categories.map((category) => category.name).join(', ')}
                            >
                              +{problem.categories.length - 2}
                            </span>
                          )}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 align-middle">
                      <span className="flex items-center gap-0.5">
                        {problem.problemUrl && (
                          <Button
                            size="iconSm"
                            variant="ghost"
                            aria-label={`Open coding problem link for ${problem.title}`}
                            title="Open coding problem link"
                            onClick={() => void openExternal(problem.problemUrl as string)}
                          >
                            <ExternalLink className="size-3.5" aria-hidden="true" />
                          </Button>
                        )}
                        {tutorialUrl && (
                          <Button
                            size="iconSm"
                            variant="ghost"
                            aria-label={`Open tutorial for ${problem.title}`}
                            title="Open tutorial"
                            onClick={() =>
                              void openTutorial({
                                videoUrl: tutorialUrl,
                                videoId: tutorialSource?.youtubeVideoId,
                                title: problem.title,
                                problemId: problem.id,
                                problemTitle: problem.title,
                                playlistId: tutorialSource?.playlistId ?? null
                              })
                            }
                          >
                            <ListVideo className="size-3.5" aria-hidden="true" />
                          </Button>
                        )}
                        {!problem.problemUrl && !tutorialUrl && (
                          <span className="text-[11px] text-subtle-foreground">—</span>
                        )}
                        {tutorialUrl && problem.sources.length > 1 && (
                          <span className="text-[10px] text-muted-foreground">
                            +{problem.sources.length - 1}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-right align-middle">
                      <ActionMenu items={menuItems} triggerLabel={`Actions for ${problem.title}`} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {pendingAction && (
        <ConfirmDialog
          title={pendingAction.type === 'delete' ? 'Delete problem' : 'Remove from category'}
          confirmLabel={pendingAction.type === 'delete' ? 'Delete problem' : 'Remove from category'}
          tone="danger"
          busy={actionBusy}
          error={actionError}
          onCancel={() => {
            if (actionBusy) return
            setPendingAction(null)
            setActionError(null)
          }}
          onConfirm={() => void executePendingAction()}
        >
          {pendingAction.type === 'delete' ? (
            <>
              <p>
                Delete{' '}
                <span className="font-medium text-foreground">
                  &ldquo;{pendingAction.problem.title}&rdquo;
                </span>{' '}
                from all categories?
              </p>
              <p>
                This removes the problem, its category links, tutorial links, and completion
                progress. This cannot be undone.
              </p>
            </>
          ) : (
            <>
              <p>
                Remove{' '}
                <span className="font-medium text-foreground">
                  &ldquo;{pendingAction.problem.title}&rdquo;
                </span>{' '}
                from <span className="font-medium text-foreground">{selectedCategory?.name}</span>?
              </p>
              <p>
                The problem stays in other categories and keeps its completion progress. Only this
                category link is removed.
              </p>
            </>
          )}
        </ConfirmDialog>
      )}

      {deleteCategoryOpen && selectedCategory && (
        <DeleteCategoryDialog
          category={selectedCategory}
          onClose={() => setDeleteCategoryOpen(false)}
          onDeleted={(result) => void handleCategoryDeleted(result)}
        />
      )}
      <ContextMenu state={contextMenu} onClose={closeContextMenu} />
    </div>
  )
}
