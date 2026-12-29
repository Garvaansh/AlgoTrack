import { z } from 'zod'
import { IPC_CHANNELS } from '../../shared/ipc'
import {
  createProblemInputSchema,
  problemCategoryInputSchema,
  problemIdSchema,
  problemListFiltersSchema,
  setProblemCategoriesInputSchema,
  setProblemSolvedInputSchema,
  updateProblemInputSchema
} from '../../shared/schemas/problem'
import * as problemsService from '../services/problems'
import { registerHandler } from './register'

export function registerProblemIpc(): void {
  registerHandler(
    IPC_CHANNELS.problemsList,
    z.tuple([problemListFiltersSchema]),
    ([filters]) => problemsService.listProblems(filters)
  )

  registerHandler(IPC_CHANNELS.problemsGet, z.tuple([problemIdSchema]), ([id]) =>
    problemsService.getProblem(id)
  )

  registerHandler(
    IPC_CHANNELS.problemsCreate,
    z.tuple([createProblemInputSchema]),
    ([input]) => problemsService.createProblem(input)
  )

  registerHandler(
    IPC_CHANNELS.problemsUpdate,
    z.tuple([updateProblemInputSchema]),
    ([input]) => problemsService.updateProblem(input)
  )

  registerHandler(IPC_CHANNELS.problemsDelete, z.tuple([problemIdSchema]), async ([id]) => {
    await problemsService.deleteProblem(id)
    return null
  })

  registerHandler(
    IPC_CHANNELS.problemsSetSolved,
    z.tuple([setProblemSolvedInputSchema]),
    ([input]) => problemsService.setProblemSolved(input)
  )

  registerHandler(
    IPC_CHANNELS.problemsAddToCategory,
    z.tuple([problemCategoryInputSchema]),
    ([input]) => problemsService.addProblemToCategory(input)
  )

  registerHandler(
    IPC_CHANNELS.problemsRemoveFromCategory,
    z.tuple([problemCategoryInputSchema]),
    ([input]) => problemsService.removeProblemFromCategory(input)
  )

  registerHandler(
    IPC_CHANNELS.problemsSetCategories,
    z.tuple([setProblemCategoriesInputSchema]),
    ([input]) => problemsService.setProblemCategories(input)
  )

  registerHandler(IPC_CHANNELS.problemsStats, z.tuple([]), () =>
    problemsService.getProblemStats()
  )
}
