import { z } from 'zod'

export const categoryIdSchema = z.uuid({ error: 'Invalid category identifier.' })

export const categoryNameSchema = z
  .string({ error: 'Category name is required.' })
  .trim()
  .min(1, 'Category name is required.')
  .max(100, 'Category name must be 100 characters or fewer.')

export const createCategoryInputSchema = z.object({
  name: categoryNameSchema
})

export const updateCategoryInputSchema = z.object({
  id: categoryIdSchema,
  name: categoryNameSchema
})

export const categoryIdListSchema = z
  .array(categoryIdSchema)
  .max(200, 'Too many categories.')
  .refine((ids) => new Set(ids).size === ids.length, 'Duplicate category IDs are not allowed.')

export const deleteCategoryInputSchema = z.object({
  id: categoryIdSchema,
  deleteProblems: z
    .boolean({ error: 'deleteProblems must be true or false.' })
    .nullish()
    .transform((value) => value ?? false)
})

export type DeleteCategoryInput = z.input<typeof deleteCategoryInputSchema>
export type DeleteCategoryData = z.output<typeof deleteCategoryInputSchema>

export type CreateCategoryInput = z.input<typeof createCategoryInputSchema>
export type UpdateCategoryInput = z.input<typeof updateCategoryInputSchema>
export type CreateCategoryData = z.output<typeof createCategoryInputSchema>
export type UpdateCategoryData = z.output<typeof updateCategoryInputSchema>
