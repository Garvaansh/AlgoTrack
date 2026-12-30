import { z } from 'zod'
import { categoryIdSchema } from './category'
import { problemIdSchema } from './problem'

export const recordAttemptInputSchema = z.object({
  problemId: problemIdSchema,
  categoryId: categoryIdSchema
    .nullish()
    .transform((value) => value ?? null)
})

export const getNextPendingInputSchema = z.object({
  categoryId: categoryIdSchema
    .nullish()
    .transform((value) => value ?? undefined),
  afterProblemId: problemIdSchema
    .nullish()
    .transform((value) => value ?? undefined)
})

export type RecordAttemptInput = z.input<typeof recordAttemptInputSchema>
export type RecordAttemptData = z.output<typeof recordAttemptInputSchema>
export type GetNextPendingInput = z.input<typeof getNextPendingInputSchema>
export type GetNextPendingData = z.output<typeof getNextPendingInputSchema>
