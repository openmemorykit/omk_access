import { ContractErrorCode, refusedCall } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { RequestKind } from '../../../src/shared'
import { startAdministration, type KitReadySource } from '../../../src/client/application/administration-start'
import { RadialState } from '../../../src/client/application/admin-status'
import { createHarness, settle, type Harness } from '../../support/access-harness'
import { TIMEOUT } from '../../support/fake-server'
import { LEVELS } from '../../support/shared-fixtures'

interface ReadyStub extends KitReadySource {
  announce(): void
  readonly subscribed: () => number
}

function readyStub(): ReadyStub {
  const listeners: (() => void)[] = []
  return { onReady: (listener) => void listeners.push(listener), announce: () => listeners.forEach((listener) => listener()), subscribed: () => listeners.length }
}

const RADIAL_FULL = refusedCall([{ path: '', code: ContractErrorCode.RadialFull }])

function adminAnswer(harness: Harness, admin: boolean): void {
  harness.server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin, levels: admin ? LEVELS : [] })
}

describe('starting the administration around the kit readiness', () => {
  it('listens for the kit before the first request, so that no readiness is missed', async () => {
    const harness = createHarness()
    const ready = readyStub()
    adminAnswer(harness, true)
    const started = startAdministration(harness.client, ready)
    expect(ready.subscribed()).toBe(1)
    expect(await started).toBe(RadialState.Added)
  })

  it('tries the radial entry again when the kit becomes ready after it refused the first one', async () => {
    const harness = createHarness()
    const ready = readyStub()
    adminAnswer(harness, true)
    harness.ui.resultByCallName.set('addRadialEntry', RADIAL_FULL)
    expect(await startAdministration(harness.client, ready)).toBe(RadialState.Refused)
    harness.ui.resultByCallName.delete('addRadialEntry')
    ready.announce()
    await settle()
    expect(harness.ui.callsNamed('addRadialEntry')).toHaveLength(2)
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(2)
  })

  it('asks adminStatus again when the kit becomes ready after the first request stayed unanswered', async () => {
    const harness = createHarness()
    const ready = readyStub()
    harness.server.answer(RequestKind.AdminStatus, TIMEOUT)
    expect(await startAdministration(harness.client, ready)).toBe(RadialState.Unanswered)
    adminAnswer(harness, true)
    ready.announce()
    await settle()
    expect(harness.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('does not ask again for a player who is not an administrator', async () => {
    const harness = createHarness()
    const ready = readyStub()
    adminAnswer(harness, false)
    expect(await startAdministration(harness.client, ready)).toBe(RadialState.NotAdmin)
    ready.announce()
    await settle()
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(1)
  })

  it('does not ask again once the entry was added', async () => {
    const harness = createHarness()
    const ready = readyStub()
    adminAnswer(harness, true)
    expect(await startAdministration(harness.client, ready)).toBe(RadialState.Added)
    ready.announce()
    await settle()
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(1)
    expect(harness.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('stops asking after the retry added the entry', async () => {
    const harness = createHarness()
    const ready = readyStub()
    harness.server.answer(RequestKind.AdminStatus, TIMEOUT)
    await startAdministration(harness.client, ready)
    adminAnswer(harness, true)
    ready.announce()
    await settle()
    ready.announce()
    await settle()
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(2)
  })
})
