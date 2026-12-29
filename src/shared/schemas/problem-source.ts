import { z } from 'zod'
import { httpUrlSchema, problemIdSchema } from './problem'

export const problemSourceIdSchema = z.uuid({ error: 'Invalid tutorial source identifier.' })

export const createProblemSourceInputSchema = z.object({
  problemId: problemIdSchema,
  videoUrl: httpUrlSchema
})

export const updateProblemSourceInputSchema = z.object({
  id: problemSourceIdSchema,
  videoUrl: httpUrlSchema
})

export type CreateProblemSourceInput = z.infer<typeof createProblemSourceInputSchema>
export type UpdateProblemSourceInput = z.infer<typeof updateProblemSourceInputSchema>
