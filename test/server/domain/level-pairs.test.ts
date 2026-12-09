import { describe, expect, it } from 'vitest'
import { parseLevelPairs } from '../../../src/server/domain/level-pairs'
import type { PriorityLevel } from '../../../src/shared'

const LEVELS: readonly PriorityLevel[] = [{ name: 'staff', weight: 100 }, { name: 'vip', weight: 50 }]

function isLowercaseKey(key: string): boolean {
  return /^[a-z]+$/.test(key)
}

describe('parseLevelPairs', () => {
  it('reads key:level pairs split on any whitespace', () => {
    expect(parseLevelPairs('a:vip\n b:staff\t', LEVELS, isLowercaseKey)).toEqual({ levelOfKey: new Map([['a', 'vip'], ['b', 'staff']]), invalid: [], unknownLevel: [] })
  })

  it('gives nothing for an empty text', () => {
    expect(parseLevelPairs('  ', LEVELS, isLowercaseKey)).toEqual({ levelOfKey: new Map(), invalid: [], unknownLevel: [] })
  })

  it.each(['a', 'a:', ':vip', 'a:vip:staff', 'A:vip', 'a1:vip'])('flags the pair %j as invalid', (pair) => {
    expect(parseLevelPairs(pair, LEVELS, isLowercaseKey)).toEqual({ levelOfKey: new Map(), invalid: [{ pair, position: 1 }], unknownLevel: [] })
  })

  it('flags a repeated key as invalid and keeps the first level', () => {
    expect(parseLevelPairs('a:vip a:staff', LEVELS, isLowercaseKey)).toEqual({ levelOfKey: new Map([['a', 'vip']]), invalid: [{ pair: 'a:staff', position: 2 }], unknownLevel: [] })
  })

  it('flags a level missing from the configured levels', () => {
    expect(parseLevelPairs('a:gold b:vip', LEVELS, isLowercaseKey)).toEqual({ levelOfKey: new Map([['b', 'vip']]), invalid: [], unknownLevel: [{ pair: 'a:gold', position: 1 }] })
  })

  it('gives the 1-based position of each flagged pair', () => {
    const parsed = parseLevelPairs('a:vip x\nb:gold a:staff', LEVELS, isLowercaseKey)
    expect(parsed.invalid).toEqual([{ pair: 'x', position: 2 }, { pair: 'a:staff', position: 4 }])
    expect(parsed.unknownLevel).toEqual([{ pair: 'b:gold', position: 3 }])
  })
})
