import { beforeEach, describe, expect, it } from 'vitest'
import { AdmissionKind, type AdmissionDecision } from '../../../../src/server/domain/admission-decision'
import { LICENSE_IDENTIFIER } from '../../../support/shared-fixtures'
import { DeferralCallKind, createQueueHarness, joinAs, serverFull, type QueueHarness } from '../../../support/fake-queue-ports'

let harness: QueueHarness

beforeEach(() => {
  harness = createQueueHarness()
  harness.service.setEnabled(true)
  serverFull(harness)
})

function openOnePlace(): void {
  harness.capacity.maxClientsValue = 2
}

describe('whitelist checked again at admission (I3)', () => {
  it.each<AdmissionDecision>([
    { kind: AdmissionKind.Admitted, matched: LICENSE_IDENTIFIER },
    { kind: AdmissionKind.Open },
    { kind: AdmissionKind.Bypassed },
  ])('lets a $kind player in with done() and logs the wait', (decision) => {
    const waiting = joinAs(harness, 1, { playerName: 'Alex' })
    harness.recheck.decisions.set(1, decision)
    harness.clock.advance(12_000)
    openOnePlace()
    harness.ticker.fire()
    expect(waiting.deferral.dones()).toEqual([{ kind: DeferralCallKind.Done, text: undefined, argumentCount: 0 }])
    expect(harness.log.lines).toContainEqual(['admitted', 'Alex', 12_000])
    expect(harness.service.status()).toMatchObject({ waiting: 0, admitting: 1 })
  })

  it.each<AdmissionDecision>([
    { kind: AdmissionKind.Refused, shownIdentifier: LICENSE_IDENTIFIER },
    { kind: AdmissionKind.Unavailable },
  ])('refuses a $kind player with the refusal text and gives the place to the next one', (decision) => {
    const refused = joinAs(harness, 1, { playerName: 'Alex' })
    const next = joinAs(harness, 2)
    harness.recheck.decisions.set(1, decision)
    openOnePlace()
    harness.ticker.fire()
    expect(refused.deferral.dones()).toEqual([{ kind: DeferralCallKind.Done, text: `refusal:${decision.kind}`, argumentCount: 1 }])
    expect(harness.log.lines).toContainEqual(['refusedAtAdmission', 'Alex'])
    expect(harness.service.status()).toMatchObject({ waiting: 1, admitting: 0 })
    expect(next.deferral.dones()).toEqual([])
    harness.ticker.fire()
    expect(next.deferral.dones()).toHaveLength(1)
  })

  it('refuses as unavailable when the recheck throws', () => {
    const waiting = joinAs(harness, 1)
    harness.recheck.failing = true
    openOnePlace()
    harness.ticker.fire()
    expect(waiting.deferral.dones()).toEqual([{ kind: DeferralCallKind.Done, text: `refusal:${AdmissionKind.Unavailable}`, argumentCount: 1 }])
    expect(harness.service.status().admitting).toBe(0)
  })

  it('keeps the player waiting, with its deferral held, when the refusal text cannot be formed', () => {
    const waiting = joinAs(harness, 1)
    harness.recheck.decisions.set(1, { kind: AdmissionKind.Unavailable })
    harness.recheck.refusalFailing = true
    openOnePlace()
    expect(() => { harness.ticker.fire() }).toThrow('translation missing')
    expect(waiting.deferral.dones()).toEqual([])
    expect(harness.service.status()).toMatchObject({ waiting: 1, admitting: 0 })
    harness.recheck.refusalFailing = false
    harness.ticker.fire()
    expect(waiting.deferral.dones()).toEqual([{ kind: DeferralCallKind.Done, text: `refusal:${AdmissionKind.Unavailable}`, argumentCount: 1 }])
  })

  it('ends every admitted connection before writing the log lines', () => {
    const first = joinAs(harness, 1)
    const second = joinAs(harness, 2)
    harness.capacity.maxClientsValue = 3
    harness.log.admitted = () => { throw new Error('console closed') }
    expect(() => { harness.ticker.fire() }).toThrow('console closed')
    expect([first, second].map(({ deferral }) => deferral.dones().length)).toEqual([1, 1])
  })

  it('checks only the sources admitted by a tick, never a direct entry', () => {
    harness.capacity.presentPlayersValue = 0
    joinAs(harness, 1)
    joinAs(harness, 2)
    joinAs(harness, 3)
    expect(harness.recheck.checked).toEqual([])
    harness.service.playerJoined(1)
    harness.ticker.fire()
    expect(harness.recheck.checked).toEqual([2])
  })

  it('ends an admitted connection once even when its done throws', () => {
    const waiting = joinAs(harness, 1)
    waiting.deferral.failing = true
    openOnePlace()
    harness.ticker.fire()
    harness.ticker.fire()
    expect(waiting.deferral.dones()).toHaveLength(1)
  })
})
