import type { ProblemPlatform } from './problem'

/** Coding platforms that can be recognized from explicit problem links. */
export type CodingProblemPlatform = Extract<
  ProblemPlatform,
  'leetcode' | 'geeksforgeeks' | 'code360'
>

export type VideoAvailability = 'available' | 'unavailable' | 'unknown'

export interface YouTubeConfigStatus {
  /** True when an API key is configured. This is not a connectivity check. */
  configured: boolean
}

/** Result of a user-triggered connectivity check. Never includes the API key. */
export interface YouTubeConnectionStatus {
  connected: boolean
  message: string
}

export interface ParsedYouTubePlaylistUrl {
  playlistId: string
  playlistUrl: string
}

/** An explicit problem reference found in video text. Not a confirmed match. */
export interface ExtractedProblemLink {
  originalUrl: string
  canonicalUrl: string
  platform: CodingProblemPlatform
}

export interface YouTubePlaylistEntry {
  playlistItemId: string
  videoId: string | null
  videoUrl: string | null
  originalTitle: string | null
  position: number | null
  availability: VideoAvailability
  unavailableReason: string | null
  explicitProblemLinks: ExtractedProblemLink[]
}

export interface YouTubePlaylistResult {
  playlistId: string
  playlistUrl: string
  title: string | null
  reportedItemCount: number | null
  /** ISO-8601 timestamp of the retrieval. */
  fetchedAt: string
  /** False when the safety limit stopped pagination before the end. */
  isComplete: boolean
  incompleteReason: string | null
  items: YouTubePlaylistEntry[]
}
