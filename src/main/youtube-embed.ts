import type { Session } from 'electron'
import { APP_REFERRER } from '../shared/app-identity'

/**
 * Only the embedded player documents need a referrer. Subresources loaded by the
 * iframe already send the YouTube origin as their referrer.
 */
export const YOUTUBE_EMBED_URL_PATTERNS = [
  'https://www.youtube-nocookie.com/embed/*',
  'https://www.youtube.com/embed/*'
]

const SUPPRESSED_REFERRER = /^(?:file:|about:|data:|null$)/i

/**
 * Packaged AlgoTrack loads its renderer from file://, which sends no Referer.
 * YouTube rejects those player requests with error 153. Return updated headers
 * only when the embed request has no usable referrer; development builds keep
 * their own HTTP origin.
 */
export function withYoutubeEmbedReferer(
  requestHeaders: Record<string, string>
): Record<string, string> | null {
  const refererKeys = Object.keys(requestHeaders).filter((name) => name.toLowerCase() === 'referer')
  const existing = refererKeys.length > 0 ? requestHeaders[refererKeys[0]]?.trim() : ''
  if (existing && !SUPPRESSED_REFERRER.test(existing)) return null

  const headers: Record<string, string> = { ...requestHeaders }
  for (const key of refererKeys) delete headers[key]
  headers['Referer'] = APP_REFERRER
  return headers
}

/**
 * Install the narrowly scoped player referrer rule on the default session.
 * The official YouTube requirements ask desktop apps to identify the embedded
 * player with their registered app ID as an HTTPS referrer.
 */
export function installYoutubeEmbedReferrer(ses: Session): void {
  ses.webRequest.onBeforeSendHeaders({ urls: YOUTUBE_EMBED_URL_PATTERNS }, (details, callback) => {
    const headers = withYoutubeEmbedReferer(details.requestHeaders)
    callback(headers ? { requestHeaders: headers } : {})
  })
}
