import { describe, expect, it } from 'vitest'
import { utf8Length } from '../../../src/server/infrastructure/utf8-length'

describe('utf8Length', () => {
  it.each([
    ['', 0],
    ['abc', 3],
    ['é', 2],
    ['€', 3],
    ['𝒳', 4],
    ['a€𝒳', 8],
  ])('counts the bytes of %j as %i', (text, bytes) => {
    expect(utf8Length(text)).toBe(bytes)
  })
})
