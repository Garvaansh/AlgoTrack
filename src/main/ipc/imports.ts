import { z } from 'zod'
import { IPC_CHANNELS } from '../../shared/ipc'
import {
  confirmImportInputSchema,
  prepareImportInputSchema,
  prepareResyncInputSchema,
  previewIdSchema
} from '../../shared/schemas/import'
import * as importsService from '../services/imports'
import { registerHandler } from './register'

export function registerImportIpc(): void {
  registerHandler(
    IPC_CHANNELS.importsPrepare,
    z.tuple([prepareImportInputSchema]),
    ([input]) => importsService.prepareImport(input)
  )

  registerHandler(
    IPC_CHANNELS.importsConfirm,
    z.tuple([confirmImportInputSchema]),
    ([input]) => importsService.confirmImport(input)
  )

  registerHandler(
    IPC_CHANNELS.importsCancelPreview,
    z.tuple([previewIdSchema]),
    async ([previewId]) => {
      await importsService.cancelImportPreview(previewId)
      return null
    }
  )

  registerHandler(
    IPC_CHANNELS.importsPrepareResync,
    z.tuple([prepareResyncInputSchema]),
    ([input]) => importsService.preparePlaylistResync(input)
  )
}
