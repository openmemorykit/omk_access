import { describe, expect, it } from 'vitest'
import { isConfiguredLevel, parsePriorityLevels } from '../../../src/server/domain/priority-levels'

describe('parsePriorityLevels', () => {
  it('reads name:weight pairs and sorts them by weight, strongest first', () => {
    expect(parsePriorityLevels('vip:50 staff:100 soutien:20')).toEqual({
      levels: [{ name: 'staff', weight: 100 }, { name: 'vip', weight: 50 }, { name: 'soutien', weight: 20 }],
      rejected: [],
    })
  })

  it('keeps the convar order between equal weights', () => {
    expect(parsePriorityLevels('b:10 a:10').levels.map((level) => level.name)).toEqual(['b', 'a'])
  })

  it('accepts several spaces, tabs and spaces at the ends', () => {
    expect(parsePriorityLevels('  staff:100   \tvip:50  ').levels).toEqual([{ name: 'staff', weight: 100 }, { name: 'vip', weight: 50 }])
  })

  it('gives no level for an empty or blank string', () => {
    expect(parsePriorityLevels('')).toEqual({ levels: [], rejected: [] })
    expect(parsePriorityLevels('   ')).toEqual({ levels: [], rejected: [] })
  })

  it('accepts the weights 1 and 1000, digits, dashes and underscores in names', () => {
    expect(parsePriorityLevels('a_1:1 b-2:1000').levels).toEqual([{ name: 'b-2', weight: 1000 }, { name: 'a_1', weight: 1 }])
  })

  it.each([
    ['weight 0', 'vip:0'],
    ['weight 1001', 'vip:1001'],
    ['decimal weight', 'vip:1.5'],
    ['negative weight', 'vip:-5'],
    ['empty weight', 'vip:'],
    ['name in capitals', 'VIP:50'],
    ['name of 17 characters', `${'a'.repeat(17)}:50`],
    ['reserved name none', 'none:50'],
    ['pair without a colon', 'vip50'],
    ['two colons', 'vip:50:2'],
    ['empty name', ':50'],
  ])('rejects and lists a pair with %s', (_, pair) => {
    expect(parsePriorityLevels(`staff:100 ${pair}`)).toEqual({ levels: [{ name: 'staff', weight: 100 }], rejected: [pair] })
  })

  it('accepts a name of 16 characters', () => {
    expect(parsePriorityLevels(`${'a'.repeat(16)}:5`).levels).toEqual([{ name: 'a'.repeat(16), weight: 5 }])
  })

  it('rejects the second pair of a name already read', () => {
    expect(parsePriorityLevels('vip:50 vip:60')).toEqual({ levels: [{ name: 'vip', weight: 50 }], rejected: ['vip:60'] })
  })

  it('rejects the 9th valid level, invalid pairs not counting toward the 8', () => {
    const eight = Array.from({ length: 8 }, (_, index) => `level${index}:${index + 1}`)
    const parsed = parsePriorityLevels(['bad', ...eight, 'ninth:9'].join(' '))
    expect(parsed.levels).toHaveLength(8)
    expect(parsed.rejected).toEqual(['bad', 'ninth:9'])
  })
})

describe('isConfiguredLevel', () => {
  it('tells whether a name is one of the configured levels', () => {
    const { levels } = parsePriorityLevels('staff:100 vip:50')
    expect(isConfiguredLevel(levels, 'vip')).toBe(true)
    expect(isConfiguredLevel(levels, 'gold')).toBe(false)
  })
})
