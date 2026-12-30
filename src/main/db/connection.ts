import { Pool, type PoolClient } from 'pg'
import { getConfig, type DbConfig } from '../config/env'

export type Queryable = Pool | PoolClient

let pool: Pool | null = null

function createPool(config: DbConfig): Pool {
  const created = new Pool({
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
    max: 10,
    idleTimeoutMillis: 60_000,
    connectionTimeoutMillis: 10_000,
    query_timeout: 15_000,
    keepAlive: true
  })
  created.on('error', (error) => {
    // Keep the process alive on idle client errors.
    console.error('[db] idle client error:', describeDbError(error))
  })
  return created
}

export function getPool(): Pool {
  if (!pool) {
    pool = createPool(getConfig().db)
  }
  return pool
}

/** Map database errors to safe messages. Never include credentials. */
export function describeDbError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code
  switch (code) {
    case 'ECONNREFUSED':
      return 'Cannot connect to PostgreSQL. Check that the server is running and the host and port are correct.'
    case 'ENOTFOUND':
      return 'PostgreSQL host was not found. Check DB_HOST.'
    case 'ETIMEDOUT':
      return 'Connection to PostgreSQL timed out.'
    case '28P01':
    case '28000':
      return 'PostgreSQL rejected the login. Check DB_USER and DB_PASSWORD.'
    case '3D000':
      return 'The configured database does not exist. Create it first (see README).'
    case '42P01':
      return 'A required table does not exist. Run the database migrations.'
    default:
      if (error instanceof Error && /SASL|password/i.test(error.message)) {
        return 'PostgreSQL rejected the login. Set a valid DB_PASSWORD in .env.'
      }
      if (error instanceof Error && error.message) {
        return `Database error: ${error.message}`
      }
      return 'Unknown database error.'
  }
}

export async function testConnection(): Promise<{ connected: boolean; message: string }> {
  try {
    const client = await getPool().connect()
    try {
      const result = await client.query<{ version: string }>('SELECT version() AS version')
      const version =
        result.rows[0]?.version?.split(' ').slice(0, 2).join(' ').replace(/,$/, '') ??
        'PostgreSQL'
      return { connected: true, message: `Connected to ${version}` }
    } finally {
      client.release()
    }
  } catch (error) {
    return { connected: false, message: describeDbError(error) }
  }
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      // Ignore rollback failure, report the original error.
    }
    throw error
  } finally {
    client.release()
  }
}

export async function closePool(): Promise<void> {
  if (pool) {
    const current = pool
    pool = null
    await current.end()
  }
}
