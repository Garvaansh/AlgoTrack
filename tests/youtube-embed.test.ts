import { describe, expect, it } from 'vitest'
import { YOUTUBE_EMBED_URL_PATTERNS, withYoutubeEmbedReferer } from '../src/main/youtube-embed'
import { APP_ID, APP_REFERRER } from '../src/shared/app-identity'

describe('YouTube embed referrer', () => {
  it('uses the stable application identity as an HTTPS referrer', () => {
    expect(APP_ID).toBe('com.algotrack.app')
    expect(APP_REFERRER).toBe('https://com.algotrack.app/')
  })

  it('adds the referrer when a packaged file:// request has none', () => {
    const headers = withYoutubeEmbedReferer({ Accept: 'text/html' })
    expect(headers).toEqual({ Accept: 'text/html', Referer: APP_REFERRER })
  })

  it('replaces a file:// referrer with the application referrer', () => {
    const headers = withYoutubeEmbedReferer({ referer: 'file:///app/out/renderer/index.html' })
    expect(headers).toEqual({ Referer: APP_REFERRER })
  })

  it('keeps a usable development HTTP referrer unchanged', () => {
    expect(withYoutubeEmbedReferer({ Referer: 'http://localhost:5173/' })).toBeNull()
    expect(withYoutubeEmbedReferer({ Referer: 'https://www.youtube.com/' })).toBeNull()
  })

  it('scopes the rule to embedded player documents only', () => {
    expect(YOUTUBE_EMBED_URL_PATTERNS).toEqual([
      'https://www.youtube-nocookie.com/embed/*',
      'https://www.youtube.com/embed/*'
    ])
  })
})
