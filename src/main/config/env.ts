import { existsSync } from 'fs'
import { config as loadDotenv } from 'dotenv'
import { z } from 'zod'

export const envSchema = z.object({
  DB_HOST: z.string().trim().min(1).default('localhost'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  DB_NAME: z.string().trim().min(1).default('algotrack'),
  DB_USER: z.string().trim().min(1).default('postgres'),
  DB_PASSWORD: z.string().default(''),
  YOUTUBE_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value : undefined))
})

export interface DbConfig {
  host: string
  port: number
  database: string
  user: string
  password: string
}

export interface AppConfig {
  db: DbConfig
  youtubeApiKey: string | null
}

let cachedConfig: AppConfig | null = null

/** Load a .env file from the first existing candidate path. Existing process env vars win. */
export function loadEnvFiles(candidatePaths: string[]): string | null {
  for (const path of candidatePaths) {
    if (existsSync(path)) {
      loadDotenv({ path, quiet: true, override: false })
      return path
    }
  }
  return null
}

export function buildConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.') || 'env').join(', ')
    throw new Error(`Invalid environment configuration. Check these variables: ${fields}`)
  }
  const cfg = parsed.data
  return {
    db: {
      host: cfg.DB_HOST,
      port: cfg.DB_PORT,
      database: cfg.DB_NAME,
      user: cfg.DB_USER,
      password: cfg.DB_PASSWORD
    },
    youtubeApiKey: cfg.YOUTUBE_API_KEY ?? null
  }
}

export function getConfig(): AppConfig {
  if (!cachedConfig) {
    cachedConfig = buildConfig()
  }
  return cachedConfig
}

export function resetConfigCache(): void {
  cachedConfig = null
}
