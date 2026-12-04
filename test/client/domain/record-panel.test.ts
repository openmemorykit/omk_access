import { ActionVariant, CYCLE_MAX_OPTIONS, IDENTIFIER_PATTERN, ItemKind, MenuPanelSchema, type Item } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { buildRecordPanel } from '../../../src/client/domain/record-panel'
import { RecordItem } from '../../../src/shared'
import { LONG_LABEL, recordViewNumber } from '../../support/client-fixtures'
import { identifiersOf, refusalsOf } from '../../support/contract-check'
import { RECORD_VIEW, LEVELS, levelsOf } from '../../support/shared-fixtures'
import { LOCALES, createTranslate, translateEnglish } from '../../support/translate'

function cycleOf(items: readonly Item[]): Extract<Item, { kind: 'cycle' }> {
  const cycle = items.find((item) => item.id === RecordItem.Level)
  if (cycle?.kind !== ItemKind.Cycle) throw new Error('no cycle')
  return cycle
}

describe('buildRecordPanel', () => {
  it('has the whitelist toggle, the priority cycle, the date and Remove the record, in this order', () => {
    const panel = buildRecordPanel(RECORD_VIEW, LEVELS, translateEnglish)
    expect(panel.id).toBe('record.main')
    expect(panel.items.map((item) => item.id)).toEqual(['record.allowed', 'record.level', 'record.added-at', 'record.remove'])
  })

  it.each([true, false])('shows the whitelist toggle as received (%s)', (allowed) => {
    expect(buildRecordPanel({ ...RECORD_VIEW, allowed }, LEVELS, translateEnglish).items[0]).toMatchObject({ kind: ItemKind.Toggle, value: allowed })
  })

  it('offers None, then the levels from the weakest to the strongest, on the level received', () => {
    const cycle = cycleOf(buildRecordPanel(RECORD_VIEW, LEVELS, translateEnglish).items)
    expect(cycle.options).toEqual([
      { id: 'priority.none', label: 'None' },
      { id: 'priority.level.vip', label: 'vip' },
      { id: 'priority.level.staff', label: 'staff' },
    ])
    expect(cycle.value).toBe('priority.level.vip')
  })

  it('does not trust the order of the levels it receives', () => {
    const cycle = cycleOf(buildRecordPanel(RECORD_VIEW, [...LEVELS].reverse(), translateEnglish).items)
    expect(cycle.options.map((option) => option.label)).toEqual(['None', 'vip', 'staff'])
  })

  it('stands on None for a player with no level', () => {
    expect(cycleOf(buildRecordPanel({ ...RECORD_VIEW, priority: null }, LEVELS, translateEnglish).items).value).toBe('priority.none')
  })

  it('stands on None and adds an Unknown level row when the level is not configured any more', () => {
    const panel = buildRecordPanel({ ...RECORD_VIEW, priority: 'gone' }, LEVELS, translateEnglish)
    expect(cycleOf(panel.items).value).toBe('priority.none')
    expect(panel.items.map((item) => item.id)).toContain('record.unknown-level')
    expect(panel.items.find((item) => item.id === RecordItem.UnknownLevel)).toMatchObject({ kind: ItemKind.Section, label: 'Unknown level: gone' })
  })

  it('has no Unknown level row for a known level or for none', () => {
    for (const priority of ['vip', null]) {
      expect(buildRecordPanel({ ...RECORD_VIEW, priority }, LEVELS, translateEnglish).items.map((item) => item.id)).not.toContain(RecordItem.UnknownLevel)
    }
  })

  it('shows the date of addition as AAAA-MM-JJ', () => {
    const panel = buildRecordPanel({ ...RECORD_VIEW, addedAt: Date.UTC(2026, 10, 29, 23, 59) }, LEVELS, translateEnglish)
    expect(panel.items.find((item) => item.id === RecordItem.AddedAt)).toMatchObject({ label: 'Added on 2026-11-29' })
  })

  it('keeps a date that cannot be shown from breaking the panel', () => {
    const panel = buildRecordPanel({ ...RECORD_VIEW, addedAt: Number.MAX_SAFE_INTEGER }, LEVELS, translateEnglish)
    expect(refusalsOf(MenuPanelSchema, panel)).toBe('')
  })

  it('ends with Remove the record, a danger action', () => {
    expect(buildRecordPanel(RECORD_VIEW, LEVELS, translateEnglish).items.at(-1)).toMatchObject({
      id: RecordItem.Remove,
      kind: ItemKind.Action,
      label: 'Remove the record',
      variant: ActionVariant.Danger,
    })
  })

  it('works without any level: the cycle offers None only', () => {
    expect(cycleOf(buildRecordPanel({ ...RECORD_VIEW, priority: null }, [], translateEnglish).items).options).toHaveLength(1)
  })

  it.each(Object.entries(LOCALES))('passes the contract schema with a 24-character label and 8 levels, in %s', (_language, texts) => {
    const record = recordViewNumber(1, { label: LONG_LABEL, priority: 'level3' })
    const panel = buildRecordPanel(record, levelsOf(8), createTranslate(texts))
    expect(refusalsOf(MenuPanelSchema, panel)).toBe('')
    expect(identifiersOf(panel).every((id) => IDENTIFIER_PATTERN.test(id))).toBe(true)
    expect(cycleOf(panel.items).options.length).toBeLessThanOrEqual(CYCLE_MAX_OPTIONS)
  })
})
