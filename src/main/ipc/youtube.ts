import { z } from 'zod'
import { IPC_CHANNELS } from '../../shared/ipc'
import { youtubePlaylistUrlSchema } from '../../shared/schemas/youtube'
import * as youtubeService from '../services/youtube/playlists'
import { testYouTubeConnection } from '../services/youtube/connection'
import { registerHandler } from './register'

export function registerYouTubeIpc(): void {
  registerHandler(IPC_CHANNELS.youtubeConfigurationStatus, z.tuple([]), () =>
    youtubeService.getYouTubeConfigurationStatus()
  )

  registerHandler(IPC_CHANNELS.youtubeTestConnection, z.tuple([]), () =>
    testYouTubeConnection()
  )

  registerHandler(
    IPC_CHANNELS.youtubeParsePlaylistUrl,
    z.tuple([youtubePlaylistUrlSchema]),
    ([url]) => youtubeService.parsePlaylistUrl(url)
  )

  registerHandler(
    IPC_CHANNELS.youtubeFetchPlaylist,
    z.tuple([youtubePlaylistUrlSchema]),
    ([url]) => youtubeService.fetchPlaylist(url)
  )
}
