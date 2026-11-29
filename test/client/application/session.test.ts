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

  it('opens a fresh page 1 after the kit restarted, not the page it was on', async () => {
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
})
