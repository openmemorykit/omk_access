import { createKvpStore } from '@openmemorykit/core/shared'
import { createKvpFake, type KvpFake } from '@openmemorykit/core/testing'
import { beforeEach, describe, expect, it } from 'vitest'
import { createKvpAccessRepository } from '../../../src/server/infrastructure/kvp-repository'
import type { PlayerRecord } from '../../../src/server/domain/player-record'
import { LICENSE_IDENTIFIER, OTHER_LICENSE, START, recordOf } from '../../support/fake-ports'

let kvp: KvpFake
let repository: ReturnType<typeof createKvpAccessRepository>

function storeOver(fake: KvpFake): ReturnType<typeof createKvpStore> {
  const { natives } = fake
  return createKvpStore({
    set: natives.SetResourceKvp,
    get: natives.GetResourceKvpString,
    remove: natives.DeleteResourceKvp,
    startFind: natives.StartFindKvp,
    find: natives.FindKvp,
    endFind: natives.EndFindKvp,
  })
}

const STORED_RECORD = { label: 'Alex', allowed: true, priority: 'vip', addedBy: 'console', addedAt: START }

beforeEach(() => {
  kvp = createKvpFake()
  repository = createKvpAccessRepository(storeOver(kvp))
})

describe('kvp repository: round trip', () => {
  it('stores a record under player:<identifier> and reads it back with allowed and priority', () => {
    const record = recordOf(LICENSE_IDENTIFIER, { allowed: true, priority: 'vip', label: 'Alex Martin' })
    repository.saveRecord(record)
    expect(JSON.parse(kvp.getString(`player:${LICENSE_IDENTIFIER}`) ?? 'null')).toEqual({ label: 'Alex Martin', allowed: true, priority: 'vip', addedBy: 'console', addedAt: START })
    expect(repository.load().records).toEqual([record])
  })

  it('keeps a record with a level only, and a null priority', () => {
    const levelOnly = recordOf(LICENSE_IDENTIFIER, { allowed: false, priority: 'vip' })
    const plain = recordOf(OTHER_LICENSE, { allowed: true, priority: null })
    repository.saveRecord(levelOnly)
    repository.saveRecord(plain)
    expect(repository.load().records).toHaveLength(2)
    expect(repository.load().records).toEqual(expect.arrayContaining([levelOnly, plain]))
  })

  it('deletes a record', () => {
    repository.saveRecord(recordOf(LICENSE_IDENTIFIER))
    repository.deleteRecord(LICENSE_IDENTIFIER)
    expect(kvp.getString(`player:${LICENSE_IDENTIFIER}`)).toBeNull()
    expect(repository.load().records).toEqual([])
  })

  it('stores the settings and the schema, and reads the settings back', () => {
    repository.saveSettings({ whitelistEnabled: true, queueEnabled: false })
    expect(JSON.parse(kvp.getString('settings') ?? 'null')).toEqual({ whitelistEnabled: true, queueEnabled: false })
    expect(kvp.getString('schema')).toBe('1')
    expect(repository.load().settings).toEqual({ whitelistEnabled: true, queueEnabled: false })
  })

  it('writes the schema with the first record too', () => {
    repository.saveRecord(recordOf(LICENSE_IDENTIFIER))
    expect(kvp.getString('schema')).toBe('1')
  })

  it('answers an empty store with no record and null settings', () => {
    expect(repository.load()).toEqual({ records: [], settings: null })
  })

  it('does not read keys that only look like records', () => {
    kvp.setString('settings-old', 'not json')
    kvp.setString('players:x', 'not json')
    expect(repository.load()).toEqual({ records: [], settings: null })
  })
})

describe('kvp repository: unreadable values make the state unavailable', () => {
  const key = `player:${LICENSE_IDENTIFIER}`

  it.each([
    ['not json', '{oops'],
    ['an array', '[]'],
    ['null', 'null'],
    ['a missing field', JSON.stringify({ label: 'A', allowed: true, priority: null, addedBy: 'x' })],
    ['an extra field', JSON.stringify({ ...STORED_RECORD, identifier: LICENSE_IDENTIFIER })],
    ['a label that is a number', JSON.stringify({ ...STORED_RECORD, label: 3 })],
    ['allowed as a string', JSON.stringify({ ...STORED_RECORD, allowed: 'true' })],
    ['allowed as 1', JSON.stringify({ ...STORED_RECORD, allowed: 1 })],
    ['a priority that is a number', JSON.stringify({ ...STORED_RECORD, priority: 5 })],
    ['addedBy missing as a string', JSON.stringify({ ...STORED_RECORD, addedBy: null })],
    ['addedAt as a string', JSON.stringify({ ...STORED_RECORD, addedAt: '1' })],
    ['a fractional addedAt', JSON.stringify({ ...STORED_RECORD, addedAt: 1.5 })],
    ['a negative addedAt', JSON.stringify({ ...STORED_RECORD, addedAt: -1 })],
  ])('throws for a player value with %s, naming the key, and erases nothing', (_name, value) => {
    kvp.setString(key, value)
    kvp.setString('settings', JSON.stringify({ whitelistEnabled: true, queueEnabled: true }))
    expect(() => repository.load()).toThrow(key)
    expect(kvp.getString(key)).toBe(value)
    expect(kvp.getString('settings')).not.toBeNull()
  })

  it('throws for a key with an empty identifier', () => {
    kvp.setString('player:', JSON.stringify(STORED_RECORD))
    expect(() => repository.load()).toThrow('player:')
  })

  it.each([
    ['not json', '{oops'],
    ['a string', '"true"'],
    ['the number 1', '1'],
    ['an array', '[true,true]'],
    ['a missing key', JSON.stringify({ whitelistEnabled: true })],
    ['an extra key', JSON.stringify({ whitelistEnabled: true, queueEnabled: false, other: true })],
    ['a string instead of a boolean', JSON.stringify({ whitelistEnabled: 'true', queueEnabled: false })],
    ['a number instead of a boolean', JSON.stringify({ whitelistEnabled: 1, queueEnabled: 0 })],
    ['null', 'null'],
  ])('throws for settings with %s and erases nothing', (_name, value) => {
    kvp.setString('settings', value)
    expect(() => repository.load()).toThrow('settings')
    expect(kvp.getString('settings')).toBe(value)
  })

  it('throws for a schema other than 1, and accepts an absent one', () => {
    kvp.setString('schema', '2')
    expect(() => repository.load()).toThrow('schema')
    expect(kvp.getString('schema')).toBe('2')
    kvp.erase('schema')
    expect(() => repository.load()).not.toThrow()
  })

  it('lets a failing search through as an exception', () => {
    kvp.failFind(true)
    kvp.setString(key, JSON.stringify(STORED_RECORD))
    expect(() => repository.load()).toThrow('FindKvp failed')
    expect(kvp.openSearches()).toBe(0)
  })

  it('throws when a listed key has no value any more', () => {
    const fake = createKvpFake()
    fake.setString(key, JSON.stringify(STORED_RECORD))
    const store = storeOver(fake)
    const racing = createKvpAccessRepository({ ...store, getString: (name) => (name === key ? null : store.getString(name)) })
    expect(() => racing.load()).toThrow(key)
  })
})

describe('kvp repository: writes', () => {
  it('lets a refused write through as an exception', () => {
    const failing = createKvpAccessRepository({ ...storeOver(kvp), setString: () => { throw new Error('disk full') } })
    expect(() => { failing.saveRecord(recordOf(LICENSE_IDENTIFIER)) }).toThrow('disk full')
    expect(() => { failing.saveSettings({ whitelistEnabled: true, queueEnabled: true }) }).toThrow('disk full')
  })

  it('drops any extra property of the record it receives', () => {
    repository.saveRecord({ ...recordOf(LICENSE_IDENTIFIER), extra: 'x' } as PlayerRecord)
    expect(JSON.parse(kvp.getString(`player:${LICENSE_IDENTIFIER}`) ?? '{}')).not.toHaveProperty('extra')
    expect(() => repository.load()).not.toThrow()
  })

  it('stores nothing but the five fields of a record', () => {
    const record: PlayerRecord = recordOf(LICENSE_IDENTIFIER)
    repository.saveRecord(record)
    expect(Object.keys(JSON.parse(kvp.getString(`player:${LICENSE_IDENTIFIER}`) ?? '{}') as object).sort()).toEqual(['addedAt', 'addedBy', 'allowed', 'label', 'priority'])
  })
})
