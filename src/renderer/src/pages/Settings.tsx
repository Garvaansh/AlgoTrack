import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Loader2,
  RotateCw,
  Trash2
} from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/primitives'
import { Dialog } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { formatDateTime } from '@/lib/format'
import type { PlaylistSummary } from '@shared/types/playlist'
import type { YouTubeConnectionStatus } from '@shared/types/youtube'
import { cn } from '@/lib/utils'

function Section({
  title,
  children
}: {
  title: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className="px-1 text-[11px] font-semibold tracking-wider text-subtle-foreground uppercase">
        {title}
      </h2>
      <div className="divide-y divide-border-subtle overflow-hidden rounded-md border border-border-subtle bg-card">
        {children}
      </div>
    </section>
  )
}

function Row({
  label,
  description,
  children
}: {
  label: string
  description?: React.ReactNode
  children?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-foreground">{label}</p>
        {description && <div className="text-[11px] text-muted-foreground">{description}</div>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{children}</div>}
    </div>
  )
}

function Status({ ok, label }: { ok: boolean | null; label: string }): React.JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-[11px] font-medium',
        ok === false ? 'text-muted-foreground' : 'text-foreground'
      )}
    >
      {ok === null ? (
        <AlertCircle className="size-3" aria-hidden="true" />
      ) : ok ? (
        <CheckCircle2 className="size-3" aria-hidden="true" />
      ) : (
        <AlertCircle className="size-3" aria-hidden="true" />
      )}
      {label}
    </span>
  )
}

export function Settings(): React.JSX.Element {
  const dbStatus = useAppStore((state) => state.dbStatus)
  const testDatabase = useAppStore((state) => state.testDatabase)
  const appVersion = useAppStore((state) => state.appVersion)
  const youtubeConfigured = useAppStore((state) => state.youtubeConfigured)
  const refreshYouTubeStatus = useAppStore((state) => state.refreshYouTubeStatus)
  const sidebarExpanded = useAppStore((state) => state.sidebarExpanded)
  const setSidebarExpanded = useAppStore((state) => state.setSidebarExpanded)
  const embeddedPlayback = useAppStore((state) => state.embeddedPlayback)
  const setEmbeddedPlayback = useAppStore((state) => state.setEmbeddedPlayback)
  const playlists = useAppStore((state) => state.playlists)
  const playlistsLoading = useAppStore((state) => state.playlistsLoading)
  const playlistsError = useAppStore((state) => state.playlistsError)
  const dataVersion = useAppStore((state) => state.dataVersion)
  const refreshPlaylists = useAppStore((state) => state.refreshPlaylists)
  const refreshCore = useAppStore((state) => state.refreshCore)
  const addToast = useAppStore((state) => state.addToast)

  const [testingDb, setTestingDb] = useState(false)
  const [testingYoutube, setTestingYoutube] = useState(false)
  const [youtubeTest, setYoutubeTest] = useState<YouTubeConnectionStatus | null>(null)
  const [youtubeTestError, setYoutubeTestError] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<PlaylistSummary | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [localDataOpen, setLocalDataOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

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
        addToast('Local playlist data deleted. Problems and progress stay.')
        setPendingDelete(null)
        await refreshCore()
      } else {
        setDeleteError(response.error.message)
      }
    } catch {
      setDeleteError('Could not delete the local playlist data.')
    } finally {
      setDeleting(false)
    }
  }

  const dbConnected = dbStatus.state === 'connected'
  const dbChecking = dbStatus.state === 'checking'

  const youtubeStatus: { ok: boolean | null; label: string } =
    youtubeConfigured === null
      ? { ok: null, label: 'Status unknown' }
      : youtubeConfigured
        ? youtubeTest
          ? youtubeTest.connected
            ? { ok: true, label: 'Configured · Verified' }
            : { ok: false, label: 'Configured · Check failed' }
          : { ok: null, label: 'Configured · Not verified' }
        : { ok: false, label: 'Not configured' }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4">
      <h1 className="sr-only">Settings</h1>

      <Section title="Connections">
        <div>
          <Row
            label="PostgreSQL"
            description={
              dbChecking
                ? 'Checking connection...'
                : dbConnected
                  ? dbStatus.message
                  : 'Not connected'
            }
          >
            <Status
              ok={dbChecking ? null : dbConnected}
              label={dbChecking ? 'Checking' : dbConnected ? 'Connected' : 'Disconnected'}
            />
            <Button
              size="sm"
              variant={dbConnected ? 'secondary' : 'primary'}
              onClick={() => void runDbTest()}
              disabled={testingDb}
            >
              {testingDb ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCw className="size-3.5" aria-hidden="true" />
              )}
              {dbConnected ? 'Test connection' : 'Retry'}
            </Button>
          </Row>
          {!dbConnected && !dbChecking && (
            <div className="px-3 pb-2.5">
              <Notice tone="error">
                <p>{dbStatus.message}</p>
                <p className="mt-1">
                  Check that PostgreSQL is running and that .env is correct. Then run{' '}
                  <span className="font-mono text-[11px] text-foreground">npm run db:migrate</span>{' '}
                  if the schema is missing.
                </p>
              </Notice>
            </div>
          )}
          <details className="border-t border-border-subtle px-3 py-2 text-[11px] text-muted-foreground">
            <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
              Setup help
            </summary>
            <p className="mt-1.5">
              Set DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASSWORD in .env. Apply database
              migrations with <span className="font-mono text-foreground">npm run db:migrate</span>.
            </p>
          </details>
        </div>

        <div>
          <Row label="YouTube API">
            <Status ok={youtubeStatus.ok} label={youtubeStatus.label} />
            <Button
              size="sm"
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
              Test connection
            </Button>
          </Row>
          {youtubeTest && (
            <div className="px-3 pb-2.5">
              <Notice
                tone={youtubeTest.connected ? 'info' : 'warning'}
                title={youtubeTest.connected ? 'YouTube API reachable' : 'YouTube API check failed'}
              >
                <p>{youtubeTest.message}</p>
              </Notice>
            </div>
          )}
          {youtubeTestError && (
            <div className="px-3 pb-2.5">
              <Notice tone="error" title="YouTube API check failed">
                <p>{youtubeTestError}</p>
              </Notice>
            </div>
          )}
          <details className="border-t border-border-subtle px-3 py-2 text-[11px] text-muted-foreground">
            <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
              Setup help
            </summary>
            <p className="mt-1.5">
              Enable YouTube Data API v3 in Google Cloud Console, create an API key, and set{' '}
              <span className="font-mono text-foreground">YOUTUBE_API_KEY</span> in{' '}
              <span className="font-mono text-foreground">.env</span>. Restart AlgoTrack after
              changing the file. Local problem tracking works without YouTube.
            </p>
          </details>
        </div>
      </Section>

      <Section title="Preferences">
        <Row label="Sidebar" description="Expanded sidebar or compact icon rail.">
          <Button
            size="sm"
            variant={sidebarExpanded ? 'primary' : 'secondary'}
            aria-pressed={sidebarExpanded}
            onClick={() => setSidebarExpanded(true)}
          >
            Expanded
          </Button>
          <Button
            size="sm"
            variant={!sidebarExpanded ? 'primary' : 'secondary'}
            aria-pressed={!sidebarExpanded}
            onClick={() => setSidebarExpanded(false)}
          >
            Collapsed
          </Button>
        </Row>
        <Row
          label="Play YouTube tutorials in AlgoTrack"
          description="Watch tutorials inside the app instead of opening your browser."
        >
          <Button
            size="sm"
            variant={embeddedPlayback ? 'primary' : 'secondary'}
            aria-pressed={embeddedPlayback}
            onClick={() => void setEmbeddedPlayback(!embeddedPlayback)}
          >
            {embeddedPlayback ? 'On' : 'Off'}
          </Button>
        </Row>
        <Row label="Keyboard shortcuts">
          <Button size="sm" variant="ghost" onClick={() => setShortcutsOpen(true)}>
            View
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </Button>
        </Row>
      </Section>

      <Section title="Data and privacy">
        <Row
          label="Manage local data"
          description={
            playlists.length === 0
              ? 'No saved YouTube playlist data.'
              : `${playlists.length} saved playlist${playlists.length === 1 ? '' : 's'}`
          }
        >
          <Button size="sm" variant="ghost" onClick={() => setLocalDataOpen(true)}>
            Manage
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </Button>
        </Row>
        <Row
          label="Privacy and YouTube attribution"
          description="Data handling, YouTube attribution, and policy links."
        >
          <Button size="sm" variant="ghost" onClick={() => setPrivacyOpen(true)}>
            View
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </Button>
        </Row>
      </Section>

      <Section title="About">
        <Row label="AlgoTrack" description={`Version ${appVersion || '0.1.0'}`} />
        <Row label="License" description="MIT" />
      </Section>

      {shortcutsOpen && (
        <Dialog title="Keyboard shortcuts" onClose={() => setShortcutsOpen(false)} size="sm">
          <dl className="grid gap-x-4 gap-y-2 text-xs sm:grid-cols-[100px_minmax(0,1fr)]">
            <dt className="font-mono text-[11px] text-foreground">Ctrl+K</dt>
            <dd className="text-muted-foreground">Quick search and commands</dd>
            <dt className="font-mono text-[11px] text-foreground">Ctrl+F</dt>
            <dd className="text-muted-foreground">Search problems</dd>
            <dt className="font-mono text-[11px] text-foreground">Ctrl+N</dt>
            <dd className="text-muted-foreground">New problem</dd>
            <dt className="font-mono text-[11px] text-foreground">Esc</dt>
            <dd className="text-muted-foreground">Close dialog or menu</dd>
          </dl>
        </Dialog>
      )}

      {localDataOpen && (
        <Dialog title="Local YouTube data" onClose={() => setLocalDataOpen(false)} size="lg">
          <div className="flex flex-col gap-2 text-xs text-muted-foreground">
            <p>
              Deleting local data removes a saved playlist, its category links, and its
              playlist-managed tutorial links. It does not delete anything on YouTube. Problems,
              progress, and manual tutorials stay.
            </p>
            {playlistsError ? (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-foreground">{playlistsError}</span>
                <Button size="sm" variant="secondary" onClick={() => void refreshPlaylists()}>
                  Retry
                </Button>
              </div>
            ) : playlistsLoading && playlists.length === 0 ? (
              <p role="status" className="flex items-center gap-1.5">
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                Loading saved playlists...
              </p>
            ) : playlists.length === 0 ? (
              <p>No locally saved YouTube playlist data exists.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border-subtle rounded-md border border-border-subtle">
                {playlists.map((playlist) => (
                  <li
                    key={playlist.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium text-foreground">
                        {playlist.title ?? 'YouTube title unavailable'}
                      </span>
                      <span className="block text-[11px]">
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
        </Dialog>
      )}

      {privacyOpen && (
        <Dialog
          title="Privacy and YouTube attribution"
          onClose={() => setPrivacyOpen(false)}
          size="lg"
          footer={
            <Button variant="secondary" onClick={() => setPrivacyOpen(false)}>
              Close
            </Button>
          }
        >
          <div className="flex flex-col gap-2.5 text-xs text-muted-foreground">
            <p>
              <span className="font-medium text-foreground">YouTube attribution.</span> YouTube is
              the source of playlist metadata and video titles shown during import review. When
              in-app playback is on, a tutorial opens in an isolated YouTube player that loads only
              after you choose to play it. Otherwise tutorials open on YouTube in your browser.
              AlgoTrack does not download videos, audio, captions, or thumbnails, and never changes
              your YouTube account.
            </p>
            <p>
              <span className="font-medium text-foreground">Temporary and retained data.</span>{' '}
              Video titles and problem links are used only in temporary in-memory previews for up to
              15 minutes. Retained YouTube data is limited to an optional playlist title and
              playlist-managed tutorial links. It refreshes only after a confirmed import or resync
              and is removed after 30 days. Problem titles and URLs are entered or confirmed by you.
            </p>
            <p>
              <span className="font-medium text-foreground">Local data.</span> AlgoTrack stores your
              data only in your local PostgreSQL database. It has no analytics, telemetry, accounts,
              or cloud sync.
            </p>
            <p>
              <span className="font-medium text-foreground">Policies.</span> The YouTube Data API is
              a service of Google. Read the{' '}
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
        </Dialog>
      )}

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
            The saved playlist record, its category links, and its playlist-managed tutorial links
            are removed. The YouTube playlist is not changed. Problems, progress, and manual
            tutorials stay.
          </p>
        </ConfirmDialog>
      )}
    </div>
  )
}
