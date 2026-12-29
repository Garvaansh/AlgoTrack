import { z } from 'zod'
import { IPC_CHANNELS } from '../../shared/ipc'
import { problemIdSchema } from '../../shared/schemas/problem'
import {
  createProblemSourceInputSchema,
  problemSourceIdSchema,
  updateProblemSourceInputSchema
} from '../../shared/schemas/problem-source'
import * as sourcesService from '../services/problem-sources'
import { registerHandler } from './register'

export function registerProblemSourceIpc(): void {
  registerHandler(
    IPC_CHANNELS.problemSourcesList,
    z.tuple([problemIdSchema]),
    ([problemId]) => sourcesService.listProblemSources(problemId)
  )

  registerHandler(
    IPC_CHANNELS.problemSourcesCreate,
    z.tuple([createProblemSourceInputSchema]),
    ([input]) => sourcesService.addManualProblemSource(input)
  )

  registerHandler(
    IPC_CHANNELS.problemSourcesUpdate,
    z.tuple([updateProblemSourceInputSchema]),
    ([input]) => sourcesService.updateManualProblemSource(input)
  )

  registerHandler(
    IPC_CHANNELS.problemSourcesDelete,
    z.tuple([problemSourceIdSchema]),
    async ([id]) => {
      await sourcesService.removeManualProblemSource(id)
      return null
    }
  )
}
