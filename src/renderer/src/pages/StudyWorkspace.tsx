import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheck,
  Copy,
  ExternalLink,
  ListVideo
} from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/primitives'
import { ContextMenu, useContextMenu } from '@/components/ui/action-menu'
import { LiteYouTubePlayer } from '@/components/playlists/LiteYouTubePlayer'
import { buildWatchUrl, isValidYouTubeVideoId } from '@shared/youtube-video'
import type { StudyLocation } from '@/lib/navigation'
import type { PlaylistDetail, PlaylistEntryView } from '@shared/types/playlist'
import type { ProblemWithRelations } from '@shared/types/problem'
import { CLIPBOARD_MESSAGES, copyTextWithToast } from '@/lib/clipboard'
import { solvedActionLabel, videoContextActions, watchedActionLabel } from '@/lib/context-actions'
import { cn } from '@/lib/utils'

export function StudyWorkspace({ location }: { location: StudyLocation }): React.JSX.Element {
  const embeddedPlayback = useAppStore((state) => state.embeddedPlayback)
  const dataVersion = useAppStore((state) => state.dataVersion)
  const openTutorial = useAppStore((state) => state.openTutorial)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const refreshPlaylists = useAppStore((state) => state.refreshPlaylists)
  const addToast = useAppStore((state) => state.addToast)

  const [detail, setDetail] = useState<PlaylistDetail | null>(null)
  const [problemRecord, setProblemRecord] = useState<{
    id: string
    data: ProblemWithRelations
  } | null>(null)
  const [busy, setBusy] = useState<'watch' | 'solve' | null>(null)

  const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu()
  const { playlistId, entryId, problemId, videoId, title } = location

  useEffect(() => {
    if (!playlistId) return
    let cancelled = false
    window.api.playlists
      .getDetail(playlistId)
      .then((response) => {
        if (cancelled) return
        if (response.ok) setDetail(response.data)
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
        if (response.ok) setProblemRecord({ id: problemId, data: response.data })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [problemId])

  const problem = problemRecord && problemRecord.id === problemId ? problemRecord.data : null

  const queue: PlaylistEntryView[] = detail?.entries ?? []
  const currentIndex = queue.findIndex(
    (entry) => (entryId && entry.id === entryId) || (!entryId && entry.videoId === videoId)
  )
  const currentEntry = currentIndex >= 0 ? queue[currentIndex] : null
  const previousEntry = currentIndex > 0 ? queue[currentIndex - 1] : null
  const nextEntry =
    currentIndex >= 0 && currentIndex < queue.length - 1 ? queue[currentIndex + 1] : null

  const validVideo = isValidYouTubeVideoId(videoId)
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

  const updateEntry = (entry: PlaylistEntryView): void => {
    setDetail((previous) =>
      previous
        ? {
            ...previous,
            entries: previous.entries.map((item) => (item.id === entry.id ? entry : item))
          }
        : previous
    )
  }

  const setEntryWatched = async (entry: PlaylistEntryView, watched: boolean): Promise<void> => {
    try {
      const response = await window.api.playlists.setEntryWatched({
        entryId: entry.id,
        watched
      })
      if (response.ok) {
        updateEntry(response.data)
        void refreshPlaylists()
      } else {
        addToast(response.error.message, 'error')
      }
    } catch {
      addToast('Could not update watched state.', 'error')
    }
  }

  const setProblemSolved = async (id: string, isSolved: boolean): Promise<void> => {
    try {
      const response = await window.api.problems.setSolved({ id, isSolved })
      if (response.ok) {
        setDetail((previous) =>
          previous
            ? {
                ...previous,
                entries: previous.entries.map((item) =>
                  item.problemId === id ? { ...item, isSolved: response.data.isSolved } : item
                )
              }
            : previous
        )
        setProblemRecord((previous) =>
          previous && previous.id === id
            ? {
                id: previous.id,
                data: {
                  ...previous.data,
                  isSolved: response.data.isSolved,
                  solvedAt: response.data.solvedAt
                }
              }
            : previous
        )
        await refreshCore()
      } else {
        addToast(response.error.message, 'error')
      }
    } catch {
      addToast('Could not update completion state.', 'error')
    }
  }

  const toggleWatched = async (entry: PlaylistEntryView | null): Promise<void> => {
    if (!entry || busy) return
    setBusy('watch')
    try {
      await setEntryWatched(entry, !entry.isWatched)
    } finally {
      setBusy(null)
    }
  }

  const toggleSolved = async (): Promise<void> => {
    if (!problemId || busy) return
    setBusy('solve')
    try {
      const isSolved = currentEntry?.isSolved ?? problem?.isSolved ?? false
      await setProblemSolved(problemId, !isSolved)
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

  const copy = (text: string | null | undefined, message: string): void => {
    if (!text) return
    void copyTextWithToast(text, message, addToast)
  }

  const openEntryMenu = (event: React.MouseEvent<HTMLElement>, entry: PlaylistEntryView): void => {
    const actions = videoContextActions({
      hasVideo: Boolean(entry.videoId),
      hasProblem: Boolean(entry.problemId),
      hasProblemUrl: Boolean(entry.problemUrl)
    })
    const items = actions.map((action) => {
      switch (action) {
        case 'playVideo':
          return {
            label: 'Play video',
            icon: <ListVideo className="size-3.5" aria-hidden="true" />,
            onSelect: () => openEntry(entry)
          }
        case 'openOnYouTube':
          return {
            label: 'Open on YouTube',
            icon: <ExternalLink className="size-3.5" aria-hidden="true" />,
            onSelect: () => {
              const url = entry.videoUrl ?? (entry.videoId ? buildWatchUrl(entry.videoId) : null)
              if (url) void openExternal(url)
            }
          }
        case 'copyVideoUrl':
          return {
            label: 'Copy video URL',
            icon: <Copy className="size-3.5" aria-hidden="true" />,
            onSelect: () => copy(entry.videoUrl, CLIPBOARD_MESSAGES.videoUrl)
          }
        case 'copyVideoTitle':
          return {
            label: 'Copy video title',
            icon: <Copy className="size-3.5" aria-hidden="true" />,
            onSelect: () => copy(entry.problemTitle ?? entry.title, CLIPBOARD_MESSAGES.videoTitle)
          }
        case 'toggleWatched':
          return {
            label: watchedActionLabel(entry.isWatched),
            icon: entry.isWatched ? (
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
            ) : (
              <Circle className="size-3.5" aria-hidden="true" />
            ),
            onSelect: () => void setEntryWatched(entry, !entry.isWatched)
          }
        case 'toggleSolved':
          return {
            label: solvedActionLabel(entry.isSolved === true),
            icon: <CircleCheck className="size-3.5" aria-hidden="true" />,
            onSelect: () =>
              entry.problemId && void setProblemSolved(entry.problemId, !(entry.isSolved === true))
          }
        case 'openProblem':
          return {
            label: 'Open problem',
            icon: <ExternalLink className="size-3.5" aria-hidden="true" />,
            onSelect: () => entry.problemUrl && void openExternal(entry.problemUrl)
          }
        case 'copyProblemUrl':
          return {
            label: 'Copy problem URL',
            icon: <Copy className="size-3.5" aria-hidden="true" />,
            onSelect: () => copy(entry.problemUrl, CLIPBOARD_MESSAGES.problemUrl)
          }
        default:
          return null
      }
    })
    openContextMenu(
      event,
      items.filter((item): item is NonNullable<typeof item> => Boolean(item)),
      'Video actions'
    )
  }

  const displayTitle = problem?.title ?? location.problemTitle ?? title ?? 'Tutorial'
  const secondaryTitle = (() => {
    const youtubeTitle = location.youtubeTitle ?? currentEntry?.title ?? null
    return youtubeTitle && youtubeTitle !== displayTitle ? youtubeTitle : null
  })()
  const problemUrl = problem?.problemUrl ?? currentEntry?.problemUrl ?? null
  const isWatched = currentEntry?.isWatched ?? false
  const isSolved = currentEntry?.isSolved ?? problem?.isSolved ?? false
  const hasProblem = Boolean(problemId || currentEntry?.problemId)

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
      <div className="mx-auto grid w-full max-w-[1800px] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="flex min-w-0 flex-col gap-2.5" aria-label="Tutorial player">
          <div className="aspect-video w-full overflow-hidden rounded-md border border-border-subtle bg-black">
            {embeddedPlayback && validVideo ? (
              <LiteYouTubePlayer videoId={videoId} title={displayTitle} className="h-full w-full" />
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
              {displayTitle}
            </h1>
            {secondaryTitle && (
              <p className="mt-0.5 break-words text-xs text-muted-foreground">{secondaryTitle}</p>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {currentEntry && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy !== null}
                  onClick={() => void toggleWatched(currentEntry)}
                  aria-pressed={isWatched}
                >
                  {isWatched ? (
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  ) : (
                    <Circle className="size-3.5" aria-hidden="true" />
                  )}
                  {isWatched ? 'Watched' : 'Mark watched'}
                </Button>
              )}
              {hasProblem && (
                <Button
                  size="sm"
                  variant={isSolved ? 'secondary' : 'primary'}
                  disabled={busy !== null}
                  onClick={() => void toggleSolved()}
                  aria-pressed={isSolved}
                >
                  <CircleCheck className="size-3.5" aria-hidden="true" />
                  {isSolved ? 'Solved' : 'Mark solved'}
                </Button>
              )}
              {problemUrl && (
                <Button size="sm" variant="secondary" onClick={() => void openExternal(problemUrl)}>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  Open problem
                </Button>
              )}
              {problemUrl && (
                <Button
                  size="iconSm"
                  variant="ghost"
                  aria-label="Copy problem URL"
                  title="Copy problem URL"
                  onClick={() => copy(problemUrl, CLIPBOARD_MESSAGES.problemUrl)}
                >
                  <Copy className="size-3.5" aria-hidden="true" />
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
          </div>
        </section>

        {playlistId && (
          <aside
            aria-label="Playlist queue"
            className="flex max-h-[320px] min-h-0 flex-col overflow-hidden rounded-md border border-border-subtle bg-card lg:sticky lg:top-0 lg:max-h-[calc(100vh-130px)]"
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
                  const label = entry.problemTitle ?? entry.title
                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        disabled={!entry.videoId}
                        onClick={() => openEntry(entry)}
                        onContextMenu={(event) => openEntryMenu(event, entry)}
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
                            title={label ?? 'Untitled video'}
                          >
                            {label ??
                              (entry.detailsAvailable
                                ? 'Untitled video'
                                : 'Details expired — resync')}
                          </span>
                          {entry.problemTitle && entry.title && (
                            <span
                              className="block truncate text-[10px] text-subtle-foreground"
                              title={entry.title}
                            >
                              {entry.title}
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
      <ContextMenu state={contextMenu} onClose={closeContextMenu} />
    </div>
  )
}
