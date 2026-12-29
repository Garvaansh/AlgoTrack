import { z } from 'zod'
import { parseYouTubePlaylistUrl } from '../youtube'

export const youtubePlaylistUrlSchema = z
  .string({ error: 'Enter a YouTube playlist URL.' })
  .trim()
  .min(1, 'Enter a YouTube playlist URL.')
  .max(2048, 'URL must be 2048 characters or fewer.')
  .refine(
    (value) => parseYouTubePlaylistUrl(value) !== null,
    'Enter a valid YouTube playlist URL.'
  )

export type YouTubePlaylistUrlInput = z.input<typeof youtubePlaylistUrlSchema>
