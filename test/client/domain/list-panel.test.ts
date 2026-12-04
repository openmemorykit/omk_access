import { BadgeTone, IDENTIFIER_PATTERN, ItemKind, MenuPanelSchema, type Item } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { buildListPanel } from '../../../src/client/domain/list-panel'
import { PAGE_SIZE, WhitelistItem, WhitelistPanel } from '../../../src/shared'
import { LONG_LABEL, recordViewsOf, recordViewNumber, listPage } from '../../support/client-fixtures'
import { identifiersOf, refusalsOf } from '../../support/contract-check'
import { LOCALES, createTranslate, translateEnglish } from '../../support/translate'

const ids = (items: readonly Item[]): string[] => items.map((item) => item.id)

describe('buildListPanel', () => {
  it('lists the toggle, Add, Refused attempts, then the entries, in this order (single page)', () => {
    const panel = buildListPanel(listPage(), translateEnglish)
    expect(panel.id).toBe(WhitelistPanel.List)
    expect(ids(panel.items)).toEqual([
      WhitelistItem.Enabled,
      WhitelistItem.Add,
      WhitelistItem.Refused,
      'whitelist.entry-0',
      'whitelist.entry-1',
      'whitelist.entry-2',
    ])
  })

  it.each([true, false])('shows the toggle in the state received (%s)', (whitelistEnabled) => {
    const toggle = buildListPanel(listPage({ whitelistEnabled }), translateEnglish).items[0]
    expect(toggle).toMatchObject({ kind: ItemKind.Toggle, value: whitelistEnabled })
  })

  it('shows the label, or the identifier when there is no label, and the kind of identifier as value', () => {
    const entries = [recordViewNumber(1), recordViewNumber(2, { label: '' })]
    const [first, second] = buildListPanel(listPage({ entries }), translateEnglish).items.slice(3)
    expect(first).toMatchObject({ label: 'Player 1', value: 'license' })
    expect(second).toMatchObject({ label: entries[1]?.identifier, value: 'license' })
  })

  it('adds the Online badge, success tone, for a connected player only', () => {
    const entries = [recordViewNumber(1, { online: true }), recordViewNumber(2, { online: false })]
    const [online, offline] = buildListPanel(listPage({ entries }), translateEnglish).items.slice(3)
    expect(online).toMatchObject({ badge: { tone: BadgeTone.Success, label: 'Online' } })
    expect(offline).not.toHaveProperty('badge')
  })

  it('shows the whole identifier as value when it has no kind', () => {
    const panel = buildListPanel(listPage({ entries: [recordViewNumber(1, { identifier: 'nokind' })] }), translateEnglish)
    expect(panel.items[3]).toMatchObject({ value: 'nokind' })
  })

  it('says the page and the count in the subtitle', () => {
    const panel = buildListPanel(listPage({ page: 2, pageCount: 7, total: 342 }), translateEnglish)
    expect(panel.subtitle).toBe('Page 2 of 7 · 342 identifiers')
  })

  it('has only the Next page link on page 1 of 3, valued with the target page', () => {
    const items = buildListPanel(listPage({ page: 1, pageCount: 3, total: 120, entries: recordViewsOf(PAGE_SIZE) }), translateEnglish).items
    expect(ids(items).filter((id) => id.startsWith('whitelist.page'))).toEqual([WhitelistItem.NextPage])
    expect(items.at(-1)).toMatchObject({ id: WhitelistItem.NextPage, label: 'Next page', value: '2/3' })
  })

  it('has both links on page 2 of 3, Previous first and Next last', () => {
    const items = buildListPanel(listPage({ page: 2, pageCount: 3, total: 120, entries: recordViewsOf(PAGE_SIZE) }), translateEnglish).items
    expect(ids(items).slice(0, 4)).toEqual([WhitelistItem.Enabled, WhitelistItem.Add, WhitelistItem.Refused, WhitelistItem.PreviousPage])
    expect(items[3]).toMatchObject({ label: 'Previous page', value: '1/3' })
    expect(items.at(-1)).toMatchObject({ id: WhitelistItem.NextPage, value: '3/3' })
  })

  it('has only the Previous page link on the last page', () => {
    const items = buildListPanel(listPage({ page: 3, pageCount: 3, total: 120 }), translateEnglish).items
    expect(ids(items).filter((id) => id.startsWith('whitelist.page'))).toEqual([WhitelistItem.PreviousPage])
  })

  it.each(Object.entries(LOCALES))('passes the contract schema with a full page, in %s', (_language, texts) => {
    const entries = recordViewsOf(PAGE_SIZE).map((record) => ({ ...record, label: LONG_LABEL }))
    const panel = buildListPanel(listPage({ page: 2, pageCount: 20, total: 1000, entries }), createTranslate(texts))
    expect(refusalsOf(MenuPanelSchema, panel)).toBe('')
    expect(identifiersOf(panel).every((id) => IDENTIFIER_PATTERN.test(id))).toBe(true)
  })

  it('cuts an identifier that does not fit a label or a value of the contract', () => {
    const identifier = `custom:${'x'.repeat(74)}`
    const panel = buildListPanel(listPage({ entries: [recordViewNumber(1, { identifier, label: '' })] }), translateEnglish)
    expect(refusalsOf(MenuPanelSchema, panel)).toBe('')
  })

  it('says the whitelist is empty in a row, since the toggle keeps the panel from being empty', () => {
    const panel = buildListPanel(listPage({ total: 0, entries: [] }), translateEnglish)
    expect(panel.items.at(-1)).toMatchObject({ id: 'whitelist.empty', kind: ItemKind.Section, label: 'Nobody in the whitelist yet' })
  })
})
