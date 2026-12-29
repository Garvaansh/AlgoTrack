import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { discoverMigrations } from '../src/main/db/migrate'

const dirs: string[] = []

afterEach(async () => {
  await Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true })))
  dirs.length = 0
})

describe('discoverMigrations', () => {
  it('returns only valid SQL migration files in deterministic order', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'algotrack-mig-'))
    dirs.push(dir)
    await writeFile(join(dir, '002_second.sql'), 'SELECT 2;')
    await writeFile(join(dir, '001_initial_schema.sql'), 'SELECT 1;')
    await writeFile(join(dir, 'notes.txt'), 'ignore')
    await writeFile(join(dir, 'README.sql'), 'ignore')

    const files = await discoverMigrations(dir)
    expect(files.map((f) => f.name)).toEqual(['001_initial_schema.sql', '002_second.sql'])
  })

  it('finds the real initial migration', async () => {
    const files = await discoverMigrations(
      join(process.cwd(), 'src', 'main', 'db', 'migrations')
    )
    expect(files[0]?.name).toBe('001_initial_schema.sql')
  })
})
