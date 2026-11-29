import * as v from 'valibot'
import { describe, expect, it } from 'vitest'
import { RESERVED_OBJECT_KEYS, refusingReservedKeys } from '../../src/shared'
import { parsedJson } from '../support/shared-fixtures'

const ANYTHING = refusingReservedKeys(v.unknown())

function accepts(value: unknown): boolean {
  return v.safeParse(ANYTHING, value).success
}

describe('refusingReservedKeys', () => {
  it('lists the prototype keys', () => {
    expect(RESERVED_OBJECT_KEYS).toEqual(expect.arrayContaining(['__proto__', 'constructor', 'prototype']))
  })

  it('accepts plain values and shallow structures', () => {
    expect(accepts(1)).toBe(true)
    expect(accepts('text')).toBe(true)
    expect(accepts({ list: [{ name: 'vip' }] })).toBe(true)
  })

  it.each(['__proto__', 'constructor', 'prototype'])('refuses %s at the root, in an object and in an array', (key) => {
    expect(accepts(parsedJson(`{"${key}":1}`))).toBe(false)
    expect(accepts(parsedJson(`{"a":{"${key}":1}}`))).toBe(false)
    expect(accepts(parsedJson(`{"a":[{"${key}":1}]}`))).toBe(false)
    expect(accepts(parsedJson(`[{"${key}":1}]`))).toBe(false)
  })

  it('refuses a structure nested deeper than six levels', () => {
    expect(accepts({ a: { b: { c: { d: { last: {} } } } } })).toBe(true)
    expect(accepts({ a: { b: { c: { d: { last: { deeper: {} } } } } } })).toBe(false)
  })
})
