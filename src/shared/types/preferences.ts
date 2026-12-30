import { z } from 'zod'

export interface AppPreferences {
  /** Play supported YouTube tutorials inside AlgoTrack. Defaults to enabled. */
  embeddedPlayback: boolean
}

export const setEmbeddedPlaybackInputSchema = z.object({
  enabled: z.boolean({ error: 'enabled must be true or false.' })
})

export type SetEmbeddedPlaybackInput = z.input<typeof setEmbeddedPlaybackInputSchema>
