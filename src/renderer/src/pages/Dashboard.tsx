import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  ListChecks,
  ListVideo,
  Loader2,
  Play,
  Plus
} from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'
import { ProgressBar } from '@/components/ui/primitives'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States'
import { formatDifficulty } from '@/lib/format'
import { RelativeTime } from '@/components/common/RelativeTime'
import { useCategoryActions } from '@/hooks/useCategoryActions'
import type { ProblemWithRelations } from '@shared/types/problem'
import type { PracticeResume } from '@shared/types/practice'

export function Dashboard(): React.JSX.Element {
  const stats = useAppStore((state) => state.stats)
  const statsLoading = useAppStore((state) => state.statsLoading)
  const statsError = useAppStore((state) => state.statsError)
  const categories = useAppStore((state) => state.categories)
  const categoriesLoading = useAppStore((state) => state.categoriesLoading)
  const categoriesError = useAppStore((state) => state.categoriesError)
  const selectedCategoryId = useAppStore((state) => state.selectedCategoryId)
  const dataVersion = useAppStore((state) => state.dataVersion)
  const refreshStats = useAppStore((state) => state.refreshStats)
  const refreshCategories = useAppStore((state) => state.refreshCategories)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const selectCategory = useAppStore((state) => state.selectCategory)
  const openProblemDialog = useAppStore((state) => state.openProblemDialog)
  const openImportDialog = useAppStore((state) => state.openImportDialog)
  const openCategoryDialog = useAppStore((state) => state.openCategoryDialog)
  const openTutorial = useAppStore((state) => state.openTutorial)
  const addToast = useAppStore((state) => state.addToast)

  const [resume, setResume] = useState<PracticeResume | null>(null)
  const [problems, setProblems] = useState<ProblemWithRelations[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyPractice, setBusyPractice] = useState<'resume' | 'next' | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const { openCategoryMenu, categoryMenuElement } = useCategoryActions()

  useEffect(() => {
    let cancelled = false
    Promise.all([window.api.practice.getResume(), window.api.problems.list({})])
      .then(([resumeResponse, problemsResponse]) => {
        if (cancelled) return
        if (!resumeResponse.ok) {
          setError(resumeResponse.error.message)
          return
        }
        if (!problemsResponse.ok) {
          setError(problemsResponse.error.message)
          return
        }
        setResume(resumeResponse.data)
        setProblems(problemsResponse.data)
        setError(null)
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the dashboard data.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [dataVersion, reloadTick])

  const openExternal = async (url: string): Promise<void> => {
    try {
      const response = await window.api.openExternalUrl(url)
      if (!response.ok) addToast(response.error.message, 'error')
    } catch {
      addToast('Could not open the link.', 'error')
    }
  }

  const practiceProblem = async (
    problem: ProblemWithRelations,
    categoryId: string | null,
    slot: 'resume' | 'next',
    openAfter: boolean
  ): Promise<void> => {
    if (busyPractice) return
    setBusyPractice(slot)
    try {
      const response = await window.api.practice.recordAttempt({
        problemId: problem.id,
        categoryId
      })
      if (!response.ok) {
        addToast(response.error.message, 'error')
        return
      }
      if (openAfter && problem.problemUrl) {
        await openExternal(problem.problemUrl)
      }
      await refreshCore()
    } catch {
      addToast('Could not record the practice attempt.', 'error')
    } finally {
      setBusyPractice(null)
    }
  }

  const recency = (iso: string | null): number => (iso ? new Date(iso).getTime() : 0)
  const recentlyAttempted = [...problems]
    .filter((problem) => problem.lastAttemptedAt)
    .sort((a, b) => recency(b.lastAttemptedAt) - recency(a.lastAttemptedAt))
    .slice(0, 5)
  const recentlySolved = [...problems]
    .filter((problem) => problem.isSolved && problem.solvedAt)
    .sort((a, b) => recency(b.solvedAt) - recency(a.solvedAt))
    .slice(0, 5)

  const lastAttempted = resume?.lastAttempted ?? null
  const nextPending = resume?.nextPending ?? null
  const lastTutorialSource = lastAttempted?.sources.find((source) => source.videoUrl) ?? null
  const nextTutorialSource = nextPending?.sources.find((source) => source.videoUrl) ?? null
  const lastTutorialUrl = lastTutorialSource?.videoUrl ?? null
  const nextTutorialUrl = nextTutorialSource?.videoUrl ?? null

  if (error) {
    return (
      <div className="p-4">
        <ErrorState message={error} onRetry={() => setReloadTick((tick) => tick + 1)} />
      </div>
    )
  }

  if (statsError) {
    return (
      <div className="p-4">
        <ErrorState message={statsError} onRetry={() => void refreshStats()} />
      </div>
    )
  }

  if (!stats) {
    return (
      <div className="p-4">
        <LoadingState label={statsLoading ? 'Loading dashboard...' : 'No progress data.'} />
      </div>
    )
  }

  if (stats.total === 0) {
    return (
      <div className="p-4">
        <h1 className="sr-only">Dashboard</h1>
        <EmptyState
          icon={<ListChecks className="size-5" aria-hidden="true" />}
          title="No problems yet"
          description="Add a problem or import a YouTube playlist to start tracking practice."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => openProblemDialog({ mode: 'create' })}>
                <Plus className="size-3.5" aria-hidden="true" />
                Add problem
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  openImportDialog({
                    mode: 'import',
                    destination: 'problems',
                    categoryId: selectedCategoryId,
                    requireCategory: false
                  })
                }
              >
                <ListVideo className="size-3.5" aria-hidden="true" />
                Import playlist
              </Button>
            </div>
          }
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <h1 className="sr-only">Dashboard</h1>

      <section
        aria-label="Overall progress"
        className="rounded-md border border-border-subtle bg-card px-4 py-3"
      >
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          <div>
            <dt className="text-[11px] text-muted-foreground">Problems</dt>
            <dd className="mt-0.5 font-mono text-lg font-semibold text-foreground tabular-nums">
              {stats.total}
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <CheckCircle2 className="size-3" aria-hidden="true" />
              Solved
            </dt>
            <dd className="mt-0.5 font-mono text-lg font-semibold text-foreground tabular-nums">
              {stats.solved}
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <Circle className="size-3" aria-hidden="true" />
              Pending
            </dt>
            <dd className="mt-0.5 font-mono text-lg font-semibold text-foreground tabular-nums">
              {stats.pending}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted-foreground">Completion</dt>
            <dd className="mt-0.5 font-mono text-lg font-semibold text-foreground tabular-nums">
              {stats.completionPercentage}%
            </dd>
          </div>
        </dl>
        <ProgressBar
          value={stats.completionPercentage}
          label="Overall completion"
          size="sm"
          className="mt-2.5"
        />
      </section>

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section
          aria-label="Resume practice"
          className="flex min-w-0 flex-col gap-2 rounded-md border border-border-subtle bg-card p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[13px] font-semibold">
              <Play className="size-3.5" aria-hidden="true" />
              Resume practice
            </h2>
            {lastAttempted && (
              <span className="text-[11px] text-muted-foreground">
                Last attempt <RelativeTime iso={lastAttempted.lastAttemptedAt} />
              </span>
            )}
          </div>

          {loading && !resume ? (
            <LoadingState label="Loading practice context..." />
          ) : !resume ? (
            <p className="text-xs text-muted-foreground">Practice context is unavailable.</p>
          ) : lastAttempted ? (
            <div className="flex flex-col gap-2">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-foreground">
                  {lastAttempted.title}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                  {resume.category && <span>{resume.category.name}</span>}
                  <span>{formatDifficulty(lastAttempted.difficulty)}</span>
                  <span className="inline-flex items-center gap-1">
                    {lastAttempted.isSolved ? (
                      <>
                        <CheckCircle2 className="size-3" aria-hidden="true" />
                        Solved
                      </>
                    ) : (
                      <>
                        <Circle className="size-3" aria-hidden="true" />
                        Pending
                      </>
                    )}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {lastAttempted.problemUrl && (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busyPractice !== null}
                    onClick={() =>
                      void practiceProblem(
                        lastAttempted,
                        resume.category?.id ?? null,
                        'resume',
                        true
                      )
                    }
                  >
                    {busyPractice === 'resume' ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Play className="size-3.5" aria-hidden="true" />
                    )}
                    Practice &amp; open
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={lastAttempted.problemUrl ? 'secondary' : 'primary'}
                  disabled={busyPractice !== null}
                  onClick={() =>
                    void practiceProblem(
                      lastAttempted,
                      resume.category?.id ?? null,
                      'resume',
                      false
                    )
                  }
                >
                  Mark as current
                </Button>
                {lastAttempted.problemUrl && (
                  <Button
                    size="iconSm"
                    variant="ghost"
                    aria-label={`Open coding link for ${lastAttempted.title} without recording an attempt`}
                    title="Open link only"
                    onClick={() => void openExternal(lastAttempted.problemUrl as string)}
                  >
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </Button>
                )}
                {lastTutorialUrl && (
                  <Button
                    size="iconSm"
                    variant="ghost"
                    aria-label={`Open tutorial for ${lastAttempted.title}`}
                    title="Open tutorial"
                    onClick={() =>
                      void openTutorial({
                        videoUrl: lastTutorialUrl,
                        videoId: lastTutorialSource?.youtubeVideoId,
                        title: lastAttempted.title,
                        problemId: lastAttempted.id,
                        problemTitle: lastAttempted.title,
                        playlistId: lastTutorialSource?.playlistId ?? null
                      })
                    }
                  >
                    <ListVideo className="size-3.5" aria-hidden="true" />
                  </Button>
                )}
              </div>

              <div className="border-t border-border-subtle pt-2">
                <div className="text-[11px] font-medium text-muted-foreground">
                  Next pending
                  {resume.nextPendingCategory ? ` · ${resume.nextPendingCategory.name}` : ''}
                </div>
                {nextPending ? (
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-[13px] font-medium text-foreground">
                        {nextPending.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatDifficulty(nextPending.difficulty)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyPractice !== null}
                        onClick={() =>
                          void practiceProblem(
                            nextPending,
                            resume.nextPendingCategory?.id ?? null,
                            'next',
                            Boolean(nextPending.problemUrl)
                          )
                        }
                      >
                        {busyPractice === 'next' ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Play className="size-3.5" aria-hidden="true" />
                        )}
                        Practice next
                      </Button>
                      {nextPending.problemUrl && (
                        <Button
                          size="iconSm"
                          variant="ghost"
                          aria-label={`Open coding link for ${nextPending.title}`}
                          title="Open problem link"
                          onClick={() => void openExternal(nextPending.problemUrl as string)}
                        >
                          <ExternalLink className="size-3.5" aria-hidden="true" />
                        </Button>
                      )}
                      {nextTutorialUrl && (
                        <Button
                          size="iconSm"
                          variant="ghost"
                          aria-label={`Open tutorial for ${nextPending.title}`}
                          title="Open tutorial"
                          onClick={() =>
                            void openTutorial({
                              videoUrl: nextTutorialUrl,
                              videoId: nextTutorialSource?.youtubeVideoId,
                              title: nextPending.title,
                              problemId: nextPending.id,
                              problemTitle: nextPending.title,
                              playlistId: nextTutorialSource?.playlistId ?? null
                            })
                          }
                        >
                          <ListVideo className="size-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">
                    No pending problem in this context.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-muted-foreground">No practice attempt recorded yet.</p>
              {nextPending ? (
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    Suggested next
                  </div>
                  <p className="mt-0.5 break-words text-[13px] font-medium text-foreground">
                    {nextPending.title}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {resume.nextPendingCategory ? `${resume.nextPendingCategory.name} · ` : ''}
                    {formatDifficulty(nextPending.difficulty)}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={busyPractice !== null}
                      onClick={() =>
                        void practiceProblem(
                          nextPending,
                          resume.nextPendingCategory?.id ?? null,
                          'next',
                          Boolean(nextPending.problemUrl)
                        )
                      }
                    >
                      {busyPractice === 'next' ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Play className="size-3.5" aria-hidden="true" />
                      )}
                      {nextPending.problemUrl ? 'Start practice' : 'Record attempt'}
                    </Button>
                    {nextPending.problemUrl && (
                      <Button
                        size="iconSm"
                        variant="ghost"
                        aria-label={`Open coding link for ${nextPending.title}`}
                        title="Open problem link"
                        onClick={() => void openExternal(nextPending.problemUrl as string)}
                      >
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                      </Button>
                    )}
                    {nextTutorialUrl && (
                      <Button
                        size="iconSm"
                        variant="ghost"
                        aria-label={`Open tutorial for ${nextPending.title}`}
                        title="Open tutorial"
                        onClick={() =>
                          void openTutorial({
                            videoUrl: nextTutorialUrl,
                            videoId: nextTutorialSource?.youtubeVideoId,
                            title: nextPending.title,
                            problemId: nextPending.id,
                            problemTitle: nextPending.title,
                            playlistId: nextTutorialSource?.playlistId ?? null
                          })
                        }
                      >
                        <ListVideo className="size-3.5" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Add a problem to start practicing.</p>
              )}
            </div>
          )}
        </section>

        <section
          aria-label="Category progress"
          className="flex min-w-0 flex-col gap-2 rounded-md border border-border-subtle bg-card p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold">Category progress</h2>
            <Button
              size="iconSm"
              variant="ghost"
              aria-label="New category"
              title="New category"
              onClick={() => openCategoryDialog({ mode: 'create' })}
            >
              <Plus className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
          {categoriesError ? (
            <ErrorState message={categoriesError} onRetry={() => void refreshCategories()} />
          ) : categoriesLoading && categories.length === 0 ? (
            <LoadingState label="Loading categories..." />
          ) : categories.length === 0 ? (
            <p className="text-xs text-muted-foreground">No categories yet.</p>
          ) : (
            <ul className="-mx-1 flex max-h-72 flex-col overflow-y-auto">
              {categories.map((category) => (
                <li key={category.id} onContextMenu={(event) => openCategoryMenu(event, category)}>
                  <button
                    type="button"
                    onClick={() => selectCategory(category.id)}
                    className="flex w-full cursor-pointer flex-col gap-1 rounded-sm px-1 py-1.5 text-left transition-colors hover:bg-hover"
                    aria-label={`Open ${category.name}: ${category.progress.solved} of ${category.progress.total} solved`}
                  >
                    <span className="flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate text-foreground">{category.name}</span>
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
                        {category.progress.solved}/{category.progress.total} ·{' '}
                        {category.progress.completionPercentage}%
                      </span>
                    </span>
                    <ProgressBar
                      value={category.progress.completionPercentage}
                      label={`${category.name} completion`}
                      size="sm"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section
        aria-label="Recent activity"
        className="grid items-start gap-4 rounded-md border border-border-subtle bg-card px-4 py-3 md:grid-cols-2"
      >
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold">Recently attempted</h2>
          {loading && problems.length === 0 ? (
            <LoadingState label="Loading recent problems..." />
          ) : recentlyAttempted.length === 0 ? (
            <p className="mt-1.5 text-xs text-muted-foreground">No recorded attempts yet.</p>
          ) : (
            <ul className="mt-1 flex flex-col divide-y divide-border-subtle">
              {recentlyAttempted.map((problem) => (
                <li key={problem.id}>
                  <button
                    type="button"
                    onClick={() => openProblemDialog({ mode: 'edit', problem })}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-1 py-1.5 text-left transition-colors hover:bg-hover"
                  >
                    <span className="min-w-0 truncate text-xs text-foreground">
                      {problem.title}
                    </span>
                    <RelativeTime
                      iso={problem.lastAttemptedAt}
                      className="shrink-0 text-[11px] text-muted-foreground"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="min-w-0 md:border-l md:border-border-subtle md:pl-4">
          <h2 className="text-[13px] font-semibold">Recently solved</h2>
          {loading && problems.length === 0 ? (
            <LoadingState label="Loading recent problems..." />
          ) : recentlySolved.length === 0 ? (
            <p className="mt-1.5 text-xs text-muted-foreground">No solved problems yet.</p>
          ) : (
            <ul className="mt-1 flex flex-col divide-y divide-border-subtle">
              {recentlySolved.map((problem) => (
                <li key={problem.id}>
                  <button
                    type="button"
                    onClick={() => openProblemDialog({ mode: 'edit', problem })}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-1 py-1.5 text-left transition-colors hover:bg-hover"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <CheckCircle2 className="size-3 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 truncate text-xs text-foreground">
                        {problem.title}
                      </span>
                    </span>
                    <RelativeTime
                      iso={problem.solvedAt}
                      className="shrink-0 text-[11px] text-muted-foreground"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      {categoryMenuElement}
    </div>
  )
}
