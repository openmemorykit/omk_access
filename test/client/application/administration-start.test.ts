import { ContractErrorCode, refusedCall } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { AccessRadial, RequestKind } from '../../../src/shared'
import { ADMIN_STATUS_REFRESH_FAILED_LINE, ADMINISTRATION_RETRY_FAILED_LINE, startAdministration, type AdminStatusStaleSource, type KitReadySource } from '../../../src/client/application/administration-start'
import { RadialState } from '../../../src/client/application/admin-status'
import type { AccessClient } from '../../../src/client/application/access-client'
import type { ClientLog } from '../../../src/client/application/ports'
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

interface StaleStub extends AdminStatusStaleSource {
  signal(): void
  readonly subscribed: () => number
}

function staleStub(): StaleStub {
  const listeners: (() => void)[] = []
  return { onStale: (listener) => void listeners.push(listener), signal: () => listeners.forEach((listener) => listener()), subscribed: () => listeners.length }
}

function start(client: Pick<AccessClient, 'start'>, kit: KitReadySource, log: ClientLog, stale: AdminStatusStaleSource = staleStub()): Promise<RadialState> {
  return startAdministration(client, { kit, stale }, log)
}

function logInto(harness: Harness): ClientLog {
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
    const started = start(harness.client, ready, logInto(harness))
    expect(ready.subscribed()).toBe(1)
    expect(await started).toBe(RadialState.Added)
  })

  it('tries the radial entry again when the kit becomes ready after it refused the first one', async () => {
    const harness = createHarness()
    const ready = readyStub()
    adminAnswer(harness, true)
    harness.ui.resultByCallName.set('addRadialEntry', RADIAL_FULL)
    expect(await start(harness.client, ready, logInto(harness))).toBe(RadialState.Refused)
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
    expect(await start(harness.client, ready, logInto(harness))).toBe(RadialState.Unanswered)
    adminAnswer(harness, true)
    ready.announce()
    await settle()
    expect(harness.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('asks again once the first request ends unanswered, when the kit became ready while it was waiting (t11 M1)', async () => {
    const harness = createHarness()
    const ready = readyStub()
    harness.server.answer(RequestKind.AdminStatus, TIMEOUT)
    const started = start(harness.client, ready, logInto(harness))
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
    expect(await start(harness.client, ready, logInto(harness))).toBe(RadialState.NotAdmin)
    ready.announce()
    await settle()
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(1)
  })

  it('does not ask again once the entry was added', async () => {
    const harness = createHarness()
    const ready = readyStub()
    adminAnswer(harness, true)
    expect(await start(harness.client, ready, logInto(harness))).toBe(RadialState.Added)
    ready.announce()
    await settle()
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(1)
    expect(harness.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('stops asking after the retry added the entry', async () => {
    const harness = createHarness()
    const ready = readyStub()
    harness.server.answer(RequestKind.AdminStatus, TIMEOUT)
    await start(harness.client, ready, logInto(harness))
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
    expect(await start(client, ready, { warn: (line) => void lines.push(line) })).toBe(RadialState.Unanswered)
    ready.announce()
    await settle()
    expect(lines).toEqual([`${ADMINISTRATION_RETRY_FAILED_LINE}: Error: transport closed`])
    ready.announce()
    await settle()
    expect(attempts).toBe(3)
  })
})

describe('asking the admin status again when the server says it may have changed (D1)', () => {
  it('listens for the signal before the first request, so that no signal is missed', async () => {
    const harness = createHarness()
    const stale = staleStub()
    adminAnswer(harness, true)
    const started = start(harness.client, readyStub(), logInto(harness), stale)
    expect(stale.subscribed()).toBe(1)
    expect(await started).toBe(RadialState.Added)
  })

  it('asks adminStatus again at each signal, whatever the last state', async () => {
    const harness = createHarness()
    const stale = staleStub()
    adminAnswer(harness, true)
    await start(harness.client, readyStub(), logInto(harness), stale)
    stale.signal()
    await settle()
    stale.signal()
    await settle()
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(3)
    expect(harness.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('adds the Access entry when a player who was not an administrator became one', async () => {
    const harness = createHarness()
    const stale = staleStub()
    adminAnswer(harness, false)
    expect(await start(harness.client, readyStub(), logInto(harness), stale)).toBe(RadialState.NotAdmin)
    adminAnswer(harness, true)
    stale.signal()
    await settle()
    expect(harness.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('removes the Access entry when an administrator is no longer one', async () => {
    const harness = createHarness()
    const stale = staleStub()
    adminAnswer(harness, true)
    expect(await start(harness.client, readyStub(), logInto(harness), stale)).toBe(RadialState.Added)
    adminAnswer(harness, false)
    stale.signal()
    await settle()
    expect(harness.ui.callsNamed('removeRadialEntry').map((call) => call.args)).toEqual([[AccessRadial.Main]])
  })

  it('asks only once more for two signals received while a request is in flight', async () => {
    const harness = createHarness()
    const stale = staleStub()
    adminAnswer(harness, false)
    const started = start(harness.client, readyStub(), logInto(harness), stale)
    stale.signal()
    stale.signal()
    await started
    await settle()
    await settle()
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(2)
  })

  it('asks exactly once more for a signal received while the follow-up request is in flight', async () => {
    const stale = staleStub()
    const finishers: (() => void)[] = []
    const client = { start: () => new Promise<RadialState>((resolve) => { finishers.push(() => { resolve(RadialState.NotAdmin) }) }) }
    const started = start(client, readyStub(), { warn: () => undefined }, stale)
    stale.signal()
    finishers[0]?.()
    await started
    await settle()
    expect(finishers).toHaveLength(2)
    stale.signal()
    finishers[1]?.()
    await settle()
    await settle()
    expect(finishers).toHaveLength(3)
    finishers[2]?.()
    await settle()
    expect(finishers).toHaveLength(3)
  })

  it('asks once for a signal and a kit readiness received together while a request is in flight', async () => {
    const harness = createHarness()
    const stale = staleStub()
    const ready = readyStub()
    harness.server.answer(RequestKind.AdminStatus, TIMEOUT)
    const started = start(harness.client, ready, logInto(harness), stale)
    stale.signal()
    ready.announce()
    await started
    await settle()
    await settle()
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(2)
  })

  it('writes the admin status unavailable line and asks nothing more when the answer is missed', async () => {
    const harness = createHarness()
    const stale = staleStub()
    adminAnswer(harness, false)
    await start(harness.client, readyStub(), logInto(harness), stale)
    harness.server.answer(RequestKind.AdminStatus, TIMEOUT)
    stale.signal()
    await settle()
    await settle()
    expect(harness.logs).toEqual(['admin status unavailable: timeout'])
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(2)
  })

  it('writes no unavailable line for a request that timed out while a server signal arrived, since a newer request follows (D1 F8)', async () => {
    const harness = createHarness()
    const stale = staleStub()
    harness.server.answer(RequestKind.AdminStatus, () => {
      adminAnswer(harness, true)
      return TIMEOUT
    })
    const started = start(harness.client, readyStub(), logInto(harness), stale)
    stale.signal()
    expect(await started).toBe(RadialState.Unanswered)
    await settle()
    expect(harness.logs).toEqual([])
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(2)
    expect(harness.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('writes one unavailable line when the request that follows a signal times out too (D1 F8)', async () => {
    const harness = createHarness()
    const stale = staleStub()
    harness.server.answer(RequestKind.AdminStatus, TIMEOUT)
    const started = start(harness.client, readyStub(), logInto(harness), stale)
    stale.signal()
    await started
    await settle()
    expect(harness.logs).toEqual(['admin status unavailable: timeout'])
    expect(harness.server.requestsOf(RequestKind.AdminStatus)).toHaveLength(2)
  })

  it('writes one line when the request after a signal fails, and still asks at the next signal', async () => {
    const stale = staleStub()
    const lines: string[] = []
    const starts: (() => Promise<RadialState>)[] = [
      () => Promise.resolve(RadialState.NotAdmin),
      () => Promise.reject(new Error('transport closed')),
      () => Promise.resolve(RadialState.Added),
    ]
    let attempts = 0
    const client = { start: () => starts[attempts++]?.() ?? Promise.resolve(RadialState.Added) }
    await start(client, readyStub(), { warn: (line) => void lines.push(line) }, stale)
    stale.signal()
    await settle()
    expect(lines).toEqual([`${ADMIN_STATUS_REFRESH_FAILED_LINE}: Error: transport closed`])
    stale.signal()
    await settle()
    expect(attempts).toBe(3)
  })
})
