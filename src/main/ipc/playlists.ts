import { z } from 'zod'
import { IPC_CHANNELS } from '../../shared/ipc'
import { categoryIdSchema } from '../../shared/schemas/category'
import {
  playlistIdSchema,
  removePlaylistFromCategoryInputSchema,
  setPlaylistEntryWatchedInputSchema
} from '../../shared/schemas/playlist'
import * as playlistsService from '../services/playlists'
import { registerHandler } from './register'

export function registerPlaylistIpc(): void {
  registerHandler(IPC_CHANNELS.playlistsList, z.tuple([]), () => playlistsService.listPlaylists())

  registerHandler(IPC_CHANNELS.playlistsGet, z.tuple([playlistIdSchema]), ([id]) =>
    playlistsService.getPlaylist(id)
  )

  registerHandler(IPC_CHANNELS.playlistsGetDetail, z.tuple([playlistIdSchema]), ([id]) =>
    playlistsService.getPlaylistDetail(id)
  )

  registerHandler(
    IPC_CHANNELS.playlistsSetEntryWatched,
    z.tuple([setPlaylistEntryWatchedInputSchema]),
    ([input]) => playlistsService.setPlaylistEntryWatched(input)
  )

  registerHandler(
    IPC_CHANNELS.playlistsListForCategory,
    z.tuple([categoryIdSchema]),
    ([categoryId]) => playlistsService.listCategoryPlaylists(categoryId)
  )

  registerHandler(
    IPC_CHANNELS.playlistsRemoveFromCategory,
    z.tuple([removePlaylistFromCategoryInputSchema]),
    async ([input]) => {
      await playlistsService.removePlaylistFromCategory(input)
      return null
    }
  )

  registerHandler(IPC_CHANNELS.playlistsDeleteLocalData, z.tuple([playlistIdSchema]), ([id]) =>
    playlistsService.deletePlaylistLocalData(id)
  )
}
