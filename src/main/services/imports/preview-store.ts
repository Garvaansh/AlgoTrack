import { randomUUID } from 'node:crypto'
import { AppError } from '../../errors'
import type { ImportPreview } from '../../../shared/types/import'

export const DEFAULT_PREVIEW_TTL_MS = 15 * 60 * 1000
export const MAX_ACTIVE_PREVIEWS = 20
export const MAX_COMPLETED_PREVIEW_IDS = 100

export interface PreviewStoreOptions {
  ttlMs?: number
  maxActive?: number
  maxCompleted?: number
}

interface StoredPreview<TContext> {
  preview: ImportPreview
  context: TContext
  expiresAtMs: number
  confirming: boolean
}

export type PreviewLookup<TContext> =
  | { status: 'active'; preview: ImportPreview; context: TContext }
  | { status: 'expired' }
  | { status: 'completed' }
  | { status: 'confirming' }
  | { status: 'missing' }

export type PreviewCancelResult =
  | 'cancelled'
  | 'expired'
  | 'completed'
  | 'confirming'
  | 'missing'

/**
 * Small bounded in-memory preview store. Preview data is never written to disk or
 * PostgreSQL and is cleared when the app closes.
 */
export class ImportPreviewStore<TContext> {
  private readonly active = new Map<string, StoredPreview<TContext>>()
  private readonly completed = new Map<string, true>()
  private readonly ttlMs: number
  private readonly maxActive: number
  private readonly maxCompleted: number

  constructor(options: PreviewStoreOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_PREVIEW_TTL_MS
    this.maxActive = options.maxActive ?? MAX_ACTIVE_PREVIEWS
    this.maxCompleted = options.maxCompleted ?? MAX_COMPLETED_PREVIEW_IDS
  }

  create(
    data: Omit<ImportPreview, 'previewId' | 'expiresAt'>,
    context: TContext,
    now: Date
  ): ImportPreview {
    this.sweepExpired(now)
    while (this.active.size >= this.maxActive) {
      const oldest = [...this.active.entries()].find(([, entry]) => !entry.confirming)
      if (!oldest) {
        throw new AppError(
          'CONFLICT',
          'Too many active import previews. Wait for a confirmation to finish.'
        )
      }
      this.active.delete(oldest[0])
    }
    const previewId = randomUUID()
    const expiresAtMs = now.getTime() + this.ttlMs
    const preview: ImportPreview = {
      ...data,
      previewId,
      expiresAt: new Date(expiresAtMs).toISOString()
    }
    this.active.set(previewId, { preview, context, expiresAtMs, confirming: false })
    return preview
  }

  lookup(previewId: string, now: Date): PreviewLookup<TContext> {
    const entry = this.active.get(previewId)
    if (entry) {
      if (entry.confirming) return { status: 'confirming' }
      if (now.getTime() >= entry.expiresAtMs) return { status: 'expired' }
      return { status: 'active', preview: entry.preview, context: entry.context }
    }
    if (this.completed.has(previewId)) return { status: 'completed' }
    return { status: 'missing' }
  }

  markConfirming(previewId: string): boolean {
    const entry = this.active.get(previewId)
    if (!entry || entry.confirming) return false
    entry.confirming = true
    return true
  }

  releaseConfirming(previewId: string): void {
    const entry = this.active.get(previewId)
    if (entry) entry.confirming = false
  }

  complete(previewId: string): void {
    this.active.delete(previewId)
    this.completed.set(previewId, true)
    while (this.completed.size > this.maxCompleted) {
      const oldest = this.completed.keys().next().value
      if (oldest === undefined) break
      this.completed.delete(oldest)
    }
  }

  cancel(previewId: string, now: Date): PreviewCancelResult {
    const entry = this.active.get(previewId)
    if (entry) {
      if (entry.confirming) return 'confirming'
      this.active.delete(previewId)
      return now.getTime() >= entry.expiresAtMs ? 'expired' : 'cancelled'
    }
    if (this.completed.has(previewId)) return 'completed'
    return 'missing'
  }

  sweepExpired(now: Date): void {
    for (const [id, entry] of this.active) {
      if (!entry.confirming && now.getTime() >= entry.expiresAtMs) {
        this.active.delete(id)
      }
    }
  }

  clear(): void {
    this.active.clear()
    this.completed.clear()
  }

  activeCount(): number {
    return this.active.size
  }
}
