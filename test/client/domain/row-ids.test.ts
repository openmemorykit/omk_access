import { describe, expect, it } from 'vitest'
import { RowPrefix, indexOfRow, rowId } from '../../../src/client/domain/row-ids'

describe('row ids', () => {
  it('reads back the index of each row of the page', () => {
    expect([0, 1, 49].map((index) => indexOfRow(RowPrefix.WhitelistEntry, rowId(RowPrefix.WhitelistEntry, index), 50))).toEqual([0, 1, 49])
  })

  it('ignores a row past the end of the page, or of another list', () => {
    expect(indexOfRow(RowPrefix.WhitelistEntry, rowId(RowPrefix.WhitelistEntry, 3), 3)).toBeUndefined()
    expect(indexOfRow(RowPrefix.WhitelistEntry, rowId(RowPrefix.PriorityEntry, 0), 3)).toBeUndefined()
  })

  it.each(['whitelist.entry-', 'whitelist.entry--1', 'whitelist.entry-01', 'whitelist.entry-1.0', 'whitelist.entry-1e0', 'whitelist.entry- 1', 'whitelist.entry-0x1', 'whitelist.entry-NaN', 'whitelist.add-entry'])(
    'ignores %j, which is not a row id this page wrote',
    (rowIdentifier) => {
      expect(indexOfRow(RowPrefix.WhitelistEntry, rowIdentifier, 3)).toBeUndefined()
    },
  )
})
