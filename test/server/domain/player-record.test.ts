import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS,
  StateKind,
  recordViewOf,
  hasLevel,
  isKept,
  labelFits,
  labelOrKept,
  loadedState,
} from '../../../src/server/domain/player-record'
import { succeed, fail } from '../../../src/server/domain/results'
import { ENTRY_LABEL_MAX_LENGTH } from '../../../src/shared'
import { LICENSE_IDENTIFIER, OTHER_LICENSE, START, recordOf } from '../../support/fake-ports'

describe('player record', () => {
  it('starts with the whitelist and the queue disabled', () => {
    expect(DEFAULT_SETTINGS).toEqual({ whitelistEnabled: false, queueEnabled: false })
  })

  it('indexes the loaded records by identifier', () => {
    const state = loadedState(DEFAULT_SETTINGS, [recordOf(LICENSE_IDENTIFIER), recordOf(OTHER_LICENSE)])
    expect(state.kind).toBe(StateKind.Loaded)
    expect([...state.records.keys()]).toEqual([LICENSE_IDENTIFIER, OTHER_LICENSE])
  })

  it('keeps a record that is allowed or has a level, and only those', () => {
    expect(isKept(recordOf(LICENSE_IDENTIFIER))).toBe(true)
    expect(isKept(recordOf(LICENSE_IDENTIFIER, { allowed: false, priority: 'vip' }))).toBe(true)
    expect(isKept(recordOf(LICENSE_IDENTIFIER, { allowed: false }))).toBe(false)
    expect(hasLevel(recordOf(LICENSE_IDENTIFIER, { priority: 'vip' }))).toBe(true)
  })

  it('counts a label in UTF-16 units, as the kit does', () => {
    expect(labelFits('a'.repeat(ENTRY_LABEL_MAX_LENGTH))).toBe(true)
    expect(labelFits('a'.repeat(ENTRY_LABEL_MAX_LENGTH + 1))).toBe(false)
    expect('Réunion d\'été'.length).toBe(13)
    expect(labelFits('Réunion d\'été Réunion d\'été')).toBe(true)
    expect(labelFits('é'.repeat(ENTRY_LABEL_MAX_LENGTH))).toBe(true)
    expect(labelFits('😀'.repeat(17))).toBe(false)
  })

  it('takes a new label when one is given, and keeps the old one otherwise', () => {
    const record = recordOf(LICENSE_IDENTIFIER, { label: 'Old' })
    expect(labelOrKept(record, 'New')).toBe('New')
    expect(labelOrKept(record, '')).toBe('Old')
    expect(labelOrKept(record, undefined)).toBe('Old')
  })

  it('shows a record without its author', () => {
    const view = recordViewOf(recordOf(LICENSE_IDENTIFIER, { priority: 'vip', addedBy: 'Admin' }), new Set([LICENSE_IDENTIFIER]))
    expect(view).toEqual({ identifier: LICENSE_IDENTIFIER, label: 'Alex', addedAt: START, online: true, allowed: true, priority: 'vip' })
  })

  it('builds results', () => {
    expect(succeed(1)).toEqual({ ok: true, value: 1 })
    expect(fail('x')).toEqual({ ok: false, error: 'x' })
  })
})
