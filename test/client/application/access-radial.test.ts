import { CallStatus, ContractErrorCode, refusedCall, type RadialEntry } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { AccessRadial, EntryError, RequestKind } from '../../../src/shared'
import { RadialState } from '../../../src/client/application/admin-status'
import { createHarness, settle, startAdmin } from '../../support/access-harness'
import { LEVELS } from '../../support/shared-fixtures'
import { queueView } from '../../support/client-fixtures'
import { FORBIDDEN, THROTTLED, TIMEOUT, rejected } from '../../support/fake-server'

describe('the radial entry and the admin status', () => {
  it('asks adminStatus first and adds the Access entry with its three children for an administrator', async () => {
    const { ui, server } = await startAdmin()
    expect(server.requests).toEqual([{ kind: RequestKind.AdminStatus }])
    const entry = ui.callsNamed('addRadialEntry')[0]?.args[0] as RadialEntry
    expect(entry.id).toBe(AccessRadial.Main)
    expect(entry.children?.map((child) => child.id)).toEqual([AccessRadial.Whitelist, AccessRadial.Priorities, AccessRadial.Queue])
  })

  it('says whether the entry was accepted, refused or not for an administrator', async () => {
    const accepted = await startAdmin()
    expect(accepted.state).toBe(RadialState.Added)
    const refused = createHarness()
    refused.ui.resultByCallName.set('addRadialEntry', refusedCall([{ path: '', code: ContractErrorCode.RadialFull }]))
    refused.server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin: true, levels: LEVELS })
    expect(await refused.client.start()).toBe(RadialState.Refused)
    const player = createHarness()
    player.server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin: false, levels: [] })
    expect(await player.client.start()).toBe(RadialState.NotAdmin)
    player.server.answer(RequestKind.AdminStatus, FORBIDDEN)
    expect(await player.client.start()).toBe(RadialState.NotAdmin)
  })

  it('still removes an accepted entry after a second start, which skips the kit since the entry is already there', async () => {
    const { ui, server, client } = await startAdmin()
    ui.resultByCallName.set('addRadialEntry', refusedCall([{ path: '', code: ContractErrorCode.RadialFull }]))
    expect(await client.start()).toBe(RadialState.Added)
    expect(ui.callsNamed('addRadialEntry')).toHaveLength(1)
    server.answer(RequestKind.QueuePage, FORBIDDEN)
    ui.selectRadial(AccessRadial.Main, AccessRadial.Queue)
    await settle()
    expect(ui.callsNamed('removeRadialEntry')).toHaveLength(1)
  })

  it('removes the Access entry when a later status says the player is no longer an administrator (D1)', async () => {
    const { ui, server, client } = await startAdmin()
    server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin: false, levels: [] })
    expect(await client.start()).toBe(RadialState.NotAdmin)
    expect(ui.callsNamed('removeRadialEntry').map((call) => call.args)).toEqual([[AccessRadial.Main]])
  })

  it('keeps the Access entry when a later status stays unanswered (D1)', async () => {
    const { ui, server, client, logs } = await startAdmin()
    server.answer(RequestKind.AdminStatus, TIMEOUT)
    expect(await client.start()).toBe(RadialState.Unanswered)
    expect(ui.callsNamed('removeRadialEntry')).toEqual([])
    expect(logs).toEqual(['admin status unavailable: timeout'])
  })

  it.each([
    ['an expired request', TIMEOUT],
    ['a throttled request', THROTTLED],
    ['an unavailable server', rejected(EntryError.Unavailable)],
  ])('says the status stayed unanswered after %s, so that it can be asked again', async (_name, answer) => {
    const { server, client } = createHarness()
    server.answer(RequestKind.AdminStatus, answer)
    expect(await client.start()).toBe(RadialState.Unanswered)
  })

  it('says the status stayed unanswered when the answer is not the one that was asked', async () => {
    const { server, client } = createHarness()
    server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.QueuePage, view: queueView() })
    expect(await client.start()).toBe(RadialState.Unanswered)
  })

  it('adds nothing for a player who is not an administrator', async () => {
    const { ui, server, client } = createHarness()
    server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin: false, levels: [] })
    await client.start()
    expect(ui.callsNamed('addRadialEntry')).toHaveLength(0)
  })

  it.each([TIMEOUT, THROTTLED])('adds nothing and writes a line when adminStatus is answered by %o', async (answer) => {
    const { ui, server, client, logs } = createHarness()
    server.answer(RequestKind.AdminStatus, answer)
    await client.start()
    expect(ui.callsNamed('addRadialEntry')).toHaveLength(0)
    expect(logs).toHaveLength(1)
    expect(ui.callsNamed('notify')).toHaveLength(0)
  })

  it('writes a line, and throws nothing, when the kit refuses the entry (RadialFull)', async () => {
    const { ui, server, client, logs } = createHarness()
    ui.resultByCallName.set('addRadialEntry', refusedCall([{ path: '', code: ContractErrorCode.RadialFull }]))
    server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin: true, levels: LEVELS })
    await expect(client.start()).resolves.toBe(RadialState.Refused)
    expect(logs).toEqual(['radial entry refused: radialFull'])
    expect(ui.resultByCallName.get('addRadialEntry')?.status).toBe(CallStatus.Refused)
  })

  it('does not remove an entry the kit refused', async () => {
    const { ui, server, client } = createHarness()
    ui.resultByCallName.set('addRadialEntry', refusedCall([{ path: '', code: ContractErrorCode.RadialFull }]))
    server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin: true, levels: LEVELS })
    await client.start()
    server.answer(RequestKind.QueuePage, FORBIDDEN)
    ui.selectRadial(AccessRadial.Main, AccessRadial.Queue)
    await settle()
    expect(ui.callsNamed('removeRadialEntry')).toHaveLength(0)
  })

  it('ignores a selection of the parent entry itself', async () => {
    const { ui, server } = await startAdmin()
    ui.selectRadial(AccessRadial.Main)
    ui.selectRadial(AccessRadial.Main, 'access.other')
    await settle()
    expect(server.requests).toHaveLength(1)
  })
})
