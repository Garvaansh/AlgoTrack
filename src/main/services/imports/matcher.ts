import type { Queryable } from '../../db/connection'
import * as problemsRepo from '../../repositories/problems'
import type { ProblemRow } from '../../repositories/problems'
import * as sourcesRepo from '../../repositories/problem-sources'
import { normalizeProblemUrl } from '../../utils/normalization'
import { isRetainedApiDataExpired } from './retention'
import type { ProblemConflictRef } from '../../../shared/types/problem'
import type { ExtractedProblemLink, VideoAvailability } from '../../../shared/types/youtube'
import type { ImportConflictField, ImportResolutionStatus } from '../../../shared/types/import'

export interface LinkMatch {
  link: ExtractedProblemLink
  /** Problems found by the canonical problem URL. */
  urlMatches: ProblemRow[]
  /** Problems found by platform identifier (platform id or slug). */
  identifierMatches: ProblemRow[]
}

export interface EntryMatchInput {
  availability: VideoAvailability
  linkMatches: LinkMatch[]
  existingSourceProblemId: string | null
}

export interface EntryMatchResult {
  status: ImportResolutionStatus
  existingProblemId: string | null
  conflictReason: string | null
  conflictFields: ImportConflictField[]
  existingSourceProblemId: string | null
  /** Problem ids involved in this match or conflict. */
  referencedProblemIds: string[]
}

function uniqueProblemIds(rows: ProblemRow[]): string[] {
  return [...new Set(rows.map((row) => row.id))]
}

/**
 * Deterministic, non-fuzzy resolution of explicit playlist evidence against local data.
 * Matching priority: canonical URL, platform identifier/slug, existing playlist-video source.
 * Titles are never matched. Similar problems on different platforms are never merged.
 */
export function classifyEntryMatch(input: EntryMatchInput): EntryMatchResult {
  const base = {
    existingProblemId: null,
    conflictReason: null,
    conflictFields: [] as ImportConflictField[],
    existingSourceProblemId: input.existingSourceProblemId,
    referencedProblemIds: [] as string[]
  }

  if (input.availability === 'unavailable') {
    return { ...base, status: 'unavailable' }
  }

  const referenced = new Set<string>()
  let identityMismatchFields: ImportConflictField[] = []
  let hasIdentityMismatch = false
  let hasMultipleIdentifierMatches = false

  for (const match of input.linkMatches) {
    const urlIds = uniqueProblemIds(match.urlMatches)
    const identifierIds = uniqueProblemIds(match.identifierMatches)
    const combined = new Set([...urlIds, ...identifierIds])

    if (urlIds.length > 0 && identifierIds.length > 0 && combined.size > 1) {
      hasIdentityMismatch = true
      identityMismatchFields = ['problemUrl', 'platformProblemId']
    } else if (identifierIds.length > 1) {
      hasMultipleIdentifierMatches = true
    }

    for (const id of combined) referenced.add(id)
  }

  const referencedIds = [...referenced]

  if (hasIdentityMismatch) {
    return {
      ...base,
      status: 'conflict',
      conflictReason: 'identity_mismatch',
      conflictFields: identityMismatchFields,
      referencedProblemIds: referencedIds
    }
  }

  if (hasMultipleIdentifierMatches || referencedIds.length > 1) {
    return {
      ...base,
      status: 'ambiguous',
      conflictReason: hasMultipleIdentifierMatches
        ? 'multiple_local_matches'
        : 'multiple_problem_references',
      referencedProblemIds: referencedIds
    }
  }

  const sourceId = input.existingSourceProblemId

  if (referencedIds.length === 1) {
    const candidate = referencedIds[0]
    if (sourceId && sourceId !== candidate) {
      return {
        ...base,
        status: 'conflict',
        conflictReason: 'source_association_mismatch',
        conflictFields: ['existingSource'],
        referencedProblemIds: [candidate, sourceId]
      }
    }
    return {
      ...base,
      status: 'existing_problem',
      existingProblemId: candidate,
      referencedProblemIds: [candidate]
    }
  }

  // No local problem matched an explicit reference.
  if (sourceId) {
    return {
      ...base,
      status: 'existing_problem',
      existingProblemId: sourceId,
      referencedProblemIds: [sourceId]
    }
  }

  if (input.linkMatches.length === 1) {
    return { ...base, status: 'explicit_reference' }
  }
  if (input.linkMatches.length > 1) {
    return {
      ...base,
      status: 'ambiguous',
      conflictReason: 'multiple_explicit_references',
      referencedProblemIds: []
    }
  }
  return { ...base, status: 'unresolved' }
}

async function findIdentifierMatches(
  link: ExtractedProblemLink,
  db: Queryable
): Promise<ProblemRow[]> {
  const normalized = normalizeProblemUrl(link.canonicalUrl)
  if (!normalized || normalized.platform !== link.platform) return []
  if (normalized.platformProblemId) {
    const row = await problemsRepo.findByPlatformIdentifier(
      link.platform,
      normalized.platformProblemId,
      db
    )
    return row ? [row] : []
  }
  if (normalized.slug) {
    return problemsRepo.findByPlatformSlug(link.platform, normalized.slug, db)
  }
  return []
}

export interface MatchPlaylistEntryInput {
  availability: VideoAvailability
  videoId: string | null
  explicitProblemLinks: ExtractedProblemLink[]
}

/**
 * Match one retrieved playlist entry against local records using the current transaction
 * or pool client. Expired source associations are ignored.
 */
export async function matchPlaylistEntry(
  entry: MatchPlaylistEntryInput,
  playlistId: string | null,
  db: Queryable,
  now: Date
): Promise<EntryMatchResult> {
  if (entry.availability === 'unavailable') {
    return classifyEntryMatch({
      availability: entry.availability,
      linkMatches: [],
      existingSourceProblemId: null
    })
  }

  let existingSourceProblemId: string | null = null
  if (playlistId && entry.videoId) {
    const source = await sourcesRepo.findPlaylistSourceByVideo(playlistId, entry.videoId, db)
    if (source && !isRetainedApiDataExpired(source.api_refreshed_at, now)) {
      existingSourceProblemId = source.problem_id
    }
  }

  const linkMatches: LinkMatch[] = []
  for (const link of entry.explicitProblemLinks) {
    const urlRow = await problemsRepo.findByCanonicalUrl(link.canonicalUrl, db)
    const identifierMatches = await findIdentifierMatches(link, db)
    linkMatches.push({
      link,
      urlMatches: urlRow ? [urlRow] : [],
      identifierMatches
    })
  }

  return classifyEntryMatch({
    availability: entry.availability,
    linkMatches,
    existingSourceProblemId
  })
}

export function toProblemConflictRef(row: ProblemRow): ProblemConflictRef {
  return {
    id: row.id,
    title: row.title,
    platform: row.platform,
    difficulty: row.difficulty,
    problemUrl: row.problem_url,
    isSolved: row.is_solved
  }
}
