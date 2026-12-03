import { IDENTIFIER_PATTERN } from '@openmemorykit/ui/contract'
import * as v from 'valibot'
import { describe, expect, it } from 'vitest'
import {
  ACCESS_EVENT_SCHEMAS,
  AcceptedKind,
  AccessEvent,
  AccessRadial,
  DEFAULT_ACCEPTED_KINDS,
  EntryError,
  Outcome,
  PAGE_MAX,
  PRIORITY_NAME_PATTERN,
  PriorityField,
  PriorityItem,
  PriorityPanel,
  QUEUE_PAGE_MAX,
  QueueItem,
  QueuePanel,
  RecordItem,
  RecordPanel,
  RequestKind,
  WhitelistField,
  WhitelistItem,
  WhitelistPanel,
} from '../../src/shared'
import * as limits from '../../src/shared/limits'

const IDENTIFIER_TABLES = {
  AccessRadial,
  WhitelistPanel,
  WhitelistItem,
  WhitelistField,
  PriorityPanel,
  PriorityItem,
  PriorityField,
  QueuePanel,
  QueueItem,
  RecordPanel,
  RecordItem,
}

describe('contract identifiers', () => {
  const entries = Object.entries(IDENTIFIER_TABLES).flatMap(([table, vocabulary]) => Object.values(vocabulary).map((id) => [table, id] as const))

  it.each(entries)('%s: %s matches the contract IDENTIFIER_PATTERN', (_table, id) => {
    expect(IDENTIFIER_PATTERN.test(id)).toBe(true)
  })

  it('has no duplicate identifier across the tables', () => {
    const all = entries.map(([, id]) => id)
    expect(new Set(all).size).toBe(all.length)
  })

  it('keeps the agreed words', () => {
    expect(AccessRadial).toEqual({ Main: 'access.main', Whitelist: 'access.whitelist', Priorities: 'access.priorities', Queue: 'access.queue' })
    expect(PriorityPanel.Add).toBe('priority.add')
    expect(PriorityField).toEqual({ Identifier: 'priority.identifier', Label: 'priority.label', Level: 'priority.new-level' })
    expect(RecordPanel).toEqual({ Main: 'record.main' })
    expect(RecordItem).toEqual({ Allowed: 'record.allowed', Level: 'record.level', UnknownLevel: 'record.unknown-level', AddedAt: 'record.added-at', Remove: 'record.remove' })
    expect(QueueItem.Refresh).toBe('queue.refresh')
  })
})

describe('vocabularies', () => {
  it('has eleven request kinds, nine entry errors, four outcomes', () => {
    expect(Object.values(RequestKind)).toHaveLength(11)
    expect(Object.values(EntryError)).toHaveLength(9)
    expect(Object.values(Outcome)).toEqual(['done', 'rejected', 'forbidden', 'throttled'])
  })

  it('names the three events and routes them to their schema', () => {
    expect(AccessEvent).toEqual({ Request: 'omk_access:request', Response: 'omk_access:response', AdminStatusStale: 'omk_access:adminStatusStale' })
    expect(Object.keys(ACCESS_EVENT_SCHEMAS)).toEqual(Object.values(AccessEvent))
  })

  it('carries no payload with the admin status signal: null only (D1)', () => {
    const schema = ACCESS_EVENT_SCHEMAS[AccessEvent.AdminStatusStale]
    expect(v.safeParse(schema, null).success).toBe(true)
    expect([undefined, {}, [], { admin: true }, 'admin'].map((payload) => v.safeParse(schema, payload).success)).toEqual([false, false, false, false, false])
  })

  it('accepts license, discord and steam, and defaults to license', () => {
    expect(Object.values(AcceptedKind)).toEqual(['license', 'discord', 'steam'])
    expect(DEFAULT_ACCEPTED_KINDS).toEqual([AcceptedKind.License])
  })
})

describe('limits', () => {
  it('keeps the agreed values', () => {
    expect(limits).toMatchObject({
      PAGE_SIZE: 50,
      MAX_RECORDS: 1000,
      PAGE_MAX: 20,
      ENTRY_LABEL_MAX_LENGTH: 32,
      PLAYER_NAME_MAX_LENGTH: 24,
      IDENTIFIER_MAX_LENGTH: 81,
      RECENT_REFUSALS_MAX: 20,
      RECENT_REFUSAL_TTL_MS: 1_800_000,
      REQUEST_TIMEOUT_MS: 5000,
      REQUESTS_PER_WINDOW: 20,
      REQUEST_WINDOW_MS: 10_000,
      REQUEST_ID_MAX: 2_147_483_647,
      PRIORITY_LEVELS_MAX: 8,
      PRIORITY_WEIGHT_MIN: 1,
      PRIORITY_WEIGHT_MAX: 1000,
      QUEUE_MAX: 200,
      QUEUE_PAGE_MAX: 4,
      QUEUE_UPDATE_MS: 5000,
      QUEUE_SLOTS_MAX: 2048,
      ADMITTING_HOLD_MS: 180_000,
      RECONNECT_GRACE_DEFAULT_MS: 180_000,
      RECONNECT_GRACE_MAX_MS: 900_000,
    })
    expect(PAGE_MAX).toBe(limits.MAX_RECORDS / limits.PAGE_SIZE)
    expect(QUEUE_PAGE_MAX).toBe(limits.QUEUE_MAX / limits.PAGE_SIZE)
  })

  it('accepts level names of 1 to 16 lowercase characters only', () => {
    expect(PRIORITY_NAME_PATTERN.test('vip')).toBe(true)
    expect(PRIORITY_NAME_PATTERN.test('a_b-9')).toBe(true)
    expect(PRIORITY_NAME_PATTERN.test('VIP')).toBe(false)
    expect(PRIORITY_NAME_PATTERN.test('a'.repeat(17))).toBe(false)
    expect(PRIORITY_NAME_PATTERN.test('')).toBe(false)
  })
})
