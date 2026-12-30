import { z } from 'zod'
import { IPC_CHANNELS } from '../../shared/ipc'
import {
  categoryIdSchema,
  createCategoryInputSchema,
  deleteCategoryInputSchema,
  updateCategoryInputSchema
} from '../../shared/schemas/category'
import { AppError } from '../errors'
import * as categoriesRepo from '../repositories/categories'
import * as categoriesService from '../services/categories'
import { registerHandler } from './register'

export function registerCategoryIpc(): void {
  registerHandler(IPC_CHANNELS.categoriesList, z.tuple([]), () => categoriesRepo.listCategories())

  registerHandler(IPC_CHANNELS.categoriesGet, z.tuple([categoryIdSchema]), async ([id]) => {
    const category = await categoriesRepo.getCategoryById(id)
    if (!category) throw new AppError('NOT_FOUND', 'Category not found.')
    return category
  })

  registerHandler(IPC_CHANNELS.categoriesCreate, z.tuple([createCategoryInputSchema]), ([input]) =>
    categoriesRepo.createCategory(input)
  )

  registerHandler(IPC_CHANNELS.categoriesUpdate, z.tuple([updateCategoryInputSchema]), ([input]) =>
    categoriesRepo.updateCategory(input.id, input)
  )

  registerHandler(IPC_CHANNELS.categoriesDeletePreview, z.tuple([categoryIdSchema]), ([id]) =>
    categoriesService.previewCategoryDeletion(id)
  )

  registerHandler(IPC_CHANNELS.categoriesDelete, z.tuple([deleteCategoryInputSchema]), ([input]) =>
    categoriesService.deleteCategory(input)
  )
}
