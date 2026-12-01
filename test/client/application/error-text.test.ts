import { describe, expect, it } from 'vitest'
import { errorText, UNREADABLE_ERROR } from '../../../src/client/application/error-text'

describe('the text of an error', () => {
  it('is the error turned into text', () => {
    expect(errorText(new Error('transport closed'))).toBe('Error: transport closed')
  })

  it('is a fixed text when the error cannot be turned into text', () => {
    expect(errorText(Object.create(null))).toBe(UNREADABLE_ERROR)
  })
})
