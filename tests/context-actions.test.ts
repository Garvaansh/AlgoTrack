import { describe, expect, it, vi } from 'vitest'
import {
  categoryContextActions,
  playlistContextActions,
  problemContextActions,
  solvedActionLabel,
  videoContextActions,
  watchedActionLabel
} from '../src/renderer/src/lib/context-actions'
import { CLIPBOARD_MESSAGES, copyTextWithToast } from '../src/renderer/src/lib/clipboard'

describe('context menu action selection', () => {
  it('labels watched and solved toggles from current state', () => {
    expect(watchedActionLabel(false)).toBe('Mark watched')
    expect(watchedActionLabel(true)).toBe('Mark unwatched')
    expect(solvedActionLabel(false)).toBe('Mark solved')
    expect(solvedActionLabel(true)).toBe('Mark unsolved')
  })

  it('hides problem actions that do not apply to a problem', () => {
    const actions = problemContextActions({
      hasProblemUrl: false,
      hasTutorial: false,
      inSelectedCategory: false
    })
    expect(actions).not.toContain('openProblem')
    expect(actions).not.toContain('copyProblemUrl')
    expect(actions).not.toContain('watchTutorial')
    expect(actions).not.toContain('copyTutorialUrl')
    expect(actions).not.toContain('removeFromCategory')
    expect(actions).toContain('copyProblemTitle')
    expect(actions).toContain('deleteProblem')
  })

  it('adds contextual category removal only inside a category workspace', () => {
    const actions = problemContextActions({
      hasProblemUrl: true,
      hasTutorial: true,
      inSelectedCategory: true
    })
    expect(actions).toContain('removeFromCategory')
    expect(actions).toContain('openProblem')
    expect(actions).toContain('watchTutorial')
    expect(actions.indexOf('removeFromCategory')).toBeLessThan(actions.indexOf('deleteProblem'))
  })

  it('hides coding problem actions for standalone conceptual videos', () => {
    const actions = videoContextActions({
      hasVideo: true,
      hasProblem: false,
      hasProblemUrl: false
    })
    expect(actions).toContain('playVideo')
    expect(actions).toContain('copyVideoUrl')
    expect(actions).toContain('toggleWatched')
    expect(actions).not.toContain('toggleSolved')
    expect(actions).not.toContain('openProblem')
    expect(actions).not.toContain('copyProblemUrl')
  })

  it('offers independent playlist import and resync actions without merging them', () => {
    const actions = playlistContextActions(true)
    expect(actions).toContain('resync')
    expect(actions).toContain('importProblems')
    expect(actions.indexOf('resync')).toBeLessThan(actions.indexOf('importProblems'))
    expect(actions[actions.length - 1]).toBe('deleteLocalData')
    expect(playlistContextActions(false)).not.toContain('continueLearning')
    expect(playlistContextActions(false)).toContain('openPlaylist')
  })

  it('keeps destructive category deletion last', () => {
    const actions = categoryContextActions()
    expect(actions[0]).toBe('openCategory')
    expect(actions[actions.length - 1]).toBe('deleteCategory')
  })
})

describe('clipboard helper', () => {
  it('copies through the preload API and shows a concise toast', async () => {
    const copyText = vi.fn().mockResolvedValue({ ok: true, data: { copied: true } })
    vi.stubGlobal('window', { api: { copyText } })
    const addToast = vi.fn()
    const ok = await copyTextWithToast(
      '  https://leetcode.com/problems/two-sum/  ',
      CLIPBOARD_MESSAGES.problemUrl,
      addToast
    )
    expect(ok).toBe(true)
    expect(copyText).toHaveBeenCalledWith('https://leetcode.com/problems/two-sum/')
    expect(addToast).toHaveBeenCalledWith('Problem URL copied.')
    vi.unstubAllGlobals()
  })

  it('handles missing payloads and failures gracefully', async () => {
    const addToast = vi.fn()
    expect(await copyTextWithToast('   ', CLIPBOARD_MESSAGES.playlistUrl, addToast)).toBe(false)
    expect(addToast).toHaveBeenCalledWith('Nothing to copy.', 'error')

    vi.stubGlobal('window', {
      api: {
        copyText: vi
          .fn()
          .mockResolvedValue({ ok: false, error: { message: 'Clipboard unavailable.' } })
      }
    })
    addToast.mockClear()
    expect(
      await copyTextWithToast('https://youtu.be/x', CLIPBOARD_MESSAGES.videoUrl, addToast)
    ).toBe(false)
    expect(addToast).toHaveBeenCalledWith('Clipboard unavailable.', 'error')
    vi.unstubAllGlobals()
  })
})
