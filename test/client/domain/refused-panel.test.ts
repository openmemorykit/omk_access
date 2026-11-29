import { IDENTIFIER_PATTERN, ItemKind, MenuPanelSchema } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { buildRefusedPanel } from '../../../src/client/domain/refused-panel'
import { RECENT_REFUSALS_MAX, WhitelistPanel } from '../../../src/shared'
import { LONG_PLAYER_NAME, refusalNumber } from '../../support/client-fixtures'
import { identifiersOf, refusalsOf } from '../../support/contract-check'
import { LOCALES, createTranslate, translateEnglish } from '../../support/translate'

describe('buildRefusedPanel', () => {
  it('has one row per attempt: the name as label, the identifier as value', () => {
    const refusals = [refusalNumber(1), refusalNumber(2)]
    const panel = buildRefusedPanel(refusals, translateEnglish)
    expect(panel.id).toBe(WhitelistPanel.Refused)
    expect(panel.items).toMatchObject([
      { id: 'whitelist.refusal-0', kind: ItemKind.Link, label: 'Visitor 1', value: refusals[0]?.identifier },
      { id: 'whitelist.refusal-1', kind: ItemKind.Link, label: 'Visitor 2', value: refusals[1]?.identifier },
    ])
  })

  it('tells when the attempt happened, in UTC', () => {
    const panel = buildRefusedPanel([{ ...refusalNumber(1), refusedAt: Date.UTC(2026, 10, 29, 21, 5, 9) }], translateEnglish)
    expect(panel.items[0]).toMatchObject({ description: 'Refused at 21:05:09' })
  })

  it('has an empty text and no row when nobody was refused', () => {
    const panel = buildRefusedPanel([], translateEnglish)
    expect(panel.items).toEqual([])
    expect(panel.emptyText).toBe('No refused attempt')
  })

  it.each(Object.entries(LOCALES))('passes the contract schema with 20 attempts and a 24-character name, in %s', (_language, texts) => {
    const refusals = Array.from({ length: RECENT_REFUSALS_MAX }, (_unused, index) => ({ ...refusalNumber(index), playerName: LONG_PLAYER_NAME }))
    const panel = buildRefusedPanel(refusals, createTranslate(texts))
    expect(refusalsOf(MenuPanelSchema, panel)).toBe('')
    expect(identifiersOf(panel).every((id) => IDENTIFIER_PATTERN.test(id))).toBe(true)
  })

  it('cuts an identifier longer than a value of the contract', () => {
    const panel = buildRefusedPanel([{ ...refusalNumber(1), identifier: `custom:${'x'.repeat(74)}` }], translateEnglish)
    expect(refusalsOf(MenuPanelSchema, panel)).toBe('')
  })
})
