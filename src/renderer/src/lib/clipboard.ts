interface ClipboardBridge {
  copyText: (
    text: string
  ) => Promise<{ ok: true; data: unknown } | { ok: false; error: { message: string } }>
}

/**
 * Copy text through the validated preload API and show a short toast.
 * Never opens an external browser and never changes the current page.
 */
export async function copyTextWithToast(
  text: string,
  successMessage: string,
  addToast: (message: string, tone?: 'info' | 'error') => void
): Promise<boolean> {
  const value = text.trim()
  if (!value) {
    addToast('Nothing to copy.', 'error')
    return false
  }
  try {
    const bridge = (window as unknown as { api: ClipboardBridge }).api
    const response = await bridge.copyText(value)
    if (response.ok) {
      addToast(successMessage)
      return true
    }
    addToast(response.error.message || 'Could not copy.', 'error')
    return false
  } catch {
    addToast('Could not copy.', 'error')
    return false
  }
}

export const CLIPBOARD_MESSAGES = {
  problemUrl: 'Problem URL copied.',
  tutorialUrl: 'Tutorial URL copied.',
  playlistUrl: 'Playlist URL copied.',
  problemTitle: 'Problem title copied.',
  categoryName: 'Category name copied.',
  playlistName: 'Playlist name copied.',
  videoUrl: 'Video URL copied.',
  videoTitle: 'Video title copied.'
} as const
