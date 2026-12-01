import { ContractErrorCode, refusedCall } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { RequestKind } from '../../../src/shared'
import { ADMINISTRATION_RETRY_FAILED_LINE, startAdministration, type KitReadySource } from '../../../src/client/application/administration-start'
import { RadialState } from '../../../src/client/application/admin-status'
import type { AccessLog } from '../../../src/client/application/ports'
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

function logInto(harness: Harness): AccessLog {
  return { warn: (line) => void harness.logs.push(line) }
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
    const started = startAdministration(harness.client, ready, logInto(harness))
    expect(ready.subscribed()).toBe(1)
    expect(await started).toBe(RadialState.Added)
  })

  it('tries the radial entry again when the kit becomes ready after it refused the first one', async () => {
    const harness = createHarness()
    const ready = readyStub()
    adminAnswer(harness, true)
    harness.ui.resultByCallName.set('addRadialEntry', RADIAL_FULL)
    expect(await startAdministration(harness.client, ready, logInto(harness))).toBe(RadialState.Refused)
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
    expect(await startAdministration(harness.client, ready, logInto(harness))).toBe(RadialState.Unanswered)
    adminAnswer(harness, true)
    ready.announce()
    await settle()
    expect(harness.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('asks again once the first request ends unanswered, when the kit became ready while it was waiting (t11 M1)', async () => {
    const harness = createHarness()
    const ready = readyStub()
    harness.server.answer(RequestKind.AdminStatus, TIMEOUT)
    const started = startAdministration(harness.client, ready, logInto(harness))
    ready.announce()
    adminAnswer(harness, true)
    expect(await started).toBe(RadialState.Unanswered)
    await settle()
    expect(harness.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('does not ask again for a player who is not an administrator', async () => {
    const harness = createHarness()
    const ready = readyStub()
    adminAnswer(harness, false)
    expect(await startAdministration(harness.client, ready, logInto(harness))).toBe(RadialState.NotAdmin)
    ready.announce()
    await settle()
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(1)
  })

  it('does not ask again once the entry was added', async () => {
    const harness = createHarness()
    const ready = readyStub()
    adminAnswer(harness, true)
    expect(await startAdministration(harness.client, ready, logInto(harness))).toBe(RadialState.Added)
    ready.announce()
    await settle()
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(1)
    expect(harness.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('stops asking after the retry added the entry', async () => {
    const harness = createHarness()
    const ready = readyStub()
    harness.server.answer(RequestKind.AdminStatus, TIMEOUT)
    await startAdministration(harness.client, ready, logInto(harness))
    adminAnswer(harness, true)
    ready.announce()
    await settle()
    ready.announce()
    await settle()
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(2)
  })

  it('writes one line, and still tries again at the next readiness, when a retry fails', async () => {
    const ready = readyStub()
    const lines: string[] = []
    const starts: (() => Promise<RadialState>)[] = [
      () => Promise.resolve(RadialState.Unanswered),
      () => Promise.reject(new Error('transport closed')),
      () => Promise.resolve(RadialState.Added),
    ]
    let attempts = 0
    const client = { start: () => starts[attempts++]?.() ?? Promise.resolve(RadialState.Added) }
    expect(await startAdministration(client, ready, { warn: (line) => void lines.push(line) })).toBe(RadialState.Unanswered)
    ready.announce()
    await settle()
    expect(lines).toEqual([`${ADMINISTRATION_RETRY_FAILED_LINE}: Error: transport closed`])
    ready.announce()
    await settle()
    expect(attempts).toBe(3)
  })
})
