import * as v from 'valibot'
import { describe, expect, it } from 'vitest'
import {
  AccessResponseSchema,
  EntryError,
  MAX_RECORDS,
  Outcome,
  PAGE_MAX,
  PAGE_SIZE,
  PRIORITY_LEVELS_MAX,
  PRIORITY_WEIGHT_MAX,
  QueueViewSchema,
  RECENT_REFUSALS_MAX,
  RejectedField,
  RequestKind,
} from '../../src/shared'
import { RECORD_VIEW, LEVELS, LICENSE_IDENTIFIER, QUEUE_VIEW, REQUEST_ID, done, levelsOf, parsedJson } from '../support/shared-fixtures'

function accepts(value: unknown): boolean {
  return v.safeParse(AccessResponseSchema, value).success
}

const PAGE = { page: 1, pageCount: 1, total: 1, entries: [RECORD_VIEW] }

const LEVELED_DATA = [
  { kind: RequestKind.ListPage, page: { ...PAGE, whitelistEnabled: true } },
  { kind: RequestKind.AddEntry, entry: RECORD_VIEW },
  { kind: RequestKind.RemoveEntry, entry: RECORD_VIEW },
  { kind: RequestKind.PriorityPage, page: PAGE },
  { kind: RequestKind.SetPriority, entry: RECORD_VIEW },
  { kind: RequestKind.AdminStatus, admin: true },
] as const

const PLAIN_DATA = [
  { kind: RequestKind.SetWhitelistEnabled, enabled: true },
  { kind: RequestKind.RecentRefusals, refusals: [{ identifier: LICENSE_IDENTIFIER, playerName: 'Sam', refusedAt: 1_764_000_000_000 }] },
  { kind: RequestKind.QueuePage, view: QUEUE_VIEW },
  { kind: RequestKind.SetQueueEnabled, enabled: false },
  { kind: RequestKind.RemoveRecord, identifier: LICENSE_IDENTIFIER },
] as const

describe('AccessResponseSchema', () => {
  it('covers the eleven response kinds', () => {
    const kinds = [...LEVELED_DATA, ...PLAIN_DATA].map((data) => data.kind).sort()
    expect(kinds).toEqual(Object.values(RequestKind).sort())
  })

  it.each(LEVELED_DATA)('accepts a $kind response with levels', (data) => {
    expect(accepts(done({ ...data, levels: LEVELS }))).toBe(true)
    expect(accepts(done({ ...data, levels: [] }))).toBe(true)
  })

  it.each(LEVELED_DATA)('refuses a $kind response without levels', (data) => {
    expect(accepts(done(data as never))).toBe(false)
  })

  it.each(LEVELED_DATA)('refuses a $kind response with nine levels', (data) => {
    expect(accepts(done({ ...data, levels: levelsOf(PRIORITY_LEVELS_MAX + 1) }))).toBe(false)
    expect(accepts(done({ ...data, levels: levelsOf(PRIORITY_LEVELS_MAX) }))).toBe(true)
  })

  it.each([
    { kind: RequestKind.ListPage, page: { ...PAGE, whitelistEnabled: true } },
    { kind: RequestKind.PriorityPage, page: PAGE },
  ])('bounds total and pageCount of a $kind page (t1 M10)', (data) => {
    const withPage = (fields: object): unknown => done({ ...data, page: { ...data.page, ...fields }, levels: [] } as never)
    expect(accepts(withPage({ total: MAX_RECORDS }))).toBe(true)
    expect(accepts(withPage({ total: MAX_RECORDS + 1 }))).toBe(false)
    expect(accepts(withPage({ page: PAGE_MAX, pageCount: PAGE_MAX }))).toBe(true)
    expect(accepts(withPage({ pageCount: 0 }))).toBe(false)
    expect(accepts(withPage({ pageCount: PAGE_MAX + 1 }))).toBe(false)
  })

  it('refuses a reserved key deep inside the data, not only at its root (t1 M10)', () => {
    expect(accepts(parsedJson(`{"requestId":${REQUEST_ID},"outcome":"done","data":{"kind":"queuePage","view":{"waiting":[{"__proto__":1}]}}}`))).toBe(false)
  })

  it.each(PLAIN_DATA)('accepts a $kind response', (data) => {
    expect(accepts(done(data as never))).toBe(true)
  })

  it.each([...LEVELED_DATA, ...PLAIN_DATA])('refuses a $kind response with a __proto__ key', (data) => {
    const payload = JSON.stringify({ ...data, levels: LEVELS })
    const hostile = parsedJson(`{"requestId":${REQUEST_ID},"outcome":"done","data":{"__proto__":{"x":1},${payload.slice(1)}}`)
    expect(accepts(hostile)).toBe(false)
  })

  it('refuses a level weight of 1001 and a level name outside the pattern', () => {
    const base = { kind: RequestKind.AdminStatus, admin: true }
    expect(accepts(done({ ...base, levels: [{ name: 'vip', weight: PRIORITY_WEIGHT_MAX + 1 }] }))).toBe(false)
    expect(accepts(done({ ...base, levels: [{ name: 'vip', weight: PRIORITY_WEIGHT_MAX }] }))).toBe(true)
    expect(accepts(done({ ...base, levels: [{ name: 'vip', weight: 0 }] }))).toBe(false)
    expect(accepts(done({ ...base, levels: [{ name: 'VIP', weight: 5 }] }))).toBe(false)
  })

  it('accepts removeEntry and setPriority with a null entry', () => {
    expect(accepts(done({ kind: RequestKind.RemoveEntry, entry: null, levels: LEVELS }))).toBe(true)
    expect(accepts(done({ kind: RequestKind.SetPriority, entry: null, levels: LEVELS }))).toBe(true)
    expect(accepts(done({ kind: RequestKind.AddEntry, entry: null, levels: LEVELS } as never))).toBe(false)
  })

  it('refuses a malformed entry', () => {
    const levels = LEVELS
    expect(accepts(done({ kind: RequestKind.AddEntry, entry: { ...RECORD_VIEW, online: 'yes' }, levels } as never))).toBe(false)
    expect(accepts(done({ kind: RequestKind.AddEntry, entry: { ...RECORD_VIEW, label: 'x'.repeat(33) }, levels }))).toBe(false)
    expect(accepts(done({ kind: RequestKind.AddEntry, entry: { ...RECORD_VIEW, priority: 'VIP' }, levels }))).toBe(false)
    expect(accepts(done({ kind: RequestKind.AddEntry, entry: { ...RECORD_VIEW, extra: 1 }, levels } as never))).toBe(false)
  })

  it('refuses too many entries or refusals in a page', () => {
    const manyEntries = Array.from({ length: PAGE_SIZE + 1 }, () => RECORD_VIEW)
    expect(accepts(done({ kind: RequestKind.PriorityPage, page: { ...PAGE, entries: manyEntries }, levels: LEVELS }))).toBe(false)
    const refusal = { identifier: LICENSE_IDENTIFIER, playerName: 'Sam', refusedAt: 1 }
    const manyRefusals = Array.from({ length: RECENT_REFUSALS_MAX + 1 }, () => refusal)
    expect(accepts(done({ kind: RequestKind.RecentRefusals, refusals: manyRefusals }))).toBe(false)
  })

  it('refuses a refusal with a player name over 24 units', () => {
    const refusal = { identifier: LICENSE_IDENTIFIER, playerName: 'x'.repeat(25), refusedAt: 1 }
    expect(accepts(done({ kind: RequestKind.RecentRefusals, refusals: [refusal] }))).toBe(false)
  })

  describe('rejected, forbidden and throttled', () => {
    it('accepts every entry error, with or without a field', () => {
      for (const error of Object.values(EntryError)) {
        expect(accepts({ requestId: REQUEST_ID, outcome: Outcome.Rejected, error })).toBe(true)
      }
      for (const field of Object.values(RejectedField)) {
        expect(accepts({ requestId: REQUEST_ID, outcome: Outcome.Rejected, error: EntryError.UnknownLevel, field })).toBe(true)
      }
    })

    it('refuses an unknown error or field, or a missing error', () => {
      expect(accepts({ requestId: REQUEST_ID, outcome: Outcome.Rejected, error: 'boom' })).toBe(false)
      expect(accepts({ requestId: REQUEST_ID, outcome: Outcome.Rejected })).toBe(false)
      expect(accepts({ requestId: REQUEST_ID, outcome: Outcome.Rejected, error: EntryError.Full, field: 'other' })).toBe(false)
    })

    it('accepts forbidden and throttled without payload', () => {
      expect(accepts({ requestId: REQUEST_ID, outcome: Outcome.Forbidden })).toBe(true)
      expect(accepts({ requestId: REQUEST_ID, outcome: Outcome.Throttled })).toBe(true)
      expect(accepts({ requestId: REQUEST_ID, outcome: Outcome.Throttled, extra: 1 })).toBe(false)
    })

    it('refuses an unknown outcome and a bad requestId', () => {
      expect(accepts({ requestId: REQUEST_ID, outcome: 'maybe' })).toBe(false)
      expect(accepts({ requestId: 0, outcome: Outcome.Forbidden })).toBe(false)
    })
  })

  it('refuses a done response with a missing or unknown data kind', () => {
    expect(accepts({ requestId: REQUEST_ID, outcome: Outcome.Done })).toBe(false)
    expect(accepts(done({ kind: 'nope' } as never))).toBe(false)
  })
})

describe('QueueViewSchema', () => {
  function acceptsView(value: unknown): boolean {
    return v.safeParse(QueueViewSchema, value).success
  }

  it('accepts a valid view, empty or full page', () => {
    expect(acceptsView(QUEUE_VIEW)).toBe(true)
    expect(acceptsView({ ...QUEUE_VIEW, total: 0, waiting: [] })).toBe(true)
    const line = { position: 1, playerName: 'x'.repeat(24), levelName: 'vip', waitedMs: 0 }
    expect(acceptsView({ ...QUEUE_VIEW, waiting: Array.from({ length: PAGE_SIZE }, () => line) })).toBe(true)
  })

  it('refuses 51 lines', () => {
    const line = { position: 1, playerName: 'Sam', levelName: null, waitedMs: 0 }
    expect(acceptsView({ ...QUEUE_VIEW, waiting: Array.from({ length: PAGE_SIZE + 1 }, () => line) })).toBe(false)
  })

  it('refuses a missing field, a wrong type, a bad page and a long name', () => {
    const withoutCapacity = Object.fromEntries(Object.entries(QUEUE_VIEW).filter(([name]) => !['capacity'].includes(name)))
    expect(acceptsView(withoutCapacity)).toBe(false)
    expect(acceptsView({ ...QUEUE_VIEW, enabled: 1 })).toBe(false)
    expect(acceptsView({ ...QUEUE_VIEW, page: 5, pageCount: 5 })).toBe(false)
    expect(acceptsView({ ...QUEUE_VIEW, total: 201 })).toBe(false)
    const line = { position: 1, playerName: 'x'.repeat(25), levelName: null, waitedMs: 0 }
    expect(acceptsView({ ...QUEUE_VIEW, waiting: [line] })).toBe(false)
  })

  it.each([-1, 1.5, Number.NaN])('refuses a waitedMs of %s (M14)', (waitedMs) => {
    expect(acceptsView({ ...QUEUE_VIEW, waiting: [{ position: 1, playerName: 'Sam', levelName: null, waitedMs }] })).toBe(false)
  })
})
