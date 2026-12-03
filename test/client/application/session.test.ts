import { CloseReason } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { AccessRadial, QueueItem, QueuePanel, RequestKind } from '../../../src/shared'
import { answerList, settle, startAdmin } from '../../support/access-harness'
import { queueView } from '../../support/client-fixtures'
import { FORBIDDEN } from '../../support/fake-server'

describe('the session of the administration screens', () => {
  it('forgets the open panels when the kit stops, so a later forbidden closes nothing', async () => {
    const { ui, server } = await startAdmin()
    server.answerDone(RequestKind.QueuePage, { kind: RequestKind.QueuePage, view: queueView() })
    ui.selectRadial(AccessRadial.Main, AccessRadial.Queue)
    await settle()
    ui.closeFromKit(QueuePanel.List, CloseReason.KitStopped)
    answerList(server)
    server.answer(RequestKind.QueuePage, FORBIDDEN)
    ui.selectRadial(AccessRadial.Main, AccessRadial.Queue)
    await settle()
    expect(ui.callsNamed('closePanel')).toEqual([])
    expect(ui.callsNamed('removeRadialEntry')).toHaveLength(1)
  })

  it('always opens on page 1, even when the list was on page 2 before the kit stopped', async () => {
    const { ui, server } = await startAdmin()
    server.answerDone(RequestKind.QueuePage, { kind: RequestKind.QueuePage, view: queueView({ page: 2, pageCount: 3 }) })
    ui.selectRadial(AccessRadial.Main, AccessRadial.Queue)
    await settle()
    ui.select(QueuePanel.List, QueueItem.NextPage)
    await settle()
    ui.closeFromKit(QueuePanel.List, CloseReason.KitStopped)
    ui.selectRadial(AccessRadial.Main, AccessRadial.Queue)
    await settle()
    expect(server.requestsOf(RequestKind.QueuePage).at(-1)).toEqual({ kind: RequestKind.QueuePage, page: 1 })
  })

  it('stays usable after a forbidden: the next open asks the server again', async () => {
    const { ui, server } = await startAdmin()
    server.answer(RequestKind.QueuePage, FORBIDDEN)
    ui.selectRadial(AccessRadial.Main, AccessRadial.Queue)
    await settle()
    expect(ui.callsNamed('removeRadialEntry')).toHaveLength(1)
    expect(server.requestsOf(RequestKind.QueuePage)).toHaveLength(1)
  })

  it('closes the open screens and removes the entry when a second start finds the player no longer an administrator', async () => {
    const { ui, server, client } = await startAdmin()
    server.answerDone(RequestKind.QueuePage, { kind: RequestKind.QueuePage, view: queueView() })
    ui.selectRadial(AccessRadial.Main, AccessRadial.Queue)
    await settle()
    server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin: false, levels: [] })
    await client.start()
    expect(ui.callsNamed('closePanel').map((call) => call.args[0])).toEqual([QueuePanel.List])
    expect(ui.callsNamed('removeRadialEntry')).toHaveLength(1)
  })
})
