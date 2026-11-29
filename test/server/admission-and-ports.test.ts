import { describe, expect, it } from 'vitest'
import type { Clock, Translate } from '../../src/server/application/ports'
import { AdmissionKind, type AdmissionDecision } from '../../src/server/domain/admission-decision'
import type { MessageKey } from '../../src/shared'

describe('admission decision', () => {
  it('names the five decision kinds', () => {
    expect(Object.values(AdmissionKind)).toEqual(['open', 'admitted', 'bypassed', 'refused', 'unavailable'])
  })

  it('carries the matched identifier or the shown one', () => {
    const decisions: readonly AdmissionDecision[] = [
      { kind: AdmissionKind.Open },
      { kind: AdmissionKind.Admitted, matched: 'license:abc' },
      { kind: AdmissionKind.Bypassed },
      { kind: AdmissionKind.Refused, shownIdentifier: null },
      { kind: AdmissionKind.Unavailable },
    ]
    expect(decisions.map((decision) => decision.kind)).toEqual(Object.values(AdmissionKind))
  })
})

describe('server ports', () => {
  it('lets a fake clock and a key-echo translation satisfy Clock and Translate', () => {
    const clock: Clock = { now: () => 42 }
    const translate: Translate = (key: MessageKey) => key
    expect(clock.now()).toBe(42)
    expect(translate('queue.full')).toBe('queue.full')
  })
})
