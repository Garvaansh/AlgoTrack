import { AlertCircle, Database, Loader2, RotateCw } from 'lucide-react'
import { useAppStore } from '@/store/app'
import { Button } from '@/components/ui/button'

export function ConnectivityScreen(): React.JSX.Element {
  const bootstrapping = useAppStore((state) => state.bootstrapping)
  const dbStatus = useAppStore((state) => state.dbStatus)
  const appVersion = useAppStore((state) => state.appVersion)
  const initialize = useAppStore((state) => state.initialize)

  const checking = bootstrapping || dbStatus.state === 'checking'

  return (
    <main className="flex h-screen items-center justify-center overflow-y-auto bg-background p-4 text-foreground">
      <section className="w-full max-w-lg rounded-lg border border-border bg-card p-5">
        <div className="mb-1 flex items-center gap-2 text-[11px] font-medium tracking-widest text-muted-foreground uppercase">
          <Database className="size-3.5" aria-hidden="true" />
          AlgoTrack
        </div>
        <h1 className="text-[15px] font-semibold">
          {checking ? 'Connecting to PostgreSQL' : 'Database unavailable'}
        </h1>

        {checking ? (
          <p role="status" className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Checking the database connection...
          </p>
        ) : (
          <>
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-md border border-destructive bg-destructive/15 px-3 py-2 text-xs"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p className="text-foreground">{dbStatus.message}</p>
            </div>

            <div className="mt-4 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">Check these items:</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                <li>PostgreSQL is running on this computer.</li>
                <li>
                  The <span className="font-mono text-[11px] text-foreground">.env</span> file has
                  the correct host, port, database name, user, and password. In an installed build
                  it lives at{' '}
                  <span className="font-mono text-[11px] text-foreground">
                    %APPDATA%/AlgoTrack/.env
                  </span>
                  .
                </li>
                <li>
                  The database exists. Create it once with{' '}
                  <span className="font-mono text-[11px] text-foreground">
                    CREATE DATABASE algotrack;
                  </span>
                </li>
                <li>
                  Migrations are applied. Run{' '}
                  <span className="font-mono text-[11px] text-foreground">npm run db:migrate</span>{' '}
                  in the project folder, or{' '}
                  <span className="font-mono text-[11px] text-foreground">
                    AlgoTrack.exe --migrate
                  </span>{' '}
                  for the installed app.
                </li>
              </ul>
            </div>

            <Button
              variant="primary"
              className="mt-4 w-full"
              onClick={() => void initialize()}
              disabled={bootstrapping}
            >
              <RotateCw className="size-3.5" aria-hidden="true" />
              Retry connection
            </Button>
          </>
        )}

        <p className="mt-4 border-t border-border-subtle pt-2 text-[11px] text-subtle-foreground">
          AlgoTrack is local-first. Your data stays in your own PostgreSQL database.
          {appVersion ? ` Version ${appVersion}.` : ''}
        </p>
      </section>
    </main>
  )
}
