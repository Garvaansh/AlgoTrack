import { readdir, readFile } from 'fs/promises'
import { join } from 'path'
import type { PoolClient } from 'pg'
import { getPool } from './connection'

const MIGRATION_FILE_PATTERN = /^\d{3,}_[a-z0-9_]+\.sql$/
// Fixed key for pg_advisory_lock so concurrent runners do not corrupt state.
const MIGRATION_LOCK_KEY = 72_716_001

export interface MigrationFile {
  name: string
  path: string
}

export async function discoverMigrations(dir: string): Promise<MigrationFile[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && MIGRATION_FILE_PATTERN.test(entry.name))
    .map((entry) => ({ name: entry.name, path: join(dir, entry.name) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

async function ensureMigrationsTable(client: PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `)
}

export interface MigrationResult {
  applied: string[]
  skipped: string[]
}

export async function runMigrations(migrationsDir: string): Promise<MigrationResult> {
  const files = await discoverMigrations(migrationsDir)
  const client = await getPool().connect()
  const result: MigrationResult = { applied: [], skipped: [] }
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY])
    try {
      await ensureMigrationsTable(client)
      const existing = await client.query<{ name: string }>('SELECT name FROM schema_migrations')
      const applied = new Set(existing.rows.map((row) => row.name))

      for (const file of files) {
        if (applied.has(file.name)) {
          result.skipped.push(file.name)
          continue
        }
        const sql = await readFile(file.path, 'utf8')
        try {
          await client.query('BEGIN')
          await client.query(sql)
          await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file.name])
          await client.query('COMMIT')
          result.applied.push(file.name)
        } catch (error) {
          await client.query('ROLLBACK')
          const message = error instanceof Error ? error.message : String(error)
          throw new Error(`Migration ${file.name} failed and was rolled back: ${message}`, {
            cause: error
          })
        }
      }
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY])
    }
  } finally {
    client.release()
  }
  return result
}
