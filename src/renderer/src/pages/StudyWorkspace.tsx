import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheck,
  ExternalLink,
  ListVideo
} from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/primitives'
import { buildEmbedUrl, buildWatchUrl, isValidYouTubeVideoId } from '@shared/youtube-video'
import type { StudyLocation } from '@/lib/navigation'
import type { PlaylistDetail, PlaylistEntryView } from '@shared/types/playlist'
import type { ProblemWithRelations } from '@shared/types/problem'
import { cn } from '@/lib/utils'

export function StudyWorkspace({ location }: { location: StudyLocation }): React.JSX.Element {
  const embeddedPlayback = useAppStore((state) => state.embeddedPlayback)
  const dataVersion = useAppStore((state) => state.dataVersion)
  const openTutorial = useAppStore((state) => state.openTutorial)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const refreshPlaylists = useAppStore((state) => state.refreshPlaylists)
  const addToast = useAppStore((state) => state.addToast)

  const [detail, setDetail] = useState<PlaylistDetail | null>(null)
  const [problem, setProblem] = useState<ProblemWithRelations | null>(null)
  const [watched, setWatched] = useState<boolean | null>(null)
  const [solved, setSolved] = useState<boolean | null>(null)
  const [busy, setBusy] = useState<'watch' | 'solve' | null>(null)

  const { playlistId, entryId, problemId, videoId, title } = location

  useEffect(() => {
    if (!playlistId) return
    let cancelled = false
    window.api.playlists
      .getDetail(playlistId)
      .then((response) => {
        if (cancelled) return
        if (response.ok) {
          setDetail(response.data)
          const current = response.data.entries.find(
            (entry) => (entryId && entry.id === entryId) || (!entryId && entry.videoId === videoId)
          )
          if (current) {
            setWatched(current.isWatched)
            if (current.isSolved !== null) setSolved(current.isSolved)
          }
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [playlistId, entryId, videoId, dataVersion])

  useEffect(() => {
    if (!problemId) return
    let cancelled = false
    window.api.problems
      .get(problemId)
      .then((response) => {
        if (cancelled) return
        if (response.ok) {
          setProblem(response.data)
          setSolved(response.data.isSolved)
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [problemId])

  const queue: PlaylistEntryView[] = detail?.entries ?? []
  const currentIndex = queue.findIndex(
    (entry) => (entryId && entry.id === entryId) || (!entryId && entry.videoId === videoId)
  )
  const currentEntry = currentIndex >= 0 ? queue[currentIndex] : null
  const previousEntry = currentIndex > 0 ? queue[currentIndex - 1] : null
  const nextEntry =
    currentIndex >= 0 && currentIndex < queue.length - 1 ? queue[currentIndex + 1] : null

  const validVideo = isValidYouTubeVideoId(videoId)
  const embedUrl = embeddedPlayback && validVideo ? buildEmbedUrl(videoId) : null
  const externalUrl = location.videoUrl || buildWatchUrl(videoId) || null

  const openEntry = (entry: PlaylistEntryView): void => {
    if (!entry.videoId) return
    void openTutorial({
      videoUrl: entry.videoUrl,
      videoId: entry.videoId,
      title: entry.title ?? entry.problemTitle ?? 'Tutorial',
      problemId: entry.problemId,
      problemTitle: entry.problemTitle,
      playlistId: location.playlistId,
      entryId: entry.id
    })
  }

  const toggleWatched = async (): Promise<void> => {
    if (!currentEntry || busy) return
    const next = !(watched ?? currentEntry.isWatched)
    setBusy('watch')
    try {
      const response = await window.api.playlists.setEntryWatched({
        entryId: currentEntry.id,
        watched: next
      })
      if (response.ok) {
        setWatched(response.data.isWatched)
        setDetail((previous) =>
          previous
            ? {
                ...previous,
                entries: previous.entries.map((entry) =>
                  entry.id === currentEntry.id ? response.data : entry
                )
              }
            : previous
        )
        void refreshPlaylists()
      } else {
        addToast(response.error.message, 'error')
      }
    } catch {
      addToast('Could not update watched state.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const toggleSolved = async (): Promise<void> => {
    if (!problemId || busy) return
    const next = !(solved ?? problem?.isSolved ?? false)
    setBusy('solve')
    try {
      const response = await window.api.problems.setSolved({ id: problemId, isSolved: next })
      if (response.ok) {
        setSolved(response.data.isSolved)
        setProblem((previous) =>
          previous
            ? { ...previous, isSolved: response.data.isSolved, solvedAt: response.data.solvedAt }
            : previous
        )
        await refreshCore()
      } else {
        addToast(response.error.message, 'error')
      }
    } catch {
      addToast('Could not update completion state.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const openExternal = async (url: string): Promise<void> => {
    try {
      const response = await window.api.openExternalUrl(url)
      if (!response.ok) addToast(response.error.message, 'error')
    } catch {
      addToast('Could not open the link.', 'error')
    }
  }

  const resolvedTitle = title || problem?.title || 'Tutorial'
  const problemTitle = problem?.title ?? location.problemTitle ?? null
  const isWatched = watched ?? currentEntry?.isWatched ?? false
  const isSolved = solved ?? problem?.isSolved ?? false

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto grid w-full max-w-[1500px] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="flex min-w-0 flex-col gap-2.5" aria-label="Tutorial player">
          <div className="aspect-video w-full overflow-hidden rounded-md border border-border-subtle bg-black">
            {embedUrl ? (
              <iframe
                key={videoId}
                src={embedUrl}
                title={`YouTube tutorial: ${resolvedTitle}`}
                className="size-full border-0"
                allow="encrypted-media; fullscreen; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
              />
            ) : (
              <div className="flex size-full items-center justify-center p-4">
                <div className="max-w-md">
                  <Notice
                    tone="info"
                    title={
                      embeddedPlayback
                        ? 'This tutorial cannot play in AlgoTrack'
                        : 'In-app playback is off'
                    }
                    actions={
                      externalUrl ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void openExternal(externalUrl)}
                        >
                          <ExternalLink className="size-3.5" aria-hidden="true" />
                          Open on YouTube
                        </Button>
                      ) : undefined
                    }
                  >
                    <p>
                      {embeddedPlayback
                        ? 'The video identifier is not valid. Open the tutorial on YouTube instead.'
                        : 'Open the tutorial on YouTube, or turn on in-app playback in Settings.'}
                    </p>
                  </Notice>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-md border border-border-subtle bg-card px-3 py-2.5">
            <h1 className="break-words text-[15px] font-semibold text-foreground">
              {resolvedTitle}
            </h1>
            {problemTitle && problemTitle !== resolvedTitle && (
              <p className="mt-0.5 break-words text-xs text-muted-foreground">{problemTitle}</p>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {problemId && (
                <Button
                  size="sm"
                  variant={isSolved ? 'secondary' : 'primary'}
                  disabled={busy !== null}
                  onClick={() => void toggleSolved()}
                  aria-pressed={isSolved}
                >
                  <CircleCheck className="size-3.5" aria-hidden="true" />
                  {isSolved ? 'Mark unsolved' : 'Mark solved'}
                </Button>
              )}
              {currentEntry && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy !== null}
                  onClick={() => void toggleWatched()}
                  aria-pressed={isWatched}
                >
                  {isWatched ? (
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  ) : (
                    <Circle className="size-3.5" aria-hidden="true" />
                  )}
                  {isWatched ? 'Mark unwatched' : 'Mark watched'}
                </Button>
              )}
              {problem?.problemUrl && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void openExternal(problem.problemUrl as string)}
                >
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  Open problem
                </Button>
              )}
              {externalUrl && (
                <Button size="sm" variant="ghost" onClick={() => void openExternal(externalUrl)}>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  Open on YouTube
                </Button>
              )}
              <span className="ml-auto flex items-center gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!previousEntry}
                  onClick={() => previousEntry && openEntry(previousEntry)}
                >
                  <ChevronLeft className="size-3.5" aria-hidden="true" />
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!nextEntry}
                  onClick={() => nextEntry && openEntry(nextEntry)}
                >
                  Next
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </Button>
              </span>
            </div>
            <p className="mt-2 text-[10px] text-subtle-foreground">
              Watched is local study progress. Solved is shared with every view in AlgoTrack. They
              do not change each other.
            </p>
          </div>
        </section>

        {playlistId && (
          <aside
            aria-label="Playlist queue"
            className="flex max-h-[calc(100vh-140px)] min-h-0 flex-col overflow-hidden rounded-md border border-border-subtle bg-card"
          >
            <div className="flex shrink-0 items-center gap-1.5 border-b border-border-subtle px-3 py-2 text-xs font-medium text-foreground">
              <ListVideo className="size-3.5" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">Playlist queue</span>
              {queue.length > 0 && (
                <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                  {Math.max(1, currentIndex + 1)}/{queue.length}
                </span>
              )}
            </div>
            {queue.length === 0 ? (
              <p className="p-3 text-xs text-muted-foreground">
                {playlistId && !detail
                  ? 'Loading playlist order...'
                  : 'Playlist order is not loaded. Resync the playlist or return to its page.'}
              </p>
            ) : (
              <ul className="min-h-0 flex-1 overflow-y-auto p-1">
                {queue.map((entry, index) => {
                  const active = entry.id === currentEntry?.id
                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        disabled={!entry.videoId}
                        onClick={() => openEntry(entry)}
                        aria-current={active ? 'true' : undefined}
                        className={cn(
                          'flex w-full cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                          active ? 'bg-selected text-foreground' : 'hover:bg-hover'
                        )}
                      >
                        <span className="w-5 shrink-0 pt-0.5 text-right font-mono text-[10px] text-subtle-foreground tabular-nums">
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={cn(
                              'block truncate',
                              active ? 'font-medium text-foreground' : 'text-muted-foreground'
                            )}
                            title={entry.title ?? entry.problemTitle ?? 'Untitled video'}
                          >
                            {entry.title ??
                              entry.problemTitle ??
                              (entry.detailsAvailable
                                ? 'Untitled video'
                                : 'Details expired — resync')}
                          </span>
                          {entry.problemTitle && entry.title && (
                            <span className="block truncate text-[10px] text-subtle-foreground">
                              {entry.problemTitle}
                            </span>
                          )}
                        </span>
                        {entry.isWatched && (
                          <CheckCircle2
                            className="mt-0.5 size-3 shrink-0 text-foreground"
                            aria-label="Watched"
                          />
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}
