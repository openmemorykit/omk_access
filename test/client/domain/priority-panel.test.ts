import { ActionVariant, BadgeTone, IDENTIFIER_PATTERN, ItemKind, MenuPanelSchema, type Item } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { buildPriorityPanel } from '../../../src/client/domain/priority-panel'
import { PAGE_SIZE, PriorityItem, PriorityPanel } from '../../../src/shared'
import { LONG_LABEL, recordViewsOf, recordViewNumber, priorityPage } from '../../support/client-fixtures'
import { identifiersOf, refusalsOf } from '../../support/contract-check'
import { LEVELS, levelsOf } from '../../support/shared-fixtures'
import { LOCALES, createTranslate, translateEnglish } from '../../support/translate'

const ids = (items: readonly Item[]): string[] => items.map((item) => item.id)

describe('buildPriorityPanel', () => {
  it('lists Add, then one row per record', () => {
    const panel = buildPriorityPanel(priorityPage(), LEVELS, translateEnglish)
    expect(panel.id).toBe(PriorityPanel.List)
    expect(ids(panel.items)).toEqual([PriorityItem.Add, 'priority.entry-0', 'priority.entry-1', 'priority.entry-2'])
    expect(panel.items[0]).toMatchObject({ kind: ItemKind.Action, variant: ActionVariant.Primary, label: 'Add' })
  })

  it('shows the level as value and the Online badge on each row', () => {
    const entries = [recordViewNumber(1, { priority: 'staff', online: true }), recordViewNumber(2, { priority: 'vip', online: false })]
    const [online, offline] = buildPriorityPanel(priorityPage({ entries }), LEVELS, translateEnglish).items.slice(1)
    expect(online).toMatchObject({ label: 'Player 1', value: 'staff', badge: { tone: BadgeTone.Success, label: 'Online' } })
    expect(offline).toMatchObject({ label: 'Player 2', value: 'vip' })
    expect(offline).not.toHaveProperty('badge')
  })

  it('shows an empty value for a record without level, which the priorities page should not hold', () => {
    const panel = buildPriorityPanel(priorityPage({ entries: [recordViewNumber(1, { priority: null })] }), LEVELS, translateEnglish)
    expect(panel.items[1]).toMatchObject({ value: '' })
  })

  it('has no Add row, and says why, when the server has no level', () => {
    const panel = buildPriorityPanel(priorityPage(), [], translateEnglish)
    expect(ids(panel.items)).not.toContain(PriorityItem.Add)
    expect(panel.items[0]).toMatchObject({ id: 'priority.no-levels', kind: ItemKind.Section, label: 'No level configured on the server' })
  })

  it('pages like the whitelist: Next only on page 1, both on page 2 of 3', () => {
    const entries = recordViewsOf(PAGE_SIZE)
    const first = buildPriorityPanel(priorityPage({ page: 1, pageCount: 3, total: 120, entries }), LEVELS, translateEnglish).items
    expect(ids(first).filter((id) => id.startsWith('priority.page'))).toEqual([PriorityItem.NextPage])
    const second = buildPriorityPanel(priorityPage({ page: 2, pageCount: 3, total: 120, entries }), LEVELS, translateEnglish).items
    expect(ids(second).filter((id) => id.startsWith('priority.page'))).toEqual([PriorityItem.PreviousPage, PriorityItem.NextPage])
    expect(second.at(-1)).toMatchObject({ value: '3/3' })
  })

  it('says the page and the count in the subtitle, and says nobody has a level when it is empty', () => {
    const panel = buildPriorityPanel(priorityPage({ page: 1, pageCount: 1, total: 0, entries: [] }), LEVELS, translateEnglish)
    expect(panel.subtitle).toBe('Page 1 of 1 · 0 identifiers')
    expect(panel.items.at(-1)).toMatchObject({ id: 'priority.empty', label: 'Nobody has a priority level' })
  })

  it.each(Object.entries(LOCALES))('passes the contract schema with a full page and 8 levels, in %s', (_language, texts) => {
    const entries = recordViewsOf(PAGE_SIZE).map((record) => ({ ...record, label: LONG_LABEL, priority: 'level7' }))
    const panel = buildPriorityPanel(priorityPage({ page: 2, pageCount: 20, total: 1000, entries }), levelsOf(8), createTranslate(texts))
    expect(refusalsOf(MenuPanelSchema, panel)).toBe('')
    expect(identifiersOf(panel).every((id) => IDENTIFIER_PATTERN.test(id))).toBe(true)
  })
})
