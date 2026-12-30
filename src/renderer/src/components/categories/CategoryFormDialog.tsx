import { useState } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'

export function CategoryFormDialog(): React.JSX.Element | null {
  const dialog = useAppStore((state) => state.categoryDialog)
  const close = useAppStore((state) => state.closeCategoryDialog)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const selectCategory = useAppStore((state) => state.selectCategory)
  const addToast = useAppStore((state) => state.addToast)

  const isEdit = dialog?.mode === 'edit'
  const category = dialog?.category

  const [name, setName] = useState(category?.name ?? '')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!dialog) return null

  const closeDialog = (): void => {
    if (submitting) return
    close()
  }

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (submitting) return
    setError(null)
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Category name is required.')
      return
    }
    if (trimmed.length > 100) {
      setError('Category name must be 100 characters or fewer.')
      return
    }
    setSubmitting(true)
    try {
      if (isEdit && category) {
        const response = await window.api.categories.update({ id: category.id, name: trimmed })
        if (response.ok) {
          addToast('Category renamed.')
          close()
          await refreshCore()
        } else {
          setError(response.error.message)
        }
        return
      }
      const response = await window.api.categories.create({ name: trimmed })
      if (response.ok) {
        addToast(`Category "${response.data.name}" created.`)
        close()
        await refreshCore()
        if (dialog.selectOnCreate) selectCategory(response.data.id)
      } else {
        setError(response.error.message)
      }
    } catch {
      setError('The operation failed. Check the application logs and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      title={isEdit ? 'Rename category' : 'New category'}
      description={
        isEdit
          ? 'The new name must be unique among your categories.'
          : 'Categories help you group problems for focused practice.'
      }
      onClose={closeDialog}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="category-form" disabled={submitting}>
            {submitting && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
            {isEdit ? 'Save name' : 'Create category'}
          </Button>
        </>
      }
    >
      <form id="category-form" onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-3" noValidate>
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-destructive bg-[color-mix(in_srgb,var(--palette-accent)_28%,transparent)] px-2.5 py-2 text-xs"
          >
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
        <Field label="Category name" htmlFor="category-name" error={error ? undefined : null}>
          <Input
            id="category-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            placeholder="Example: Dynamic Programming"
            aria-invalid={Boolean(error)}
            autoFocus
            disabled={submitting}
          />
        </Field>
      </form>
    </Dialog>
  )
}
