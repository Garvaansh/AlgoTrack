import { z } from 'zod'
import { IPC_CHANNELS } from '../../shared/ipc'
import { setEmbeddedPlaybackInputSchema } from '../../shared/types/preferences'
import * as preferencesService from '../services/preferences'
import { registerHandler } from './register'

export function registerPreferencesIpc(): void {
  registerHandler(IPC_CHANNELS.preferencesGet, z.tuple([]), () =>
    preferencesService.getPreferences()
  )

  registerHandler(
    IPC_CHANNELS.preferencesSetEmbeddedPlayback,
    z.tuple([setEmbeddedPlaybackInputSchema]),
    ([input]) => preferencesService.setEmbeddedPlayback(input.enabled)
  )
}
