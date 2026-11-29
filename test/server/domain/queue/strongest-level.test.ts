import { describe, expect, it } from 'vitest'
import { NO_LEVEL, strongestLevel } from '../../../../src/server/domain/queue/strongest-level'
import type { PriorityLevel } from '../../../../src/shared'

const LEVELS: readonly PriorityLevel[] = [
  { name: 'staff', weight: 100 },
  { name: 'vip', weight: 50 },
  { name: 'soutien', weight: 20 },
]

describe('strongestLevel', () => {
  it('ignores a name missing from the configured levels', () => {
    expect(strongestLevel(['vip', 'ancien'], LEVELS)).toEqual({ weight: 50, levelName: 'vip' })
  })

  it('treats only unknown names as no level', () => {
    expect(strongestLevel(['ancien'], LEVELS)).toEqual(NO_LEVEL)
    expect(NO_LEVEL).toEqual({ weight: 0, levelName: null })
  })

  it('takes the strongest of two known levels', () => {
    expect(strongestLevel(['soutien', 'staff'], LEVELS)).toEqual({ weight: 100, levelName: 'staff' })
  })

  it('gives no level without priorities or without configured levels', () => {
    expect(strongestLevel([], LEVELS)).toEqual(NO_LEVEL)
    expect(strongestLevel(['vip'], [])).toEqual(NO_LEVEL)
  })
})
