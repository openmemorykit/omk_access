import { describe, expect, it } from 'vitest'
import { isAdministratorGroup, isGroupName, parseAdministratorGroupNames, parseGroupNames } from '../../../src/server/domain/group-names'
import { strongestGroup } from '../../../src/server/domain/group-levels'
import { parseLevelPairs } from '../../../src/server/domain/level-pairs'
import type { PriorityLevel } from '../../../src/shared'

const LEVELS: readonly PriorityLevel[] = [{ name: 'staff', weight: 100 }, { name: 'vip', weight: 50 }]

describe('isGroupName', () => {
  it.each(['admin', 'owner', 'user', 'vip_2', 'a', 'x'.repeat(32)])('accepts %s', (name) => {
    expect(isGroupName(name)).toBe(true)
  })

  it.each([
    ['a capital', 'Admin'],
    ['a dash', 'super-admin'],
    ['33 characters', 'x'.repeat(33)],
    ['an empty text', ''],
    ['a space', 'ad min'],
    ['a colour code', '^1admin'],
    ['a number', 1],
    ['null', null],
    ['undefined', undefined],
    ['an object', { group: 'admin' }],
  ])('refuses %s', (_label, value) => {
    expect(isGroupName(value)).toBe(false)
  })
})

describe('parseGroupNames', () => {
  it('reads names separated by spaces and drops duplicates', () => {
    expect(parseGroupNames('  admin \t owner admin ')).toEqual({ groups: ['admin', 'owner'], rejected: [] })
  })

  it('ignores an invalid name and names it once', () => {
    expect(parseGroupNames('admin Owner% owner')).toEqual({ groups: ['admin', 'owner'], rejected: ['Owner%'] })
  })
})

describe('isAdministratorGroup', () => {
  it('is true only for a group of the list', () => {
    expect(isAdministratorGroup('admin', ['admin', 'owner'])).toBe(true)
    expect(isAdministratorGroup('user', ['admin', 'owner'])).toBe(false)
    expect(isAdministratorGroup(null, ['admin', 'owner'])).toBe(false)
  })
})

describe('parseLevelPairs with group names', () => {
  it('reads group:level pairs whose level exists', () => {
    expect(parseLevelPairs('vip:vip mod:staff', LEVELS, isGroupName)).toEqual({ levelOfKey: new Map([['vip', 'vip'], ['mod', 'staff']]), invalid: [], unknownLevel: [] })
  })

  it('ignores a pair whose level is not in the priority levels, and names it', () => {
    expect(parseLevelPairs('vip:vip donor:gold', LEVELS, isGroupName)).toEqual({ levelOfKey: new Map([['vip', 'vip']]), invalid: [], unknownLevel: [{ pair: 'donor:gold', position: 2 }] })
  })

  it.each([
    ['no colon', 'vip'],
    ['two colons', 'vip:vip:vip'],
    ['an invalid group', 'VIP:vip'],
    ['an empty level', 'vip:'],
    ['a second pair for the same group', 'vip:staff vip:vip'],
  ])('ignores a pair with %s, and names it', (_label, raw) => {
    const parsed = parseLevelPairs(raw, LEVELS, isGroupName)
    expect(parsed.invalid).toEqual([{ pair: raw.split(' ').at(-1), position: raw.split(' ').length }])
    expect(parsed.unknownLevel).toEqual([])
  })

  it('gives nothing for an empty text', () => {
    expect(parseLevelPairs('', LEVELS, isGroupName)).toEqual({ levelOfKey: new Map(), invalid: [], unknownLevel: [] })
  })
})

describe('strongestGroup', () => {
  const levelOfGroup = new Map([['vip', 'vip'], ['mod', 'staff']])

  it('keeps the group whose level weighs the most', () => {
    expect(strongestGroup(['user', 'vip', 'mod'], levelOfGroup, LEVELS)).toBe('mod')
  })

  it('keeps the first group when none has a level', () => {
    expect(strongestGroup(['user', 'admin'], levelOfGroup, LEVELS)).toBe('user')
  })

  it('gives null without any group', () => {
    expect(strongestGroup([], levelOfGroup, LEVELS)).toBeNull()
  })
})

describe('parseAdministratorGroupNames', () => {
  it('reads the names like parseGroupNames without the keyword none', () => {
    expect(parseAdministratorGroupNames('admin Owner% owner')).toEqual({ groups: ['admin', 'owner'], rejected: ['Owner%'] })
  })

  it.each(['none', ' NONE ', 'None'])('gives no group and rejects nothing for %j', (raw) => {
    expect(parseAdministratorGroupNames(raw)).toEqual({ groups: [], rejected: [] })
  })

  it('lets none win and rejects every other word, valid or not', () => {
    expect(parseAdministratorGroupNames('admin none Bad-Name none')).toEqual({ groups: [], rejected: ['admin', 'Bad-Name'] })
  })
})
