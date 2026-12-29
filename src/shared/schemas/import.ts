import { z } from 'zod'
import { categoryIdSchema } from './category'
import { playlistIdSchema } from './playlist'
import {
  difficultySchema,
  httpUrlSchema,
  problemIdSchema,
  problemPlatformSchema,
  problemTitleSchema
} from './problem'
import { youtubePlaylistUrlSchema } from './youtube'

export const previewIdSchema = z.uuid({ error: 'Invalid import preview identifier.' })
export const previewEntryIdSchema = z.uuid({ error: 'Invalid preview entry identifier.' })

/**
 * User-supplied problem metadata for an imported entry.
 * Trusted fields such as category, solved state, tutorial URL, and video identity
 * are not accepted from the renderer.
 */
export const importProblemDraftSchema = z.object({
  title: problemTitleSchema,
  platform: problemPlatformSchema
    .or(z.literal(''))
    .nullish()
    .transform((value) => (value ? value : 'unspecified')),
  platformProblemId: z
    .string({ error: 'Platform problem identifier must be text.' })
    .trim()
    .max(100, 'Platform problem identifier must be 100 characters or fewer.')
    .nullish()
    .transform((value) => (value && value.trim() ? value.trim() : null)),
  problemUrl: httpUrlSchema
    .or(z.literal(''))
    .nullish()
    .transform((value) => (value ? value : null)),
  difficulty: difficultySchema
    .or(z.literal(''))
    .nullish()
    .transform((value) => (value ? value : null))
})

export const importDecisionSchema = z.discriminatedUnion('action', [
  z.object({
    entryId: previewEntryIdSchema,
    action: z.literal('use_existing'),
    problemId: problemIdSchema
  }),
  z.object({
    entryId: previewEntryIdSchema,
    action: z.literal('create_problem'),
    problem: importProblemDraftSchema
  }),
  z.object({
    entryId: previewEntryIdSchema,
    action: z.literal('skip')
  })
])

export const prepareImportInputSchema = z
  .object({
    categoryId: categoryIdSchema,
    playlistUrl: youtubePlaylistUrlSchema
      .nullish()
      .transform((value) => value ?? undefined),
    playlistId: playlistIdSchema
      .nullish()
      .transform((value) => value ?? undefined)
  })
  .refine((value) => (value.playlistUrl !== undefined) !== (value.playlistId !== undefined), {
    message: 'Provide either a playlist URL or a saved playlist identifier.',
    path: ['playlistUrl']
  })

export const prepareResyncInputSchema = z.object({
  playlistId: playlistIdSchema,
  categoryId: categoryIdSchema
})

export const confirmImportInputSchema = z
  .object({
    previewId: previewIdSchema,
    decisions: z
      .array(importDecisionSchema, { error: 'Decisions must be a list.' })
      .max(1000, 'Too many import decisions.')
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>()
    value.decisions.forEach((decision, index) => {
      if (seen.has(decision.entryId)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Each preview entry can have only one decision.',
          path: ['decisions', index, 'entryId']
        })
      }
      seen.add(decision.entryId)
    })
  })

export type ImportProblemDraft = z.output<typeof importProblemDraftSchema>
export type ImportDecision = z.output<typeof importDecisionSchema>
export type PrepareImportInput = z.input<typeof prepareImportInputSchema>
export type PrepareImportData = z.output<typeof prepareImportInputSchema>
export type PrepareResyncInput = z.input<typeof prepareResyncInputSchema>
export type PrepareResyncData = z.output<typeof prepareResyncInputSchema>
export type ConfirmImportInput = z.input<typeof confirmImportInputSchema>
export type ConfirmImportData = z.output<typeof confirmImportInputSchema>
