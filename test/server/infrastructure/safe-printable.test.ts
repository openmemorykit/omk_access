import { describe, expect, it } from 'vitest'
import { printableText } from '../../../src/server/infrastructure/safe-printable'

describe('printableText', () => {
  it('neutralises colour codes, controls and invisible characters like printable', () => {
    expect(printableText('a^1b\nc‮d')).toBe('a^ 1b c d')
  })

  it('cuts at the maximum length', () => {
    expect(printableText('abcdef', 3)).toBe('abc')
  })

  it('never keeps half of a surrogate pair when the cut falls inside it', () => {
    expect(printableText('ab\u{1F600}cd', 3)).toBe('ab')
    expect(printableText('ab\u{1F600}cd', 4)).toBe('ab\u{1F600}')
  })

  it('drops lone surrogates anywhere in the text', () => {
    expect(printableText('a\uD83Db\uDE00c')).toBe('abc')
  })
})
