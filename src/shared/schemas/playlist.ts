import { z } from 'zod'
import { categoryIdSchema } from './category'

export const playlistIdSchema = z.uuid({ error: 'Invalid playlist identifier.' })

export const playlistEntryIdSchema = z.uuid({ error: 'Invalid playlist entry identifier.' })

export const setPlaylistEntryWatchedInputSchema = z.object({
  entryId: playlistEntryIdSchema,
  watched: z.boolean({ error: 'watched must be true or false.' })
})

export type SetPlaylistEntryWatchedInput = z.input<typeof setPlaylistEntryWatchedInputSchema>
export type SetPlaylistEntryWatchedData = z.output<typeof setPlaylistEntryWatchedInputSchema>

export const removePlaylistFromCategoryInputSchema = z.object({
  playlistId: playlistIdSchema,
  categoryId: categoryIdSchema
})

export type RemovePlaylistFromCategoryInput = z.input<typeof removePlaylistFromCategoryInputSchema>
export type RemovePlaylistFromCategoryData = z.output<typeof removePlaylistFromCategoryInputSchema>
