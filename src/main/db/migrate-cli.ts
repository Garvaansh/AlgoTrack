import { join } from 'path'
import { loadEnvFiles } from '../config/env'
import { closePool, describeDbError } from './connection'
import { runMigrations } from './migrate'

async function main(): Promise<void> {
  loadEnvFiles([join(process.cwd(), '.env')])
  const migrationsDir = join(process.cwd(), 'src', 'main', 'db', 'migrations')
  const result = await runMigrations(migrationsDir)
  if (result.applied.length === 0) {
    console.log(`Database is up to date (${result.skipped.length} migration(s) already applied).`)
  } else {
    console.log(`Applied ${result.applied.length} migration(s):`)
    for (const name of result.applied) console.log(`  - ${name}`)
  }
}

main()
  .then(async () => {
    await closePool()
  })
  .catch(async (error: unknown) => {
    const message = error instanceof Error ? error.message : 'Migration failed.'
    console.error(message.startsWith('Migration ') ? message : describeDbError(error))
    await closePool().catch(() => undefined)
    process.exit(1)
  })
