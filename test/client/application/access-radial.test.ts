import { CallStatus, ContractErrorCode, refusedCall, type RadialEntry } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { AccessRadial, RequestKind } from '../../../src/shared'
import { createHarness, settle, startAdmin } from '../../support/access-harness'
import { LEVELS } from '../../support/shared-fixtures'
import { FORBIDDEN, THROTTLED, TIMEOUT } from '../../support/fake-server'

describe('the radial entry and the admin status', () => {
  it('asks adminStatus first and adds the Access entry with its three children for an administrator', async () => {
    const { ui, server } = await startAdmin()
    expect(server.requests).toEqual([{ kind: RequestKind.AdminStatus }])
    const entry = ui.callsNamed('addRadialEntry')[0]?.args[0] as RadialEntry
    expect(entry.id).toBe(AccessRadial.Main)
    expect(entry.children?.map((child) => child.id)).toEqual([AccessRadial.Whitelist, AccessRadial.Priorities, AccessRadial.Queue])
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
    await expect(client.start()).resolves.toBeUndefined()
    expect(logs).toEqual(['radial entry refused: radialFull'])
    expect(ui.resultByCallName.get('addRadialEntry')?.status).toBe(CallStatus.Refused)
  })

  it('does not remove an entry the kit refused', async () => {
    const { ui, server, client } = createHarness()
    ui.resultByCallName.set('addRadialEntry', refusedCall([{ path: '', code: ContractErrorCode.RadialFull }]))
    server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin: true, levels: LEVELS })
    await client.start()
    server.answerDone(RequestKind.QueuePage, { kind: RequestKind.QueuePage, view: { enabled: false, capacity: 1, occupied: 0, page: 1, pageCount: 1, total: 0, waiting: [] } })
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
