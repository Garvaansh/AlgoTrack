import { z } from 'zod'
import { isHttpUrl } from '../url'
import {
  DIFFICULTIES,
  PROBLEM_PLATFORMS,
  type Difficulty,
  type ProblemPlatform
} from '../types/problem'
import { categoryIdListSchema } from './category'

export const problemIdSchema = z.uuid({ error: 'Invalid problem identifier.' })

export const problemTitleSchema = z
  .string({ error: 'Problem title is required.' })
  .trim()
  .min(1, 'Problem title is required.')
  .max(200, 'Problem title must be 200 characters or fewer.')

export const problemPlatformSchema = z.enum(PROBLEM_PLATFORMS, {
  error: 'Unsupported platform.'
})

export const difficultySchema = z.enum(DIFFICULTIES, { error: 'Unsupported difficulty.' })

export const difficultyFilterSchema = z.enum([...DIFFICULTIES, 'unknown'], {
  error: 'Unsupported difficulty filter.'
})

export const problemStatusFilterSchema = z.enum(['all', 'solved', 'pending'], {
  error: 'Unsupported status filter.'
})

export const httpUrlSchema = z
  .string({ error: 'Enter a valid http or https URL.' })
  .trim()
  .max(2048, 'URL must be 2048 characters or fewer.')
  .refine(isHttpUrl, 'Enter a valid http or https URL.')

const emptyToNull = (value: string | null | undefined): string | null =>
  value === undefined || value === null || value === '' ? null : value

function optionalText(max: number, label: string): z.ZodString {
  return z
    .string({ error: `${label} must be text.` })
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`)
}

/** Create-style nullable field: omitted, null, or empty becomes null. */
function nullableCreateText(max: number, label: string): z.ZodType<string | null> {
  return optionalText(max, label)
    .nullish()
    .transform((value) => emptyToNull(value))
}

/** Update-style nullable field: omitted stays omitted, null or empty clears it. */
function nullableUpdateText(
  max: number,
  label: string
): z.ZodType<string | null | undefined> {
  return optionalText(max, label)
    .nullish()
    .transform((value) => (value === undefined ? undefined : emptyToNull(value)))
}

function nullableCreateUrl(): z.ZodType<string | null> {
  return httpUrlSchema
    .or(z.literal(''))
    .nullish()
    .transform((value) => (value ? value : null))
}

function nullableUpdateUrl(): z.ZodType<string | null | undefined> {
  return httpUrlSchema
    .or(z.literal(''))
    .nullish()
    .transform((value) => (value === undefined ? undefined : value ? value : null))
}

function createPlatformSchema(): z.ZodType<ProblemPlatform> {
  return problemPlatformSchema
    .or(z.literal(''))
    .nullish()
    .transform((value) => (value ? value : 'unspecified'))
}

function updatePlatformSchema(): z.ZodType<ProblemPlatform | undefined> {
  return problemPlatformSchema
    .or(z.literal(''))
    .nullish()
    .transform((value) => (value === undefined ? undefined : value ? value : 'unspecified'))
}

function createDifficultySchema(): z.ZodType<Difficulty | null> {
  return difficultySchema
    .or(z.literal(''))
    .nullish()
    .transform((value) => (value ? value : null))
}

function updateDifficultySchema(): z.ZodType<Difficulty | null | undefined> {
  return difficultySchema
    .or(z.literal(''))
    .nullish()
    .transform((value) => (value === undefined ? undefined : value ? value : null))
}

export const createProblemInputSchema = z.object({
  title: problemTitleSchema,
  platform: createPlatformSchema(),
  platformProblemId: nullableCreateText(100, 'Platform problem identifier'),
  problemUrl: nullableCreateUrl(),
  difficulty: createDifficultySchema(),
  tutorialUrl: nullableCreateUrl(),
  categoryIds: categoryIdListSchema
    .nullish()
    .transform((value) => value ?? []),
  isSolved: z
    .boolean({ error: 'isSolved must be true or false.' })
    .nullish()
    .transform((value) => value ?? false)
})

export const updateProblemInputSchema = z.object({
  id: problemIdSchema,
  title: problemTitleSchema.optional(),
  platform: updatePlatformSchema(),
  platformProblemId: nullableUpdateText(100, 'Platform problem identifier'),
  problemUrl: nullableUpdateUrl(),
  difficulty: updateDifficultySchema(),
  categoryIds: categoryIdListSchema.optional()
})

export const setProblemSolvedInputSchema = z.object({
  id: problemIdSchema,
  isSolved: z.boolean({ error: 'isSolved must be true or false.' })
})

export const problemCategoryInputSchema = z.object({
  problemId: problemIdSchema,
  categoryId: z.uuid({ error: 'Invalid category identifier.' })
})

export const setProblemCategoriesInputSchema = z.object({
  problemId: problemIdSchema,
  categoryIds: categoryIdListSchema
})

export const problemListFiltersSchema = z.object({
  search: z
    .string({ error: 'Search text must be text.' })
    .trim()
    .max(200, 'Search text must be 200 characters or fewer.')
    .nullish()
    .transform((value) => (value ? value : undefined)),
  categoryId: z
    .uuid({ error: 'Invalid category identifier.' })
    .nullish()
    .transform((value) => value ?? undefined),
  uncategorized: z
    .boolean({ error: 'uncategorized must be true or false.' })
    .nullish()
    .transform((value) => value ?? undefined),
  platform: problemPlatformSchema
    .nullish()
    .transform((value) => value ?? undefined),
  difficulty: difficultyFilterSchema
    .nullish()
    .transform((value) => value ?? undefined),
  status: problemStatusFilterSchema
    .nullish()
    .transform((value) => value ?? undefined)
})

export const problemIdArgsSchema = z.tuple([problemIdSchema])

/** Input accepted from the renderer (before defaults are applied). */
export type CreateProblemInput = z.input<typeof createProblemInputSchema>
export type UpdateProblemInput = z.input<typeof updateProblemInputSchema>
/** Parsed payload passed to the main process services. */
export type CreateProblemData = z.output<typeof createProblemInputSchema>
export type UpdateProblemData = z.output<typeof updateProblemInputSchema>
export type SetProblemSolvedInput = z.infer<typeof setProblemSolvedInputSchema>
export type ProblemCategoryInput = z.infer<typeof problemCategoryInputSchema>
export type SetProblemCategoriesInput = z.input<typeof setProblemCategoriesInputSchema>
export type SetProblemCategoriesData = z.output<typeof setProblemCategoriesInputSchema>
export type ProblemListFiltersInput = z.input<typeof problemListFiltersSchema>
export type ProblemListFiltersData = z.output<typeof problemListFiltersSchema>
