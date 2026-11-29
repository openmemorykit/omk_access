import { FormPanelSchema, IDENTIFIER_PATTERN, ItemKind, RuleKind, TextFormat } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { buildAddForm } from '../../../src/client/domain/add-form'
import { ENTRY_LABEL_MAX_LENGTH, IDENTIFIER_MAX_LENGTH, WhitelistField, WhitelistPanel } from '../../../src/shared'
import { LONG_LABEL } from '../../support/client-fixtures'
import { identifiersOf, refusalsOf } from '../../support/contract-check'
import { LOCALES, createTranslate, translateEnglish } from '../../support/translate'
import { LICENSE_IDENTIFIER } from '../../support/shared-fixtures'

describe('buildAddForm', () => {
  it('has a required identifier of the player identifier format, then a label', () => {
    const form = buildAddForm(null, translateEnglish)
    expect(form.id).toBe(WhitelistPanel.Add)
    expect(form.items).toMatchObject([
      {
        id: WhitelistField.Identifier,
        kind: ItemKind.Text,
        value: '',
        maxLength: IDENTIFIER_MAX_LENGTH,
        rules: [{ kind: RuleKind.Required }, { kind: RuleKind.Format, format: TextFormat.PlayerIdentifier }],
      },
      { id: WhitelistField.Label, kind: ItemKind.Text, value: '', maxLength: ENTRY_LABEL_MAX_LENGTH },
    ])
  })

  it('starts with the values of the refused attempt it was opened from', () => {
    const form = buildAddForm({ identifier: LICENSE_IDENTIFIER, label: 'Visitor' }, translateEnglish)
    expect(form.items).toMatchObject([{ value: LICENSE_IDENTIFIER }, { value: 'Visitor' }])
  })

  it.each(Object.entries(LOCALES))('passes the contract schema with the longest prefill, in %s', (_language, texts) => {
    const form = buildAddForm({ identifier: 'x'.repeat(IDENTIFIER_MAX_LENGTH), label: LONG_LABEL }, createTranslate(texts))
    expect(refusalsOf(FormPanelSchema, form)).toBe('')
    expect(identifiersOf(form).every((id) => IDENTIFIER_PATTERN.test(id))).toBe(true)
  })

  it('cuts a prefill longer than the fields', () => {
    const form = buildAddForm({ identifier: 'x'.repeat(200), label: 'y'.repeat(100) }, translateEnglish)
    expect(refusalsOf(FormPanelSchema, form)).toBe('')
  })
})
