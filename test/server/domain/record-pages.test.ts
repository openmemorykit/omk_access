import { describe, expect, it } from 'vitest'
import { pageOf, priorityPageOf } from '../../../src/server/domain/record-pages'
import { LICENSE_IDENTIFIER, OTHER_LICENSE, START, THIRD_LICENSE, recordOf, recordsOf } from '../../support/fake-ports'

const NOBODY_ONLINE: ReadonlySet<string> = new Set()

describe('pageOf', () => {
  it.each([
    [0, 1, 0],
    [50, 1, 50],
    [51, 2, 50],
    [1000, 20, 50],
  ])('splits %i allowed records into %i pages, %i on the first', (count, pageCount, firstPageSize) => {
    const page = pageOf(recordsOf(count), 1, NOBODY_ONLINE, true)
    expect(page).toMatchObject({ whitelistEnabled: true, page: 1, pageCount, total: count })
    expect(page.entries).toHaveLength(firstPageSize)
  })

  it('shows the 51st record alone on the second page', () => {
    const page = pageOf(recordsOf(51), 2, NOBODY_ONLINE, false)
    expect(page.entries.map((entry) => entry.addedAt)).toEqual([START + 50])
    expect(page.whitelistEnabled).toBe(false)
  })

  it('brings a page out of bounds back to the last one, or to 1 when empty', () => {
    expect(pageOf(recordsOf(51), 7, NOBODY_ONLINE, true).page).toBe(2)
    expect(pageOf([], 3, NOBODY_ONLINE, true).page).toBe(1)
    expect(pageOf(recordsOf(51), 0, NOBODY_ONLINE, true).page).toBe(1)
    expect(pageOf(recordsOf(51), Number.NaN, NOBODY_ONLINE, true).page).toBe(1)
    expect(pageOf(recordsOf(51), 1.5, NOBODY_ONLINE, true).page).toBe(1)
  })

  it('sorts by addedAt, then by identifier, whatever the order received', () => {
    const records = [recordOf(THIRD_LICENSE, { addedAt: START }), recordOf(OTHER_LICENSE, { addedAt: START + 1 }), recordOf(LICENSE_IDENTIFIER, { addedAt: START })]
    expect(pageOf(records, 1, NOBODY_ONLINE, true).entries.map((entry) => entry.identifier)).toEqual([LICENSE_IDENTIFIER, THIRD_LICENSE, OTHER_LICENSE])
    expect(pageOf([...records].reverse(), 1, NOBODY_ONLINE, true).entries.map((entry) => entry.identifier)).toEqual([LICENSE_IDENTIFIER, THIRD_LICENSE, OTHER_LICENSE])
  })

  it('keeps two records of the same identifier and instant next to each other', () => {
    const records = [recordOf(LICENSE_IDENTIFIER, { label: 'first' }), recordOf(LICENSE_IDENTIFIER, { label: 'second' })]
    expect(pageOf(records, 1, NOBODY_ONLINE, true).entries.map((entry) => entry.label)).toEqual(['first', 'second'])
  })

  it('marks an entry online when a connected player carries its identifier', () => {
    const records = [recordOf(LICENSE_IDENTIFIER), recordOf(OTHER_LICENSE, { addedAt: START + 1 })]
    const entries = pageOf(records, 1, new Set([OTHER_LICENSE]), true).entries
    expect(entries.map((entry) => entry.online)).toEqual([false, true])
  })

  it('leaves out the records that only have a level', () => {
    const records = [recordOf(LICENSE_IDENTIFIER), recordOf(OTHER_LICENSE, { allowed: false, priority: 'vip' })]
    const page = pageOf(records, 1, NOBODY_ONLINE, true)
    expect(page.total).toBe(1)
    expect(page.entries).toEqual([{ identifier: LICENSE_IDENTIFIER, label: 'Alex', addedAt: START, online: false, allowed: true, priority: null }])
  })
})

describe('priorityPageOf', () => {
  it('lists only the records that have a level, with the same bounds', () => {
    const records = [
      recordOf(LICENSE_IDENTIFIER),
      recordOf(OTHER_LICENSE, { allowed: false, priority: 'vip' }),
      recordOf(THIRD_LICENSE, { priority: 'gone', addedAt: START + 1 }),
    ]
    const page = priorityPageOf(records, 4, new Set([THIRD_LICENSE]))
    expect(page).toMatchObject({ page: 1, pageCount: 1, total: 2 })
    expect(page.entries.map((entry) => [entry.identifier, entry.priority, entry.online])).toEqual([[OTHER_LICENSE, 'vip', false], [THIRD_LICENSE, 'gone', true]])
    expect(page).not.toHaveProperty('whitelistEnabled')
  })

  it('splits 51 records with a level into two pages', () => {
    expect(priorityPageOf(recordsOf(51, { priority: 'vip' }), 2, NOBODY_ONLINE)).toMatchObject({ page: 2, pageCount: 2, total: 51 })
  })
})
