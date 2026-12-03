import { KVP_KEYS_MAX } from '@openmemorykit/core/shared'
import { describe, expect, it } from 'vitest'
import { watchKvpKeys } from '../../../src/server/infrastructure/kvp-key-watch'
import { createMemoryKvp } from '../../support/memory-kvp'

function keysOf(count: number): readonly string[] {
  return Array.from({ length: count }, (_, index) => `player:${index}`)
}

function watchedOver(count: number): { calls: () => number, prefixes: () => readonly string[], keys: (prefix: string) => readonly string[] } {
  const store = createMemoryKvp()
  keysOf(count).forEach((key) => { store.setString(key, '{}') })
  const prefixes: string[] = []
  const watched = watchKvpKeys(store, (prefix) => { prefixes.push(prefix) })
  return { calls: () => prefixes.length, prefixes: () => prefixes, keys: (prefix) => watched.keysWithPrefix(prefix) }
}

describe('watched KVP key search (core M2)', () => {
  it('says nothing when the list is shorter than the maximum', () => {
    const { calls, keys } = watchedOver(KVP_KEYS_MAX - 1)
    expect(keys('player:')).toHaveLength(KVP_KEYS_MAX - 1)
    expect(calls()).toBe(0)
  })

  it('says once per search when the list has exactly the maximum', () => {
    const { calls, keys } = watchedOver(KVP_KEYS_MAX)
    expect(keys('player:')).toHaveLength(KVP_KEYS_MAX)
    expect(calls()).toBe(1)
    keys('player:')
    expect(calls()).toBe(2)
  })

  it('gives the prefix of the search that may be cut', () => {
    const { prefixes, keys } = watchedOver(KVP_KEYS_MAX)
    keys('player:')
    expect(prefixes()).toEqual(['player:'])
  })

  it('still reads, writes and deletes through the store', () => {
    const store = createMemoryKvp()
    const watched = watchKvpKeys(store, () => undefined)
    watched.setString('a', '1')
    expect(watched.getString('a')).toBe('1')
    watched.delete('a')
    expect(store.getString('a')).toBeNull()
  })
})
