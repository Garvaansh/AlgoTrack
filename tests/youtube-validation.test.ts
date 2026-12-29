import { describe, expect, it } from 'vitest'
import { parseYouTubePlaylistUrl } from '../src/shared/youtube'
import { youtubePlaylistUrlSchema } from '../src/shared/schemas/youtube'

describe('parseYouTubePlaylistUrl', () => {
  it('parses standard, www, mobile, watch, and short playlist URLs', () => {
    const inputs = [
      'https://www.youtube.com/playlist?list=PLExample123',
      'https://youtube.com/playlist?list=PLExample123',
      'https://m.youtube.com/playlist?list=PLExample123',
      'https://www.youtube.com/watch?v=example1234&list=PLExample123',
      'https://youtu.be/example1234?list=PLExample123',
      '  https://www.youtube.com/playlist?list=PLExample123  '
    ]
    for (const input of inputs) {
      expect(parseYouTubePlaylistUrl(input)).toEqual({
        playlistId: 'PLExample123',
        playlistUrl: 'https://www.youtube.com/playlist?list=PLExample123'
      })
    }
  })

  it('accepts identifiers that do not start with PL and valid URL-safe characters', () => {
    for (const id of ['UUExample123', 'OLAK5uy_k-ab123', 'RDExample123', 'LL']) {
      expect(parseYouTubePlaylistUrl(`https://www.youtube.com/playlist?list=${id}`)).toEqual({
        playlistId: id,
        playlistUrl: `https://www.youtube.com/playlist?list=${id}`
      })
    }
  })

  it('rejects URLs without a usable playlist identifier', () => {
    const invalid = [
      '',
      '   ',
      'https://www.youtube.com/playlist',
      'https://www.youtube.com/playlist?list=',
      'https://www.youtube.com/playlist?list=%20',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&foo=bar',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://www.youtube.com/playlist?list=PL%2Fbad',
      'https://www.youtube.com/playlist?list=PLbad%20id',
      `https://www.youtube.com/playlist?list=${'a'.repeat(129)}`
    ]
    for (const input of invalid) {
      expect(parseYouTubePlaylistUrl(input)).toBeNull()
    }
  })

  it('rejects conflicting or duplicate playlist parameters', () => {
    expect(
      parseYouTubePlaylistUrl(
        'https://www.youtube.com/playlist?list=PLFirst&list=PLSecond'
      )
    ).toBeNull()
    expect(
      parseYouTubePlaylistUrl('https://www.youtube.com/playlist?list=PLFirst&list=PLFirst')
    ).toBeNull()
  })

  it('rejects unsafe schemes, malformed input, deceptive hosts, and credentials', () => {
    const invalid = [
      'javascript:alert(1)//?list=PLExample123',
      'file:///etc/passwd?list=PLExample123',
      'ftp://www.youtube.com/playlist?list=PLExample123',
      'not a url',
      'https://youtube.com.example.org/playlist?list=PLExample123',
      'https://evil-youtube.com/playlist?list=PLExample123',
      'https://www.youtube.com.evil.example/playlist?list=PLExample123',
      'https://user:pass@www.youtube.com/playlist?list=PLExample123',
      'https://user@www.youtube.com/playlist?list=PLExample123',
      'https://youtube-nocookie.com/playlist?list=PLExample123'
    ]
    for (const input of invalid) {
      expect(parseYouTubePlaylistUrl(input)).toBeNull()
    }
  })

  it('rejects arbitrary YouTube pages and malformed short links', () => {
    const invalid = [
      'https://www.youtube.com/results?search_query=dsa&list=PLExample123',
      'https://www.youtube.com/channel/UC123?list=PLExample123',
      'https://www.youtube.com/shorts/example1234?list=PLExample123',
      'https://youtu.be/playlist?list=PLExample123',
      'https://youtu.be/short?list=PLExample123'
    ]
    for (const input of invalid) {
      expect(parseYouTubePlaylistUrl(input)).toBeNull()
    }
  })
})

describe('youtubePlaylistUrlSchema', () => {
  it('trims and accepts valid playlist URLs', () => {
    expect(
      youtubePlaylistUrlSchema.parse('  https://www.youtube.com/playlist?list=PLExample123  ')
    ).toBe('https://www.youtube.com/playlist?list=PLExample123')
  })

  it('rejects missing, non-text, and invalid URLs', () => {
    for (const value of [
      undefined,
      null,
      123,
      '',
      '   ',
      'not a url',
      'https://example.com/playlist?list=PLExample123',
      'https://www.youtube.com/watch?v=example1234',
      'javascript:alert(1)'
    ]) {
      expect(youtubePlaylistUrlSchema.safeParse(value).success).toBe(false)
    }
  })
})
