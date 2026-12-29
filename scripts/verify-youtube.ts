import { join } from 'path'
import { loadEnvFiles, resetConfigCache } from '../src/main/config/env'
import { AppError } from '../src/main/errors'
import { parseYouTubePlaylistUrl } from '../src/shared/youtube'
import {
  fetchPlaylist,
  getYouTubeConfigurationStatus
} from '../src/main/services/youtube/playlists'

/**
 * Optional live verification. Calls the real YouTube Data API with the key from .env.
 * Prints minimal diagnostics. Never prints the API key or raw descriptions.
 * Does not write files or database rows.
 */
async function main(): Promise<void> {
  const input = process.argv.slice(2).join(' ').trim()
  if (!input) {
    console.error('Usage: npm run verify:youtube -- <public playlist URL>')
    process.exitCode = 1
    return
  }

  loadEnvFiles([join(process.cwd(), '.env')])
  resetConfigCache()

  if (!getYouTubeConfigurationStatus().configured) {
    console.error('YOUTUBE_API_KEY is not set in .env. Live verification was not run.')
    process.exitCode = 1
    return
  }

  const parsed = parseYouTubePlaylistUrl(input)
  if (!parsed) {
    console.error('Invalid YouTube playlist URL.')
    process.exitCode = 1
    return
  }

  try {
    const result = await fetchPlaylist(parsed.playlistUrl)
    console.log(`Playlist: ${result.title ?? '(no title)'}`)
    console.log(`Playlist ID: ${result.playlistId}`)
    console.log(`Reported item count: ${result.reportedItemCount ?? 'unknown'}`)
    console.log(`Fetched at: ${result.fetchedAt}`)
    console.log(
      `Complete: ${result.isComplete}${result.incompleteReason ? ` (${result.incompleteReason})` : ''}`
    )
    console.log(`Entries: ${result.items.length}`)
    for (const entry of result.items) {
      const reason = entry.unavailableReason ? ` reason=${entry.unavailableReason}` : ''
      const title = entry.originalTitle ?? '(no title)'
      console.log(
        `  #${entry.position ?? '?'} ${entry.playlistItemId} video=${entry.videoId ?? 'none'} ${entry.availability}${reason} title="${title}"`
      )
      for (const link of entry.explicitProblemLinks) {
        console.log(`      ${link.platform}: ${link.originalUrl} -> ${link.canonicalUrl}`)
      }
    }
    console.log('No database records were modified.')
  } catch (error) {
    if (error instanceof AppError) {
      console.error(`[${error.code}] ${error.message}`)
    } else {
      console.error('Verification failed with an unexpected error.')
    }
    process.exitCode = 1
  }
}

void main()
