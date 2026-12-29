import { z } from 'zod'
import { categoryIdSchema } from './category'

export const playlistIdSchema = z.uuid({ error: 'Invalid playlist identifier.' })

export const removePlaylistFromCategoryInputSchema = z.object({
  playlistId: playlistIdSchema,
  categoryId: categoryIdSchema
})

export type RemovePlaylistFromCategoryInput = z.input<
  typeof removePlaylistFromCategoryInputSchema
>
export type RemovePlaylistFromCategoryData = z.output<
  typeof removePlaylistFromCategoryInputSchema
>
