import { useMemo, useState } from 'react'
import { AlertCircle, Loader2, Plus } from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox, Field, Input, Select } from '@/components/ui/input'
import { Notice } from '@/components/ui/primitives'
import { isProblemConflictDetails } from '@/lib/errors'
import { DIFFICULTY_LABELS, PLATFORM_LABELS, formatDifficulty, formatPlatform } from '@/lib/format'
import { PROBLEM_PLATFORMS, DIFFICULTIES, type ProblemPlatform, type Difficulty } from '@shared/types/problem'
import type { ProblemConflictDetails } from '@shared/types/problem'
import { isHttpUrl } from '@shared/url'

interface FormErrors {
  title?: string
  problemUrl?: string
  tutorialUrl?: string
}

export function ProblemFormDialog(): React.JSX.Element | null {
  const dialog = useAppStore((state) => state.problemDialog)
  const categories = useAppStore((state) => state.categories)
  const selectedCategoryId = useAppStore((state) => state.selectedCategoryId)
  const close = useAppStore((state) => state.closeProblemDialog)
  const openTutorialsDialog = useAppStore((state) => state.openTutorialsDialog)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const addToast = useAppStore((state) => state.addToast)

  const isEdit = dialog?.mode === 'edit'
  const problem = dialog?.problem

  const [title, setTitle] = useState(problem?.title ?? '')
  const [platform, setPlatform] = useState<ProblemPlatform>(problem?.platform ?? 'unspecified')
  const [platformProblemId, setPlatformProblemId] = useState(problem?.platformProblemId ?? '')
  const [problemUrl, setProblemUrl] = useState(problem?.problemUrl ?? '')
  const [difficulty, setDifficulty] = useState<Difficulty | ''>(problem?.difficulty ?? '')
  const [tutorialUrl, setTutorialUrl] = useState('')
  const [categoryIds, setCategoryIds] = useState<string[]>(() =>
    problem
      ? problem.categories.map((category) => category.id)
      : selectedCategoryId
        ? [selectedCategoryId]
        : []
  )

  const [errors, setErrors] = useState<FormErrors>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [conflict, setConflict] = useState<{ message: string; details: ProblemConflictDetails } | null>(
    null
  )
  const [submitting, setSubmitting] = useState(false)
  const [associatingId, setAssociatingId] = useState<string | null>(null)

  const targetCategoryIds = useMemo(() => {
    if (categoryIds.length > 0) return categoryIds
    return selectedCategoryId ? [selectedCategoryId] : []
  }, [categoryIds, selectedCategoryId])

  if (!dialog) return null

  const closeDialog = (): void => {
    if (submitting || associatingId) return
    close()
  }

  const toggleCategory = (categoryId: string): void => {
    setCategoryIds((ids) =>
      ids.includes(categoryId) ? ids.filter((id) => id !== categoryId) : [...ids, categoryId]
    )
  }

  const validate = (): boolean => {
    const next: FormErrors = {}
    if (!title.trim()) next.title = 'Problem title is required.'
    if (problemUrl.trim() && !isHttpUrl(problemUrl.trim())) {
      next.problemUrl = 'Enter a valid http or https URL.'
    }
    if (!isEdit && tutorialUrl.trim() && !isHttpUrl(tutorialUrl.trim())) {
      next.tutorialUrl = 'Enter a valid http or https tutorial URL.'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (submitting || associatingId) return
    setSubmitError(null)
    if (!validate()) return
    setSubmitting(true)
    try {
      if (isEdit && problem) {
        const response = await window.api.problems.update({
          id: problem.id,
          title: title.trim(),
          platform,
          platformProblemId: platformProblemId.trim() || null,
          problemUrl: problemUrl.trim() || null,
          difficulty: difficulty || null,
          categoryIds
        })
        if (response.ok) {
          addToast('Problem updated.')
          close()
          await refreshCore()
          return
        }
        if (response.error.code === 'CONFLICT' && isProblemConflictDetails(response.error.details)) {
          setConflict({ message: response.error.message, details: response.error.details })
        } else {
          setSubmitError(response.error.message)
        }
        return
      }

      const response = await window.api.problems.create({
        title: title.trim(),
        platform,
        platformProblemId: platformProblemId.trim() || null,
        problemUrl: problemUrl.trim() || null,
        difficulty: difficulty || null,
        tutorialUrl: tutorialUrl.trim() || null,
        categoryIds
      })
      if (response.ok) {
        addToast('Problem created.')
        close()
        await refreshCore()
        return
      }
      if (response.error.code === 'CONFLICT' && isProblemConflictDetails(response.error.details)) {
        setConflict({ message: response.error.message, details: response.error.details })
      } else {
        setSubmitError(response.error.message)
      }
    } catch {
      setSubmitError('The operation failed. Check the application logs and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const associateExisting = async (existingId: string, existingTitle: string): Promise<void> => {
    if (associatingId || submitting) return
    if (targetCategoryIds.length === 0) {
      setSubmitError('Select a category first, then add the existing problem to it.')
      return
    }
    setAssociatingId(existingId)
    setSubmitError(null)
    try {
      let added = 0
      for (const categoryId of targetCategoryIds) {
        const response = await window.api.problems.addToCategory({
          problemId: existingId,
          categoryId
        })
        if (!response.ok) {
          setSubmitError(response.error.message)
          return
        }
        added += 1
      }
      addToast(
        targetCategoryIds.length === 1
          ? `Existing problem "${existingTitle}" added to the category.`
          : `Existing problem "${existingTitle}" added to ${added} categories.`
      )
      close()
      await refreshCore()
    } catch {
      setSubmitError('The operation failed. Check the application logs and try again.')
    } finally {
      setAssociatingId(null)
    }
  }

  const busy = submitting || associatingId !== null

  return (
    <Dialog
      title={isEdit ? 'Edit problem' : 'New problem'}
      description={
        isEdit
          ? 'Update problem details. Completion state and tutorial links are kept.'
          : 'Only a title is required. Add other details when you need them.'
      }
      onClose={closeDialog}
      size="lg"
      footer={
        <>
          {isEdit && problem && (
            <Button
              variant="ghost"
              className="mr-auto"
              disabled={busy}
              onClick={() => {
                close()
                openTutorialsDialog(problem)
              }}
            >
              Manage tutorials
            </Button>
          )}
          <Button variant="ghost" onClick={closeDialog} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="problem-form" disabled={busy}>
            {submitting && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
            {isEdit ? 'Save changes' : 'Create problem'}
          </Button>
        </>
      }
    >
      <form id="problem-form" onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-3" noValidate>
        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-destructive bg-[color-mix(in_srgb,var(--palette-accent)_28%,transparent)] px-2.5 py-2 text-xs"
          >
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        {conflict && (
          <Notice tone="warning" title="A matching problem already exists">
            <p>{conflict.message}</p>
            <p className="mt-1">Nothing was overwritten or merged. Your completion progress is unchanged.</p>
            <ul className="mt-2 flex flex-col gap-2">
              {conflict.details.existingProblems.map((existing) => (
                <li
                  key={existing.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-subtle bg-background/40 px-2 py-1.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{existing.title}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatPlatform(existing.platform)} · {formatDifficulty(existing.difficulty)}
                      {existing.isSolved ? ' · Solved' : ' · Pending'}
                    </p>
                    {existing.problemUrl && (
                      <p className="truncate font-mono text-[10px] text-subtle-foreground">
                        {existing.problemUrl}
                      </p>
                    )}
                  </div>
                  {!isEdit && targetCategoryIds.length > 0 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void associateExisting(existing.id, existing.title)}
                    >
                      {associatingId === existing.id ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="size-3.5" aria-hidden="true" />
                      )}
                      {targetCategoryIds.length === 1
                        ? 'Add existing to category'
                        : 'Add existing to categories'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-2">
              Or correct the entered details and save again.
            </p>
          </Notice>
        )}

        <Field label="Title" htmlFor="problem-title" error={errors.title}>
          <Input
            id="problem-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            placeholder="Example: Two Sum"
            aria-invalid={Boolean(errors.title)}
            autoFocus
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Platform" htmlFor="problem-platform">
            <Select
              id="problem-platform"
              value={platform}
              onChange={(event) => setPlatform(event.target.value as ProblemPlatform)}
            >
              {PROBLEM_PLATFORMS.map((value) => (
                <option key={value} value={value}>
                  {PLATFORM_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Difficulty" htmlFor="problem-difficulty">
            <Select
              id="problem-difficulty"
              value={difficulty}
              onChange={(event) => setDifficulty(event.target.value as Difficulty | '')}
            >
              <option value="">No difficulty</option>
              {DIFFICULTIES.map((value) => (
                <option key={value} value={value}>
                  {DIFFICULTY_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          label="Problem URL"
          htmlFor="problem-url"
          hint="Optional. LeetCode, GeeksforGeeks, and Code360 URLs are normalized automatically."
          error={errors.problemUrl}
        >
          <Input
            id="problem-url"
            value={problemUrl}
            onChange={(event) => setProblemUrl(event.target.value)}
            placeholder="https://leetcode.com/problems/two-sum/"
            aria-invalid={Boolean(errors.problemUrl)}
            className="font-mono text-xs"
          />
        </Field>

        <Field
          label="Platform problem identifier"
          htmlFor="problem-platform-id"
          hint="Optional. Filled from the URL when available. Used to detect duplicates."
        >
          <Input
            id="problem-platform-id"
            value={platformProblemId}
            onChange={(event) => setPlatformProblemId(event.target.value)}
            maxLength={100}
            placeholder="For example: 673154"
            className="font-mono text-xs"
          />
        </Field>

        {!isEdit && (
          <Field
            label="Tutorial URL (optional)"
            htmlFor="problem-tutorial-url"
            hint="Adds a manual tutorial link. More links can be added later."
            error={errors.tutorialUrl}
          >
            <Input
              id="problem-tutorial-url"
              value={tutorialUrl}
              onChange={(event) => setTutorialUrl(event.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              aria-invalid={Boolean(errors.tutorialUrl)}
              className="font-mono text-xs"
            />
          </Field>
        )}

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 text-xs font-medium text-muted-foreground">Categories</legend>
          {categories.length === 0 ? (
            <p className="text-xs text-subtle-foreground">
              No categories yet. You can save the problem now and add categories later.
            </p>
          ) : (
            <div className="grid max-h-32 gap-1 overflow-y-auto rounded-md border border-border-subtle bg-input p-2 sm:grid-cols-2">
              {categories.map((category) => (
                <label
                  key={category.id}
                  className="flex cursor-pointer items-center gap-2 rounded-sm px-1 py-0.5 text-xs hover:bg-hover"
                >
                  <Checkbox
                    checked={categoryIds.includes(category.id)}
                    onChange={() => toggleCategory(category.id)}
                  />
                  <span className="min-w-0 truncate text-foreground">{category.name}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
      </form>
    </Dialog>
  )
}
