import { describe, expect, it } from 'vitest'
import {
  categoryIdListSchema,
  createCategoryInputSchema,
  updateCategoryInputSchema
} from '../src/shared/schemas/category'
import {
  createProblemInputSchema,
  problemCategoryInputSchema,
  problemIdSchema,
  problemListFiltersSchema,
  setProblemCategoriesInputSchema,
  setProblemSolvedInputSchema,
  updateProblemInputSchema
} from '../src/shared/schemas/problem'
import {
  createProblemSourceInputSchema,
  updateProblemSourceInputSchema
} from '../src/shared/schemas/problem-source'

const ID = '550e8400-e29b-41d4-a716-446655440000'

describe('category schemas', () => {
  it('rejects empty and whitespace-only names', () => {
    expect(createCategoryInputSchema.safeParse({ name: '' }).success).toBe(false)
    expect(createCategoryInputSchema.safeParse({ name: '   ' }).success).toBe(false)
    expect(createCategoryInputSchema.safeParse({}).success).toBe(false)
  })

  it('trims names and enforces a maximum length', () => {
    expect(createCategoryInputSchema.parse({ name: '  Backtracking  ' })).toEqual({
      name: 'Backtracking'
    })
    expect(createCategoryInputSchema.safeParse({ name: 'x'.repeat(101) }).success).toBe(false)
  })

  it('validates UUIDs on updates and ID lists', () => {
    expect(updateCategoryInputSchema.safeParse({ id: 'not-a-uuid', name: 'Graphs' }).success).toBe(
      false
    )
    expect(updateCategoryInputSchema.safeParse({ id: ID, name: 'Graphs' }).success).toBe(true)
    expect(categoryIdListSchema.safeParse(['nope']).success).toBe(false)
    expect(categoryIdListSchema.safeParse([ID, ID]).success).toBe(false)
  })
})

describe('problem schemas', () => {
  it('requires a non-empty title and rejects invalid UUIDs', () => {
    expect(createProblemInputSchema.safeParse({}).success).toBe(false)
    expect(createProblemInputSchema.safeParse({ title: '   ' }).success).toBe(false)
    expect(problemIdSchema.safeParse('abc').success).toBe(false)
    expect(problemIdSchema.safeParse(ID).success).toBe(true)
  })

  it('applies defaults for minimal creation and trims the title', () => {
    expect(createProblemInputSchema.parse({ title: '  Word Search  ' })).toEqual({
      title: 'Word Search',
      platform: 'unspecified',
      platformProblemId: null,
      problemUrl: null,
      difficulty: null,
      tutorialUrl: null,
      categoryIds: [],
      isSolved: false
    })
  })

  it('rejects invalid and unsafe URLs', () => {
    for (const problemUrl of [
      'not a url',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'ftp://x.test'
    ]) {
      expect(createProblemInputSchema.safeParse({ title: 'X', problemUrl }).success).toBe(false)
    }
    expect(
      createProblemInputSchema.safeParse({ title: 'X', tutorialUrl: 'javascript:alert(1)' }).success
    ).toBe(false)
    expect(
      createProblemInputSchema.parse({
        title: 'X',
        problemUrl: '  https://leetcode.com/problems/two-sum/  '
      }).problemUrl
    ).toBe('https://leetcode.com/problems/two-sum/')
  })

  it('rejects unsupported platforms, difficulties, and filters', () => {
    expect(createProblemInputSchema.safeParse({ title: 'X', platform: 'hackerrank' }).success).toBe(
      false
    )
    expect(createProblemInputSchema.safeParse({ title: 'X', difficulty: 'expert' }).success).toBe(
      false
    )
    expect(problemListFiltersSchema.safeParse({ status: 'maybe' }).success).toBe(false)
    expect(problemListFiltersSchema.safeParse({ difficulty: 'extreme' }).success).toBe(false)
    expect(problemListFiltersSchema.safeParse({ platform: 'unknown-site' }).success).toBe(false)
    expect(problemListFiltersSchema.safeParse({ categoryId: 'bad' }).success).toBe(false)
  })

  it('converts empty optional values to null on create', () => {
    const parsed = createProblemInputSchema.parse({
      title: 'X',
      platform: '',
      platformProblemId: '  ',
      problemUrl: '',
      difficulty: '',
      tutorialUrl: ''
    })
    expect(parsed.platform).toBe('unspecified')
    expect(parsed.platformProblemId).toBeNull()
    expect(parsed.problemUrl).toBeNull()
    expect(parsed.difficulty).toBeNull()
    expect(parsed.tutorialUrl).toBeNull()
  })

  it('accepts valid platform, difficulty, and filter values', () => {
    expect(
      createProblemInputSchema.parse({
        title: 'X',
        platform: 'code360',
        difficulty: 'hard',
        isSolved: true
      })
    ).toMatchObject({ platform: 'code360', difficulty: 'hard', isSolved: true })
    expect(
      problemListFiltersSchema.parse({
        search: '  two sum ',
        platform: 'leetcode',
        difficulty: 'unknown',
        status: 'solved',
        uncategorized: true
      })
    ).toEqual({
      search: 'two sum',
      categoryId: undefined,
      uncategorized: true,
      platform: 'leetcode',
      difficulty: 'unknown',
      status: 'solved'
    })
  })

  it('distinguishes omitted update fields from cleared nullable fields', () => {
    const omitted = updateProblemInputSchema.parse({ id: ID })
    expect(omitted.platform).toBeUndefined()
    expect(omitted.problemUrl).toBeUndefined()
    expect(omitted.difficulty).toBeUndefined()
    expect(omitted.platformProblemId).toBeUndefined()
    expect(omitted.categoryIds).toBeUndefined()

    const cleared = updateProblemInputSchema.parse({
      id: ID,
      platform: '',
      platformProblemId: '',
      problemUrl: null,
      difficulty: ''
    })
    expect(cleared.platform).toBe('unspecified')
    expect(cleared.platformProblemId).toBeNull()
    expect(cleared.problemUrl).toBeNull()
    expect(cleared.difficulty).toBeNull()
  })

  it('rejects duplicate category IDs in association requests', () => {
    expect(
      setProblemCategoriesInputSchema.safeParse({ problemId: ID, categoryIds: [ID, ID] }).success
    ).toBe(false)
    expect(
      setProblemCategoriesInputSchema.safeParse({ problemId: ID, categoryIds: [ID] }).success
    ).toBe(true)
    expect(problemCategoryInputSchema.safeParse({ problemId: ID, categoryId: 'bad' }).success).toBe(
      false
    )
  })

  it('validates completion updates', () => {
    expect(setProblemSolvedInputSchema.safeParse({ id: ID, isSolved: true }).success).toBe(true)
    expect(setProblemSolvedInputSchema.safeParse({ id: ID, isSolved: 'yes' }).success).toBe(false)
    expect(setProblemSolvedInputSchema.safeParse({ id: ID }).success).toBe(false)
  })

  it('ignores server-controlled fields sent by the renderer', () => {
    const parsed = createProblemInputSchema.parse({
      title: 'X',
      id: ID,
      normalizedTitle: 'injected',
      createdAt: '2000-01-01T00:00:00.000Z',
      solvedAt: '2000-01-01T00:00:00.000Z'
    })
    expect(parsed).not.toHaveProperty('id')
    expect(parsed).not.toHaveProperty('normalizedTitle')
    expect(parsed).not.toHaveProperty('createdAt')
    expect(parsed).not.toHaveProperty('solvedAt')
  })
})

describe('problem source schemas', () => {
  it('requires valid problem, source IDs and http(s) URLs', () => {
    expect(
      createProblemSourceInputSchema.safeParse({ problemId: 'bad', videoUrl: 'https://youtu.be/x' })
        .success
    ).toBe(false)
    expect(
      createProblemSourceInputSchema.safeParse({
        problemId: ID,
        videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
      }).success
    ).toBe(true)
    expect(
      createProblemSourceInputSchema.safeParse({ problemId: ID, videoUrl: 'javascript:alert(1)' })
        .success
    ).toBe(false)
    expect(
      updateProblemSourceInputSchema.safeParse({ id: 'bad', videoUrl: 'https://x.test' }).success
    ).toBe(false)
  })
})
