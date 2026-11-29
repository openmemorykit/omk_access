import { FormOutcome } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { formRejection, WhitelistFormFields } from '../../../src/client/domain/entry-errors'
import { EntryError, WhitelistField } from '../../../src/shared'
import { LOCALES, createTranslate, translateEnglish } from '../../support/translate'

describe('formRejection', () => {
  it('puts the error on the field the table names, in the language asked', () => {
    expect(formRejection(EntryError.Duplicate, WhitelistFormFields, translateEnglish)).toEqual({
      outcome: FormOutcome.Rejected,
      fieldErrors: { [WhitelistField.Identifier]: 'Already in the whitelist.' },
    })
    expect(formRejection(EntryError.Duplicate, WhitelistFormFields, createTranslate(LOCALES.fr))).toMatchObject({
      fieldErrors: { [WhitelistField.Identifier]: 'Déjà dans la liste blanche.' },
    })
  })

  it('puts an error that has no field in the message of the form', () => {
    expect(formRejection(EntryError.Full, WhitelistFormFields, translateEnglish)).toEqual({ outcome: FormOutcome.Rejected, message: 'Too many records.' })
  })
})
