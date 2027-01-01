import 'lite-youtube-embed'
import 'lite-youtube-embed/src/lite-yt-embed.css'
import { useEffect, useRef } from 'react'
import { isValidYouTubeVideoId } from '@shared/youtube-video'
import { APP_REFERRER } from '@shared/app-identity'

interface LiteYouTubeElement extends HTMLElement {
  createBasicIframe?: () => HTMLIFrameElement
}

const LiteYouTubeClass = customElements.get('lite-youtube') as
  (CustomElementConstructor & { prototype: LiteYouTubeElement }) | undefined

// Keep the package's lazy placeholder, poster and click behavior, but harden the
// iframe it creates. The package creates a plain iframe without a sandbox
// attribute; the renderer exposes the validated window.api bridge, so remote
// YouTube content stays sandboxed and cannot open popups or navigate the app.
if (LiteYouTubeClass) {
  const original = LiteYouTubeClass.prototype.createBasicIframe
  if (original) {
    LiteYouTubeClass.prototype.createBasicIframe = function patchedCreateIframe(
      this: LiteYouTubeElement
    ): HTMLIFrameElement {
      const iframe = original.call(this)
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation')
      iframe.allow =
        'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen'
      iframe.allowFullscreen = true
      iframe.referrerPolicy = 'strict-origin-when-cross-origin'
      return iframe
    }
  }
}

/**
 * Lazy YouTube facade. Only the poster and play button render until the user
 * activates playback. One active player exists at a time because the component
 * is mounted only on the study workspace for the current video.
 */
export function LiteYouTubePlayer({
  videoId,
  title,
  className
}: {
  videoId: string
  title: string
  className?: string
}): React.JSX.Element | null {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    return () => {
      // Leaving the workspace releases fullscreen and the active player.
      if (document.fullscreenElement && container?.contains(document.fullscreenElement)) {
        void document.exitFullscreen().catch(() => undefined)
      }
    }
  }, [])

  if (!isValidYouTubeVideoId(videoId)) return null
  return (
    <div ref={containerRef} className={className}>
      <lite-youtube
        key={videoId}
        videoid={videoId}
        playlabel={`Play ${title}`}
        title={title}
        params={`rel=0&modestbranding=1&widget_referrer=${encodeURIComponent(APP_REFERRER)}`}
        className="block"
      />
    </div>
  )
}
