import * as v from 'valibot'
import { describe, expect, it } from 'vitest'
import {
  AccessRequestSchema,
  ENTRY_LABEL_MAX_LENGTH,
  IDENTIFIER_MAX_LENGTH,
  PAGE_MAX,
  QUEUE_PAGE_MAX,
  REQUEST_ID_MAX,
  RequestKind,
} from '../../src/shared'
import { LICENSE_IDENTIFIER, REQUEST_ID, parsedJson } from '../support/shared-fixtures'

function accepts(value: unknown): boolean {
  return v.safeParse(AccessRequestSchema, value).success
}

function without(record: Record<string, unknown>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key))
}

const VALID_REQUESTS: readonly (readonly [string, unknown])[] = [
  [RequestKind.ListPage, { requestId: REQUEST_ID, kind: RequestKind.ListPage, page: 1 }],
  [RequestKind.AddEntry, { requestId: REQUEST_ID, kind: RequestKind.AddEntry, identifier: LICENSE_IDENTIFIER, label: 'Alex' }],
  [RequestKind.RemoveEntry, { requestId: REQUEST_ID, kind: RequestKind.RemoveEntry, identifier: LICENSE_IDENTIFIER }],
  [RequestKind.SetWhitelistEnabled, { requestId: REQUEST_ID, kind: RequestKind.SetWhitelistEnabled, enabled: true }],
  [RequestKind.RecentRefusals, { requestId: REQUEST_ID, kind: RequestKind.RecentRefusals }],
  [RequestKind.PriorityPage, { requestId: REQUEST_ID, kind: RequestKind.PriorityPage, page: PAGE_MAX }],
  [RequestKind.SetPriority, { requestId: REQUEST_ID, kind: RequestKind.SetPriority, identifier: LICENSE_IDENTIFIER, priority: 'vip', label: 'Alex' }],
  [RequestKind.QueuePage, { requestId: REQUEST_ID, kind: RequestKind.QueuePage, page: QUEUE_PAGE_MAX }],
  [RequestKind.SetQueueEnabled, { requestId: REQUEST_ID, kind: RequestKind.SetQueueEnabled, enabled: false }],
  [RequestKind.AdminStatus, { requestId: REQUEST_ID, kind: RequestKind.AdminStatus }],
  [RequestKind.RemoveRecord, { requestId: REQUEST_ID, kind: RequestKind.RemoveRecord, identifier: LICENSE_IDENTIFIER }],
]

describe('AccessRequestSchema', () => {
  it('covers the eleven request kinds', () => {
    expect(VALID_REQUESTS.map(([kind]) => kind).sort()).toEqual(Object.values(RequestKind).sort())
  })

  it.each(VALID_REQUESTS)('accepts a valid %s request', (_kind, request) => {
    expect(accepts(request)).toBe(true)
  })

  it.each(VALID_REQUESTS)('refuses a %s request without requestId', (_kind, request) => {
    expect(accepts(without(request as Record<string, unknown>, 'requestId'))).toBe(false)
  })

  it.each(VALID_REQUESTS)('refuses a %s request with an unknown extra key', (_kind, request) => {
    expect(accepts({ ...(request as object), extra: 1 })).toBe(false)
  })

  it.each(VALID_REQUESTS)('refuses a %s request carrying a __proto__ key', (_kind, request) => {
    const hostile = parsedJson(`{"__proto__":{"polluted":true},${JSON.stringify(request).slice(1)}`)
    expect(accepts(hostile)).toBe(false)
  })

  it.each([0, -1, 1.5, REQUEST_ID_MAX + 1, Number.NaN, Number.POSITIVE_INFINITY, '7', null])('refuses requestId %s', (requestId) => {
    expect(accepts({ requestId, kind: RequestKind.AdminStatus })).toBe(false)
  })

  it('accepts requestId at both bounds', () => {
    expect(accepts({ requestId: 1, kind: RequestKind.AdminStatus })).toBe(true)
    expect(accepts({ requestId: REQUEST_ID_MAX, kind: RequestKind.AdminStatus })).toBe(true)
  })

  it('refuses an unknown or missing kind', () => {
    expect(accepts({ requestId: REQUEST_ID, kind: 'nope' })).toBe(false)
    expect(accepts({ requestId: REQUEST_ID })).toBe(false)
    expect(accepts(null)).toBe(false)
    expect(accepts('listPage')).toBe(false)
  })

  describe.each([
    [RequestKind.ListPage, PAGE_MAX],
    [RequestKind.PriorityPage, PAGE_MAX],
    [RequestKind.QueuePage, QUEUE_PAGE_MAX],
  ])('%s page', (kind, pageMax) => {
    it.each([0, pageMax + 1, 1.5, '1', undefined, null])('refuses page %s', (page) => {
      expect(accepts({ requestId: REQUEST_ID, kind, page })).toBe(false)
    })

    it('accepts page 1 and the last page', () => {
      expect(accepts({ requestId: REQUEST_ID, kind, page: 1 })).toBe(true)
      expect(accepts({ requestId: REQUEST_ID, kind, page: pageMax })).toBe(true)
    })
  })

  describe('addEntry', () => {
    const base = { requestId: REQUEST_ID, kind: RequestKind.AddEntry }

    it('refuses a missing identifier, a missing label and wrong types', () => {
      expect(accepts({ ...base, label: 'Alex' })).toBe(false)
      expect(accepts({ ...base, identifier: LICENSE_IDENTIFIER })).toBe(false)
      expect(accepts({ ...base, identifier: 5, label: 'Alex' })).toBe(false)
      expect(accepts({ ...base, identifier: LICENSE_IDENTIFIER, label: 5 })).toBe(false)
    })

    it('bounds the identifier and the label', () => {
      expect(accepts({ ...base, identifier: 'a'.repeat(IDENTIFIER_MAX_LENGTH), label: 'x'.repeat(ENTRY_LABEL_MAX_LENGTH) })).toBe(true)
      expect(accepts({ ...base, identifier: 'a'.repeat(IDENTIFIER_MAX_LENGTH + 1), label: '' })).toBe(false)
      expect(accepts({ ...base, identifier: LICENSE_IDENTIFIER, label: 'x'.repeat(ENTRY_LABEL_MAX_LENGTH + 1) })).toBe(false)
    })
  })

  describe('setPriority', () => {
    const base = { requestId: REQUEST_ID, kind: RequestKind.SetPriority, identifier: LICENSE_IDENTIFIER }

    it('accepts a null priority and an absent label', () => {
      expect(accepts({ ...base, priority: null })).toBe(true)
      expect(accepts({ ...base, priority: 'vip' })).toBe(true)
    })

    it('refuses a missing or non-string priority', () => {
      expect(accepts(base)).toBe(false)
      expect(accepts({ ...base, priority: 5 })).toBe(false)
    })

    it('refuses a name outside PRIORITY_NAME_PATTERN', () => {
      expect(accepts({ ...base, priority: 'VIP' })).toBe(false)
      expect(accepts({ ...base, priority: 'a'.repeat(17) })).toBe(false)
      expect(accepts({ ...base, priority: 'a'.repeat(16) })).toBe(true)
      expect(accepts({ ...base, priority: '' })).toBe(false)
    })

    it('bounds the label at 32 UTF-16 units', () => {
      expect(accepts({ ...base, priority: null, label: 'x'.repeat(ENTRY_LABEL_MAX_LENGTH) })).toBe(true)
      expect(accepts({ ...base, priority: null, label: 'x'.repeat(ENTRY_LABEL_MAX_LENGTH + 1) })).toBe(false)
      expect(accepts({ ...base, priority: null, label: undefined })).toBe(false)
    })
  })

  describe('removeRecord', () => {
    const base = { requestId: REQUEST_ID, kind: RequestKind.RemoveRecord }

    it('refuses a missing, non-string or 82-character identifier', () => {
      expect(accepts(base)).toBe(false)
      expect(accepts({ ...base, identifier: 5 })).toBe(false)
      expect(accepts({ ...base, identifier: 'a'.repeat(IDENTIFIER_MAX_LENGTH + 1) })).toBe(false)
      expect(accepts({ ...base, identifier: 'a'.repeat(IDENTIFIER_MAX_LENGTH) })).toBe(true)
    })
  })

  it.each([RequestKind.SetWhitelistEnabled, RequestKind.SetQueueEnabled])('%s needs a boolean', (kind) => {
    expect(accepts({ requestId: REQUEST_ID, kind })).toBe(false)
    expect(accepts({ requestId: REQUEST_ID, kind, enabled: 'true' })).toBe(false)
  })
})
