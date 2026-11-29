import { FormPanelSchema, IDENTIFIER_PATTERN, ItemKind, RuleKind, TextFormat, type Item } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { buildPriorityAddForm } from '../../../src/client/domain/priority-add-form'
import { ENTRY_LABEL_MAX_LENGTH, IDENTIFIER_MAX_LENGTH, PriorityField, PriorityPanel } from '../../../src/shared'
import { identifiersOf, refusalsOf } from '../../support/contract-check'
import { LEVELS, levelsOf } from '../../support/shared-fixtures'
import { LOCALES, createTranslate, translateEnglish } from '../../support/translate'

function cycleOf(items: readonly Item[]): Extract<Item, { kind: 'cycle' }> {
  const cycle = items.find((item) => item.id === PriorityField.Level)
  if (cycle?.kind !== ItemKind.Cycle) throw new Error('no cycle')
  return cycle
}

describe('buildPriorityAddForm', () => {
  const form = buildPriorityAddForm(LEVELS, translateEnglish)

  it('has the identifier, the label, then the Level cycle', () => {
    expect(form.id).toBe(PriorityPanel.Add)
    expect(form.items).toMatchObject([
      {
        id: PriorityField.Identifier,
        kind: ItemKind.Text,
        maxLength: IDENTIFIER_MAX_LENGTH,
        rules: [{ kind: RuleKind.Required }, { kind: RuleKind.Format, format: TextFormat.PlayerIdentifier }],
      },
      { id: PriorityField.Label, kind: ItemKind.Text, maxLength: ENTRY_LABEL_MAX_LENGTH },
      { id: PriorityField.Level, kind: ItemKind.Cycle, label: 'Level' },
    ])
  })

  it('offers the levels from the weakest to the strongest, without None, starting on the weakest', () => {
    const cycle = cycleOf(form.items)
    expect(cycle.options).toEqual([
      { id: 'priority.level.vip', label: 'vip' },
      { id: 'priority.level.staff', label: 'staff' },
    ])
    expect(cycle.value).toBe('priority.level.vip')
  })

  it('has nothing to start on when there is no level: the contract refuses it, so callers do not open it', () => {
    const empty = buildPriorityAddForm([], translateEnglish)
    expect(cycleOf(empty.items).value).toBe('')
    expect(refusalsOf(FormPanelSchema, empty)).not.toBe('')
  })

  it.each(Object.entries(LOCALES))('passes the contract schema with 8 levels, in %s', (_language, texts) => {
    const eight = buildPriorityAddForm(levelsOf(8), createTranslate(texts))
    expect(refusalsOf(FormPanelSchema, eight)).toBe('')
    expect(identifiersOf(eight).every((id) => IDENTIFIER_PATTERN.test(id))).toBe(true)
    expect(cycleOf(eight.items).options).toHaveLength(8)
  })
})
