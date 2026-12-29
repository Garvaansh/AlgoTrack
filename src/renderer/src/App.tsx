import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, Database, Loader2, RotateCw } from 'lucide-react'
import type { DbConnectionResult } from '@shared/ipc'

type DbState = { status: 'checking' } | { status: 'done'; result: DbConnectionResult; error?: string }

function App(): React.JSX.Element {
  const [version, setVersion] = useState<string>('')
  const [db, setDb] = useState<DbState>({ status: 'checking' })

  const checkDatabase = useCallback(async () => {
    setDb({ status: 'checking' })
    try {
      const response = await window.api.testDatabaseConnection()
      if (response.ok) {
        setDb({ status: 'done', result: response.data })
      } else {
        setDb({
          status: 'done',
          result: { connected: false, message: response.error.message },
          error: response.error.code
        })
      }
    } catch {
      setDb({
        status: 'done',
        result: { connected: false, message: 'Could not reach the main process.' }
      })
    }
  }, [])

  useEffect(() => {
    void window.api.getAppVersion().then((res) => {
      if (res.ok) setVersion(res.data)
    })
    void checkDatabase()
  }, [checkDatabase])

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
      <section className="w-full max-w-md rounded-lg border border-border bg-card p-6">
        <div className="mb-1 text-xs font-medium uppercase tracking-widest text-muted-foreground">
          AlgoTrack
        </div>
        <h1 className="mb-4 text-lg font-semibold">Application foundation</h1>

        <div className="flex items-center justify-between border-t border-border py-2 text-sm">
          <span className="text-muted-foreground">Version</span>
          <span>{version || '…'}</span>
        </div>

        <div className="flex items-center justify-between border-t border-border py-2 text-sm">
          <span className="flex items-center gap-2 text-muted-foreground">
            <Database className="size-4" />
            PostgreSQL
          </span>
          {db.status === 'checking' ? (
            <span className="flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" />
              Checking
            </span>
          ) : db.result.connected ? (
            <span className="flex items-center gap-2 text-emerald-400">
              <CheckCircle2 className="size-4" />
              Connected
            </span>
          ) : (
            <span className="flex items-center gap-2 text-red-400">
              <AlertCircle className="size-4" />
              Not connected
            </span>
          )}
        </div>

        {db.status === 'done' && (
          <p
            className={`mt-3 text-sm ${db.result.connected ? 'text-muted-foreground' : 'text-red-400'}`}
          >
            {db.result.message}
          </p>
        )}

        <button
          type="button"
          onClick={() => void checkDatabase()}
          disabled={db.status === 'checking'}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-secondary px-3 py-2 text-sm font-medium text-secondary-foreground transition-colors hover:bg-accent disabled:opacity-50"
        >
          <RotateCw className="size-4" />
          Retry connection
        </button>
      </section>
    </main>
  )
}

export default App
