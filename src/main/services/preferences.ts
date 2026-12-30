import { getPool, type Queryable } from '../db/connection'
import type { AppPreferences } from '../../shared/types/preferences'

const EMBEDDED_PLAYBACK_KEY = 'preferences.embedded_playback'

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === 'true') return true
  if (value === 'false') return false
  return fallback
}

export async function getPreferences(db: Queryable = getPool()): Promise<AppPreferences> {
  const result = await db.query<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = $1',
    [EMBEDDED_PLAYBACK_KEY]
  )
  return { embeddedPlayback: parseBoolean(result.rows[0]?.value, true) }
}

export async function setEmbeddedPlayback(
  enabled: boolean,
  db: Queryable = getPool()
): Promise<AppPreferences> {
  await db.query(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [EMBEDDED_PLAYBACK_KEY, enabled ? 'true' : 'false']
  )
  return { embeddedPlayback: enabled }
}
