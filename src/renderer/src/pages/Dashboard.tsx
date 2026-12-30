import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  FolderPlus,
  Layers,
  ListVideo,
  Loader2,
  Play,
  Plus,
  RotateCw
} from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'
import { Badge, Notice, ProgressBar } from '@/components/ui/primitives'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States'
import {
  formatDateTime,
  formatDifficulty,
  formatPlatform,
  formatRelative
} from '@/lib/format'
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
  const addToast = useAppStore((state) => state.addToast)

  const [resume, setResume] = useState<PracticeResume | null>(null)
  const [problems, setProblems] = useState<ProblemWithRelations[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyPractice, setBusyPractice] = useState<'resume' | 'next' | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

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
      addToast('Practice attempt recorded.', 'info')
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
  const lastTutorialUrl = lastAttempted?.sources.find((source) => source.videoUrl)?.videoUrl ?? null
  const nextTutorialUrl = nextPending?.sources.find((source) => source.videoUrl)?.videoUrl ?? null

  return (
    <div className="flex flex-col gap-3 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base font-semibold">Dashboard</h1>
          <p className="text-xs text-muted-foreground">
            Overall progress and your next practice step.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => openProblemDialog({ mode: 'create' })}>
            <Plus className="size-3.5" aria-hidden="true" />
            New problem
          </Button>
          <Button
            variant="primary"
            onClick={() => openImportDialog({ mode: 'import', categoryId: selectedCategoryId })}
          >
            <ListVideo className="size-3.5" aria-hidden="true" />
            Import playlist
          </Button>
        </div>
      </header>

      {error && (
        <ErrorState message={error} onRetry={() => setReloadTick((tick) => tick + 1)} />
      )}

      <section aria-label="Overall progress" className="rounded-md border border-border-subtle bg-card">
        {statsError ? (
          <div className="p-3">
            <ErrorState message={statsError} onRetry={() => void refreshStats()} />
          </div>
        ) : !stats ? (
          <LoadingState label={statsLoading ? 'Loading overall progress...' : 'No progress data.'} />
        ) : (
          <>
            <dl className="grid grid-cols-2 divide-x divide-border-subtle sm:grid-cols-4">
              <div className="px-3 py-2.5">
                <dt className="text-[11px] text-muted-foreground">Unique problems</dt>
                <dd className="mt-0.5 font-mono text-xl font-semibold text-foreground tabular-nums">
                  {stats.total}
                </dd>
              </div>
              <div className="px-3 py-2.5">
                <dt className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                  Solved
                </dt>
                <dd className="mt-0.5 font-mono text-xl font-semibold text-foreground tabular-nums">
                  {stats.solved}
                </dd>
              </div>
              <div className="px-3 py-2.5">
                <dt className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Circle className="size-3" aria-hidden="true" />
                  Pending
                </dt>
                <dd className="mt-0.5 font-mono text-xl font-semibold text-foreground tabular-nums">
                  {stats.pending}
                </dd>
              </div>
              <div className="px-3 py-2.5">
                <dt className="text-[11px] text-muted-foreground">Completion</dt>
                <dd className="mt-0.5 font-mono text-xl font-semibold text-foreground tabular-nums">
                  {stats.completionPercentage}%
                </dd>
              </div>
            </dl>
            <div className="border-t border-border-subtle px-3 py-2">
              <ProgressBar
                value={stats.completionPercentage}
                label="Overall completion"
                size="sm"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Overall counts include every canonical problem once, including uncategorized ones.
              </p>
            </div>
          </>
        )}
      </section>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section
          aria-label="Resume practice"
          className="flex min-w-0 flex-col gap-3 rounded-md border border-border-subtle bg-card p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <Play className="size-3.5" aria-hidden="true" />
              Resume practice
            </h2>
            {lastAttempted && (
              <span className="text-[11px] text-muted-foreground">
                Last attempt {formatRelative(lastAttempted.lastAttemptedAt)}
              </span>
            )}
          </div>

          {loading && !resume ? (
            <LoadingState label="Loading practice context..." />
          ) : !resume ? (
            <p className="text-xs text-muted-foreground">Practice context is unavailable.</p>
          ) : lastAttempted ? (
            <div className="flex flex-col gap-2">
              <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                Last attempted
              </div>
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-foreground">
                  {lastAttempted.title}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {resume.category && <Badge tone="primary">{resume.category.name}</Badge>}
                  <Badge tone="outline">{formatPlatform(lastAttempted.platform)}</Badge>
                  <Badge tone="outline">{formatDifficulty(lastAttempted.difficulty)}</Badge>
                  {lastAttempted.isSolved ? (
                    <Badge tone="default">
                      <CheckCircle2 className="size-3" aria-hidden="true" />
                      Solved
                    </Badge>
                  ) : (
                    <Badge tone="muted">
                      <Circle className="size-3" aria-hidden="true" />
                      Pending
                    </Badge>
                  )}
                </div>
                {lastAttempted.problemUrl && (
                  <p
                    className="mt-1 truncate font-mono text-[10px] text-subtle-foreground"
                    title={lastAttempted.problemUrl}
                  >
                    {lastAttempted.problemUrl}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {lastAttempted.problemUrl && (
                  <Button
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
                  {busyPractice === 'resume' && !lastAttempted.problemUrl && (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  )}
                  Mark as current
                </Button>
                {lastAttempted.problemUrl && (
                  <Button
                    variant="ghost"
                    onClick={() => void openExternal(lastAttempted.problemUrl as string)}
                  >
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                    Open link only
                  </Button>
                )}
                {lastTutorialUrl && (
                  <Button variant="ghost" onClick={() => void openExternal(lastTutorialUrl)}>
                    <ListVideo className="size-3.5" aria-hidden="true" />
                    Tutorial
                  </Button>
                )}
              </div>
              <p className="text-[11px] text-subtle-foreground">
                &ldquo;Practice &amp; open&rdquo; records an attempt, then opens the coding problem
                link in your browser. &ldquo;Open link only&rdquo; does not record an attempt.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Notice tone="info">
                <p>
                  No practice attempt is recorded yet. Open a problem with &ldquo;Practice &amp;
                  open&rdquo; or select &ldquo;Mark as current&rdquo; to start your resume context.
                </p>
              </Notice>
              {nextPending ? (
                <div className="min-w-0">
                  <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                    Suggested first pending
                  </div>
                  <p className="mt-1 break-words text-sm font-semibold text-foreground">
                    {nextPending.title}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {resume.nextPendingCategory && (
                      <Badge tone="primary">{resume.nextPendingCategory.name}</Badge>
                    )}
                    <Badge tone="outline">{formatPlatform(nextPending.platform)}</Badge>
                    <Badge tone="outline">{formatDifficulty(nextPending.difficulty)}</Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Button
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
                      {nextPending.problemUrl ? 'Start & record attempt' : 'Record attempt'}
                    </Button>
                    {nextPending.problemUrl && (
                      <Button
                        variant="ghost"
                        onClick={() => void openExternal(nextPending.problemUrl as string)}
                      >
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                        Open link only
                      </Button>
                    )}
                    {nextTutorialUrl && (
                      <Button variant="ghost" onClick={() => void openExternal(nextTutorialUrl)}>
                        <ListVideo className="size-3.5" aria-hidden="true" />
                        Tutorial
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <p className="text-xs text-muted-foreground">
                    There are no pending problems. Add a problem to start practicing.
                  </p>
                  <Button
                    className="mt-2"
                    variant="secondary"
                    onClick={() => openProblemDialog({ mode: 'create' })}
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    New problem
                  </Button>
                </div>
              )}
            </div>
          )}

          {resume && lastAttempted && (
            <div className="border-t border-border-subtle pt-2.5">
              <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                Next pending{resume.nextPendingCategory ? ` in ${resume.nextPendingCategory.name}` : ''}
              </div>
              {nextPending ? (
                <>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium text-foreground">
                        {nextPending.title}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <Badge tone="outline">{formatPlatform(nextPending.platform)}</Badge>
                        <Badge tone="outline">{formatDifficulty(nextPending.difficulty)}</Badge>
                        {nextPending.lastAttemptedAt && (
                          <span className="text-[11px] text-muted-foreground">
                            Last attempted {formatDateTime(nextPending.lastAttemptedAt)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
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
                          title="Open coding link"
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
                          onClick={() => void openExternal(nextTutorialUrl)}
                        >
                          <ListVideo className="size-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  No pending problem remains in this context.
                  {lastAttempted.isSolved
                    ? ' The last attempted problem is solved.'
                    : ' The last attempted problem is the only pending item.'}
                </p>
              )}
            </div>
          )}
        </section>

        <section
          aria-label="Category progress"
          className="flex min-w-0 flex-col gap-2 rounded-md border border-border-subtle bg-card p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <Layers className="size-3.5" aria-hidden="true" />
              Category progress
            </h2>
            <Button
              size="iconSm"
              variant="ghost"
              aria-label="Create category"
              title="Create category"
              onClick={() => openCategoryDialog({ mode: 'create' })}
            >
              <FolderPlus className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
          {categoriesError ? (
            <ErrorState message={categoriesError} onRetry={() => void refreshCategories()} />
          ) : categoriesLoading && categories.length === 0 ? (
            <LoadingState label="Loading categories..." />
          ) : categories.length === 0 ? (
            <EmptyState
              title="No categories yet"
              description="Create categories to group problems and track topic progress."
              action={
                <Button variant="secondary" onClick={() => openCategoryDialog({ mode: 'create' })}>
                  <Plus className="size-3.5" aria-hidden="true" />
                  New category
                </Button>
              }
            />
          ) : (
            <>
              <ul className="flex max-h-[320px] flex-col divide-y divide-border-subtle overflow-y-auto">
                {categories.map((category) => (
                  <li key={category.id}>
                    <button
                      type="button"
                      onClick={() => selectCategory(category.id)}
                      className="flex w-full cursor-pointer flex-col gap-1 rounded-sm px-1 py-2 text-left transition-colors hover:bg-hover"
                      aria-label={`Open ${category.name}: ${category.progress.solved} of ${category.progress.total} solved`}
                    >
                      <span className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 truncate font-medium text-foreground">
                          {category.name}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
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
              <p className="text-[11px] text-subtle-foreground">
                Category totals can overlap. Each problem counts once in overall progress.
              </p>
            </>
          )}
        </section>
      </div>

      <section
        aria-label="Recent activity"
        className="grid gap-3 rounded-md border border-border-subtle bg-card p-3 md:grid-cols-2"
      >
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Recently attempted</h2>
          {loading && problems.length === 0 ? (
            <LoadingState label="Loading recent problems..." />
          ) : recentlyAttempted.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              No recorded attempts yet. Practice a problem to see it here.
            </p>
          ) : (
            <ul className="mt-2 flex flex-col divide-y divide-border-subtle">
              {recentlyAttempted.map((problem) => (
                <li key={problem.id}>
                  <button
                    type="button"
                    onClick={() => openProblemDialog({ mode: 'edit', problem })}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-1 py-1.5 text-left transition-colors hover:bg-hover"
                  >
                    <span className="min-w-0 truncate text-xs font-medium text-foreground">
                      {problem.title}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {formatRelative(problem.lastAttemptedAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="min-w-0 md:border-l md:border-border-subtle md:pl-3">
          <h2 className="text-sm font-semibold">Recently solved</h2>
          {loading && problems.length === 0 ? (
            <LoadingState label="Loading recent problems..." />
          ) : recentlySolved.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              No solved problems yet. Mark a problem solved to see it here.
            </p>
          ) : (
            <ul className="mt-2 flex flex-col divide-y divide-border-subtle">
              {recentlySolved.map((problem) => (
                <li key={problem.id}>
                  <button
                    type="button"
                    onClick={() => openProblemDialog({ mode: 'edit', problem })}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-1 py-1.5 text-left transition-colors hover:bg-hover"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <CheckCircle2 className="size-3 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 truncate text-xs font-medium text-foreground">
                        {problem.title}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {formatRelative(problem.solvedAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className="flex items-center justify-end">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void refreshCore()}
          aria-label="Refresh dashboard data"
        >
          <RotateCw className="size-3.5" aria-hidden="true" />
          Refresh
        </Button>
      </div>
    </div>
  )
}
