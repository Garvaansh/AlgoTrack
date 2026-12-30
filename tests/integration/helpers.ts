import { join } from 'path'
import { config as loadDotenv } from 'dotenv'
import { resetConfigCache } from '../../src/main/config/env'
import { closePool, getPool } from '../../src/main/db/connection'
import { runMigrations } from '../../src/main/db/migrate'

loadDotenv({ path: join(process.cwd(), '.env'), quiet: true, override: false })

const appDbName = (process.env.DB_NAME ?? 'algotrack').trim() || 'algotrack'
const testDbName = (process.env.TEST_DB_NAME ?? '').trim()

/**
 * Destructive tests run only when a dedicated test database is configured.
 * The name must differ from the application database and end with "_test".
 */
export const testDbEnabled =
  testDbName.length > 0 && testDbName !== appDbName && testDbName.endsWith('_test')

export const configuredTestDbName = testDbName

if (testDbEnabled) {
  process.env.DB_NAME = testDbName
}

async function assertConnectedToTestDb(): Promise<void> {
  const client = await getPool().connect()
  try {
    const result = await client.query<{ name: string }>('SELECT current_database() AS name')
    if (result.rows[0]?.name !== testDbName) {
      throw new Error('Refusing to run tests against a non-test database.')
    }
  } finally {
    client.release()
  }
}

export async function setupTestDatabase(): Promise<void> {
  if (!testDbEnabled) {
    throw new Error(
      'Test database is not configured safely (set TEST_DB_NAME to a *_test database).'
    )
  }
  await closePool()
  resetConfigCache()
  await assertConnectedToTestDb()
  await runMigrations(join(process.cwd(), 'src', 'main', 'db', 'migrations'))
}

export async function resetTestDatabase(): Promise<void> {
  if (!testDbEnabled) throw new Error('Test database is not configured safely.')
  await assertConnectedToTestDb()
  await getPool().query(
    'TRUNCATE TABLE categories, problems, playlists, app_settings RESTART IDENTITY CASCADE'
  )
}

export async function teardownTestDatabase(): Promise<void> {
  await closePool()
}
