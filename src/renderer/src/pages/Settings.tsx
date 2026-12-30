import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Database,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  RotateCw,
  ListVideo,
  ShieldCheck,
  Trash2
} from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'
import { Badge, Notice } from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { formatDateTime } from '@/lib/format'
import type { PlaylistSummary } from '@shared/types/playlist'
import type { YouTubeConnectionStatus } from '@shared/types/youtube'

export function Settings(): React.JSX.Element {
  const dbStatus = useAppStore((state) => state.dbStatus)
  const testDatabase = useAppStore((state) => state.testDatabase)
  const appVersion = useAppStore((state) => state.appVersion)
  const youtubeConfigured = useAppStore((state) => state.youtubeConfigured)
  const refreshYouTubeStatus = useAppStore((state) => state.refreshYouTubeStatus)
  const playlists = useAppStore((state) => state.playlists)
  const playlistsLoading = useAppStore((state) => state.playlistsLoading)
  const playlistsError = useAppStore((state) => state.playlistsError)
  const dataVersion = useAppStore((state) => state.dataVersion)
  const refreshPlaylists = useAppStore((state) => state.refreshPlaylists)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const navigate = useAppStore((state) => state.navigate)
  const addToast = useAppStore((state) => state.addToast)

  const [testingDb, setTestingDb] = useState(false)
  const [testingYoutube, setTestingYoutube] = useState(false)
  const [youtubeTest, setYoutubeTest] = useState<YouTubeConnectionStatus | null>(null)
  const [youtubeTestError, setYoutubeTestError] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<PlaylistSummary | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    void refreshYouTubeStatus()
    void refreshPlaylists()
  }, [refreshYouTubeStatus, refreshPlaylists, dataVersion])

  const runDbTest = async (): Promise<void> => {
    if (testingDb) return
    setTestingDb(true)
    try {
      const result = await testDatabase()
      addToast(
        result.connected ? 'Database connection succeeded.' : 'Database connection failed.',
        result.connected ? 'info' : 'error'
      )
    } finally {
      setTestingDb(false)
    }
  }

  const runYoutubeTest = async (): Promise<void> => {
    if (testingYoutube) return
    setTestingYoutube(true)
    setYoutubeTest(null)
    setYoutubeTestError(null)
    try {
      const response = await window.api.youtube.testConnection()
      if (response.ok) setYoutubeTest(response.data)
      else setYoutubeTestError(response.error.message)
    } catch {
      setYoutubeTestError('Could not run the YouTube connectivity check.')
    } finally {
      setTestingYoutube(false)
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

  const deleteLocalData = async (): Promise<void> => {
    if (!pendingDelete || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const response = await window.api.playlists.deleteLocalData(pendingDelete.id)
      if (response.ok) {
        addToast(
          `Deleted local YouTube data (${response.data.removedTutorialAssociations} playlist tutorial link(s) removed). Problems and progress stay.`
        )
        setPendingDelete(null)
        await refreshCore()
      } else {
        setDeleteError(response.error.message)
      }
    } catch {
      setDeleteError('The operation failed. Local playlist data was not deleted.')
    } finally {
      setDeleting(false)
    }
  }

  const youtubeStatusLabel =
    youtubeConfigured === null
      ? 'Status unknown'
      : youtubeConfigured
        ? 'Configured'
        : 'Not configured'

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 p-4">
      <header>
        <h1 className="text-base font-semibold">Settings</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Application information, local connections, privacy, and keyboard shortcuts.
        </p>
      </header>

      <section
        aria-labelledby="settings-about"
        className="rounded-md border border-border-subtle bg-card p-3"
      >
        <h2 id="settings-about" className="text-sm font-semibold">
          Application information
        </h2>
        <dl className="mt-2 grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-[180px_minmax(0,1fr)]">
          <dt className="text-muted-foreground">Application</dt>
          <dd className="text-foreground">AlgoTrack</dd>
          <dt className="text-muted-foreground">Version</dt>
          <dd className="font-mono text-[11px] text-foreground">{appVersion || '0.1.0'}</dd>
          <dt className="text-muted-foreground">Operation</dt>
          <dd className="text-muted-foreground">
            Local-first. Your categories, problems, progress, and playlist links live in your own
            PostgreSQL database. No account, cloud sync, analytics, or telemetry is used.
          </dd>
          <dt className="text-muted-foreground">License</dt>
          <dd className="text-muted-foreground">MIT</dd>
          <dt className="text-muted-foreground">Project links</dt>
          <dd className="text-muted-foreground">
            No project website or repository URL is configured in this build.
          </dd>
        </dl>
      </section>

      <section
        aria-labelledby="settings-database"
        className="flex flex-col gap-2 rounded-md border border-border-subtle bg-card p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="settings-database" className="flex items-center gap-1.5 text-sm font-semibold">
            <Database className="size-3.5" aria-hidden="true" />
            Database
          </h2>
          <Badge tone={dbStatus.state === 'connected' ? 'primary' : 'outline'}>
            {dbStatus.state === 'connected' ? (
              <CheckCircle2 className="size-3" aria-hidden="true" />
            ) : (
              <AlertCircle className="size-3" aria-hidden="true" />
            )}
            {dbStatus.state === 'connected'
              ? 'Connected'
              : dbStatus.state === 'checking'
                ? 'Checking'
                : 'Unavailable'}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">{dbStatus.message}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void runDbTest()} disabled={testingDb}>
            {testingDb ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCw className="size-3.5" aria-hidden="true" />
            )}
            Test database connection
          </Button>
          <Button variant="ghost" onClick={() => void refreshCore()}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Refresh local data
          </Button>
        </div>
        <ul className="list-disc space-y-1 pl-4 text-[11px] text-muted-foreground">
          <li>
            Connection settings come from the <span className="font-mono text-foreground">.env</span>{' '}
            file: DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASSWORD.
          </li>
          <li>
            Database credentials stay in the Electron main process. They are never returned to this
            window.
          </li>
          <li>
            Apply pending schema changes with{' '}
            <span className="font-mono text-foreground">npm run db:migrate</span>, then test again
            or restart the app.
          </li>
        </ul>
      </section>

      <section
        aria-labelledby="settings-youtube"
        className="flex flex-col gap-2 rounded-md border border-border-subtle bg-card p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="settings-youtube" className="flex items-center gap-1.5 text-sm font-semibold">
            <ListVideo className="size-3.5" aria-hidden="true" />
            YouTube API
          </h2>
          <Badge tone={youtubeConfigured ? 'primary' : 'outline'}>
            {youtubeConfigured ? (
              <CheckCircle2 className="size-3" aria-hidden="true" />
            ) : (
              <AlertCircle className="size-3" aria-hidden="true" />
            )}
            {youtubeStatusLabel}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          Configuration shows only whether YOUTUBE_API_KEY exists. It does not test the key. Local
          problem tracking works without YouTube.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => void runYoutubeTest()}
            disabled={testingYoutube || youtubeConfigured === false}
            title={
              youtubeConfigured === false
                ? 'Add YOUTUBE_API_KEY to .env and restart AlgoTrack first.'
                : undefined
            }
          >
            {testingYoutube ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCw className="size-3.5" aria-hidden="true" />
            )}
            Test YouTube connection
          </Button>
          <Button variant="ghost" onClick={() => void refreshYouTubeStatus()}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Refresh configuration status
          </Button>
        </div>
        {youtubeTest && (
          <Notice
            tone={youtubeTest.connected ? 'info' : 'warning'}
            title={youtubeTest.connected ? 'YouTube API reachable' : 'YouTube API check failed'}
          >
            <p>{youtubeTest.message}</p>
          </Notice>
        )}
        {youtubeTestError && (
          <Notice tone="error" title="YouTube API check failed">
            <p>{youtubeTestError}</p>
          </Notice>
        )}
        <ul className="list-disc space-y-1 pl-4 text-[11px] text-muted-foreground">
          <li>
            Enable YouTube Data API v3 in Google Cloud Console, create an API key, and set{' '}
            <span className="font-mono text-foreground">YOUTUBE_API_KEY</span> in{' '}
            <span className="font-mono text-foreground">.env</span>.
          </li>
          <li>
            AlgoTrack reads the key from <span className="font-mono text-foreground">.env</span> at
            startup. GUI key storage is not enabled in this version. Do not put keys in source
            control.
          </li>
          <li>
            The test button makes one lightweight YouTube Data API request and uses a small amount
            of quota. It never returns or logs the key.
          </li>
        </ul>
      </section>

      <section
        aria-labelledby="settings-appearance"
        className="rounded-md border border-border-subtle bg-card p-3"
      >
        <h2 id="settings-appearance" className="text-sm font-semibold">
          Appearance
        </h2>
        <p className="mt-1.5 text-xs text-muted-foreground">
          AlgoTrack uses one dark theme based on the indigo, purple, and magenta palette. Other
          themes and color presets are intentionally not included in this version.
        </p>
      </section>

      <section
        aria-labelledby="settings-privacy"
        className="flex flex-col gap-2 rounded-md border border-border-subtle bg-card p-3"
      >
        <h2 id="settings-privacy" className="flex items-center gap-1.5 text-sm font-semibold">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          Privacy, YouTube attribution, and local data
        </h2>
        <div className="text-xs text-muted-foreground">
          <p>
            <span className="font-medium text-foreground">YouTube attribution:</span> YouTube is the
            source of playlist metadata and video titles shown during import review. Playlist links
            and video links open on YouTube in your system browser. AlgoTrack does not embed a video
            player and does not download videos, audio, captions, or thumbnails.
          </p>
          <p className="mt-1.5">
            <span className="font-medium text-foreground">Temporary and retained data:</span> video
            titles and extracted problem links are used only in temporary in-memory previews for up
            to 15 minutes. Retained YouTube API data is limited to an optional playlist title and
            playlist-managed tutorial links, refreshed only by confirmed imports or resyncs and
            removed after 30 days. Expired metadata is not shown. Canonical problem titles and URLs
            are entered or confirmed by you.
          </p>
          <p className="mt-1.5">
            <span className="font-medium text-foreground">Local data:</span> AlgoTrack stores your
            data only in your local PostgreSQL database. It has no analytics, telemetry, accounts, or
            cloud sync. Nothing is sent to the developer.
          </p>
          <p className="mt-1.5">
            <span className="font-medium text-foreground">Terms and policies:</span> The YouTube
            Data API is a service of Google. Review the{' '}
            <button
              type="button"
              onClick={() => void openExternal('https://www.youtube.com/t/terms')}
              className="inline-flex cursor-pointer items-center gap-0.5 text-foreground underline underline-offset-2"
            >
              YouTube Terms of Service
              <ExternalLink className="size-3" aria-hidden="true" />
            </button>{' '}
            and the{' '}
            <button
              type="button"
              onClick={() => void openExternal('https://policies.google.com/privacy')}
              className="inline-flex cursor-pointer items-center gap-0.5 text-foreground underline underline-offset-2"
            >
              Google Privacy Policy
              <ExternalLink className="size-3" aria-hidden="true" />
            </button>
            .
          </p>
        </div>

        <div className="rounded-md border border-border-subtle bg-background/30 px-2.5 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-foreground">Local YouTube data</p>
            <Button size="sm" variant="ghost" onClick={() => navigate('playlists')}>
              Open Playlists
            </Button>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Deleting local YouTube data removes a saved playlist, its category links, and its
            playlist-managed tutorial links. It does not delete anything on YouTube. Canonical
            problems, progress, and manual tutorials stay.
          </p>
          {playlistsError ? (
            <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>{playlistsError}</span>
              <Button size="sm" variant="secondary" onClick={() => void refreshPlaylists()}>
                Retry
              </Button>
            </div>
          ) : playlistsLoading && playlists.length === 0 ? (
            <p role="status" className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
              Loading saved playlists...
            </p>
          ) : playlists.length === 0 ? (
            <p className="mt-2 text-[11px] text-muted-foreground">
              No locally saved YouTube playlist data exists.
            </p>
          ) : (
            <ul className="mt-2 flex flex-col divide-y divide-border-subtle">
              {playlists.map((playlist) => (
                <li
                  key={playlist.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-foreground">
                      {playlist.title ?? 'YouTube title unavailable'}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      <span className="font-mono text-[10px]">{playlist.youtubePlaylistId}</span> ·{' '}
                      {playlist.lastSyncedAt
                        ? `Last synced ${formatDateTime(playlist.lastSyncedAt)}`
                        : 'Never synced'}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setDeleteError(null)
                      setPendingDelete(playlist)
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Delete local data
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="text-[11px] text-subtle-foreground">
          This information explains AlgoTrack&apos;s local behavior. Full YouTube API policy and
          branding compliance for public distribution still requires review before release.
        </p>
      </section>

      <section
        aria-labelledby="settings-shortcuts"
        className="rounded-md border border-border-subtle bg-card p-3"
      >
        <h2 id="settings-shortcuts" className="flex items-center gap-1.5 text-sm font-semibold">
          <Info className="size-3.5" aria-hidden="true" />
          Keyboard shortcuts
        </h2>
        <dl className="mt-2 grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-[160px_minmax(0,1fr)]">
          <dt className="font-mono text-[11px] text-foreground">Ctrl+K</dt>
          <dd className="text-muted-foreground">Open quick search and command palette</dd>
          <dt className="font-mono text-[11px] text-foreground">Ctrl+F</dt>
          <dd className="text-muted-foreground">Focus the problem search field</dd>
          <dt className="font-mono text-[11px] text-foreground">Ctrl+N</dt>
          <dd className="text-muted-foreground">Create a new problem</dd>
          <dt className="font-mono text-[11px] text-foreground">Esc</dt>
          <dd className="text-muted-foreground">Close the current dialog or menu</dd>
          <dt className="font-mono text-[11px] text-foreground">Enter</dt>
          <dd className="text-muted-foreground">Submit the focused form action</dd>
        </dl>
      </section>

      {pendingDelete && (
        <ConfirmDialog
          title="Delete local YouTube data"
          confirmLabel="Delete local data"
          tone="danger"
          busy={deleting}
          error={deleteError}
          onCancel={() => {
            if (deleting) return
            setPendingDelete(null)
            setDeleteError(null)
          }}
          onConfirm={() => void deleteLocalData()}
        >
          <p>
            Delete local data for{' '}
            <span className="font-medium text-foreground">
              &ldquo;{pendingDelete.title ?? pendingDelete.youtubePlaylistId}&rdquo;
            </span>
            ?
          </p>
          <p>
            This removes the saved playlist record, its category links, and its playlist-managed
            tutorial links. It does not delete the YouTube playlist or videos. Canonical problems,
            completion progress, and manual tutorials stay.
          </p>
        </ConfirmDialog>
      )}
    </div>
  )
}
