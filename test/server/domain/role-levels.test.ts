import { describe, expect, it } from 'vitest'
import { isDiscordId, parseRoleLevels, strongestRoleLevel } from '../../../src/server/domain/role-levels'
import type { PriorityLevel } from '../../../src/shared'

const LEVELS: readonly PriorityLevel[] = [{ name: 'staff', weight: 100 }, { name: 'vip', weight: 50 }]
const ROLE_A = '111111111111111111'
const ROLE_B = '222222222222222222'
const ROLE_C = '333333333333333333'

describe('isDiscordId', () => {
  it.each(['1'.repeat(17), '9'.repeat(20), '80351110224678912'])('accepts %s', (text) => {
    expect(isDiscordId(text)).toBe(true)
  })

  it.each([
    ['16 digits', '1'.repeat(16)],
    ['21 digits', '1'.repeat(21)],
    ['a letter', `${'1'.repeat(17)}a`],
    ['a space', ` ${'1'.repeat(17)}`],
    ['a line break', `${'1'.repeat(17)}\n`],
    ['an empty text', ''],
  ])('refuses %s', (_label, text) => {
    expect(isDiscordId(text)).toBe(false)
  })
})

describe('parseRoleLevels', () => {
  it('reads role:level pairs whose level exists', () => {
    expect(parseRoleLevels(`${ROLE_A}:vip ${ROLE_B}:staff`, LEVELS)).toEqual({
      levelOfRole: new Map([[ROLE_A, 'vip'], [ROLE_B, 'staff']]),
      invalid: [],
      unknownLevel: [],
    })
  })

  it('ignores a pair whose level is not in the priority levels, and names it', () => {
    expect(parseRoleLevels(`${ROLE_A}:vip ${ROLE_C}:gold`, LEVELS)).toEqual({
      levelOfRole: new Map([[ROLE_A, 'vip']]),
      invalid: [],
      unknownLevel: [`${ROLE_C}:gold`],
    })
  })

  it.each([
    ['no colon', ROLE_A],
    ['two colons', `${ROLE_A}:vip:vip`],
    ['a role ID too short', '1234:vip'],
    ['a role name instead of an ID', 'moderator:vip'],
    ['an empty level', `${ROLE_A}:`],
    ['a second pair for the same role', `${ROLE_A}:staff ${ROLE_A}:vip`],
  ])('refuses %s as invalid', (_label, raw) => {
    const parsed = parseRoleLevels(raw, LEVELS)
    expect(parsed.invalid).toEqual([raw.split(' ').at(-1)])
    expect(parsed.unknownLevel).toEqual([])
  })

  it('gives nothing for an empty text', () => {
    expect(parseRoleLevels('  ', LEVELS)).toEqual({ levelOfRole: new Map(), invalid: [], unknownLevel: [] })
  })
})

describe('strongestRoleLevel', () => {
  const levelOfRole = new Map([[ROLE_A, 'vip'], [ROLE_B, 'staff']])

  it('gives staff to a player with A (vip) and B (staff), staff weighing more', () => {
    expect(strongestRoleLevel([ROLE_A, ROLE_B], levelOfRole, LEVELS)).toBe('staff')
    expect(strongestRoleLevel([ROLE_B, ROLE_A], levelOfRole, LEVELS)).toBe('staff')
  })

  it('gives vip when vip weighs more than staff', () => {
    const vipFirst: readonly PriorityLevel[] = [{ name: 'vip', weight: 900 }, { name: 'staff', weight: 100 }]
    expect(strongestRoleLevel([ROLE_A, ROLE_B], levelOfRole, vipFirst)).toBe('vip')
  })

  it('ignores the roles without a level', () => {
    expect(strongestRoleLevel([ROLE_C, ROLE_A], levelOfRole, LEVELS)).toBe('vip')
  })

  it('ignores a level gone from the priority levels', () => {
    expect(strongestRoleLevel([ROLE_A, ROLE_B], levelOfRole, [{ name: 'vip', weight: 50 }])).toBe('vip')
  })

  it('gives null without a role that has a level', () => {
    expect(strongestRoleLevel([ROLE_C], levelOfRole, LEVELS)).toBeNull()
    expect(strongestRoleLevel([], levelOfRole, LEVELS)).toBeNull()
  })
})
