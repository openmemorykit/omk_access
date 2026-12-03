import { ItemKind, type MenuPanel } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { AccessRadial, EntryError, PAGE_SIZE, QueueItem, QueuePanel, RequestKind } from '../../../src/shared'
import { createHarness, lastPanel, notificationTitles, settle, startAdmin } from '../../support/access-harness'
import { queueView } from '../../support/client-fixtures'
import { FORBIDDEN, THROTTLED, TIMEOUT, rejected } from '../../support/fake-server'

async function openQueue(view = queueView()): Promise<ReturnType<typeof createHarness>> {
  const harness = await startAdmin()
  harness.server.answerDone(RequestKind.QueuePage, { kind: RequestKind.QueuePage, view })
  harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Queue)
  await settle()
  return harness
}

describe('the queue view', () => {
  it('asks for page 1 and opens the queue, with its subtitle', async () => {
    const { ui, server } = await openQueue()
    expect(server.requestsOf(RequestKind.QueuePage)).toEqual([{ kind: RequestKind.QueuePage, page: 1 }])
    const panel = lastPanel(ui, 'openMenu') as MenuPanel
    expect(panel.id).toBe(QueuePanel.List)
    expect(panel.subtitle).toBe('3 waiting · 47/48 places')
  })

  it('shows a player with no level as "none" and the wait as description', async () => {
    const { ui } = await openQueue()
    expect((lastPanel(ui, 'openMenu') as MenuPanel).items[3]).toMatchObject({ label: 'Robin', value: 'none', description: 'Waiting for 1 min 35 s' })
  })

  it('asks again for the same page on Refresh, and shows the new answer', async () => {
    const { ui, server } = await openQueue()
    server.answerDone(RequestKind.QueuePage, { kind: RequestKind.QueuePage, view: queueView({ total: 1, waiting: [{ position: 1, playerName: 'Sam', levelName: null, waitedMs: 9000 }] }) })
    ui.select(QueuePanel.List, QueueItem.Refresh)
    await settle()
    expect(server.requestsOf(RequestKind.QueuePage)).toHaveLength(2)
    expect((lastPanel(ui, 'updatePanel') as MenuPanel).subtitle).toBe('1 waiting · 47/48 places')
  })

  it('sends setQueueEnabled from the toggle and says so', async () => {
    const { ui, server } = await openQueue(queueView({ enabled: false }))
    server.answerDone(RequestKind.SetQueueEnabled, { kind: RequestKind.SetQueueEnabled, enabled: true })
    ui.change(QueuePanel.List, QueueItem.Enabled, true)
    await settle()
    expect(server.requests.at(-1)).toEqual({ kind: RequestKind.SetQueueEnabled, enabled: true })
    expect(notificationTitles(ui)).toEqual(['Queue enabled'])
    expect((lastPanel(ui, 'updatePanel') as MenuPanel).items[0]).toMatchObject({ kind: ItemKind.Toggle, value: true })
  })

  it('says the queue is disabled when the server says so', async () => {
    const { ui, server } = await openQueue()
    server.answerDone(RequestKind.SetQueueEnabled, { kind: RequestKind.SetQueueEnabled, enabled: false })
    ui.change(QueuePanel.List, QueueItem.Enabled, false)
    await settle()
    expect(notificationTitles(ui)).toEqual(['Queue disabled'])
  })

  it('puts the toggle back when the server does not answer', async () => {
    const { ui, server } = await openQueue()
    server.answer(RequestKind.SetQueueEnabled, TIMEOUT)
    ui.change(QueuePanel.List, QueueItem.Enabled, false)
    await settle()
    expect(notificationTitles(ui)).toEqual(['Server unreachable'])
    expect((lastPanel(ui, 'updatePanel') as MenuPanel).items[0]).toMatchObject({ value: true })
  })

  it('tells a rejection of the toggle (storage unavailable) and puts the toggle back', async () => {
    const { ui, server } = await openQueue()
    server.answer(RequestKind.SetQueueEnabled, rejected(EntryError.Unavailable))
    ui.change(QueuePanel.List, QueueItem.Enabled, false)
    await settle()
    expect(notificationTitles(ui)).toEqual(['Storage unavailable.'])
    expect((lastPanel(ui, 'updatePanel') as MenuPanel).items[0]).toMatchObject({ value: true })
  })

  it('closes everything on a forbidden toggle, and sends no update to the closed queue', async () => {
    const { ui, server } = await openQueue()
    server.answer(RequestKind.SetQueueEnabled, FORBIDDEN)
    ui.change(QueuePanel.List, QueueItem.Enabled, false)
    await settle()
    expect(ui.callsNamed('closePanel').map((call) => call.args[0])).toEqual([QueuePanel.List])
    expect(ui.callsNamed('updatePanel')).toEqual([])
  })

  it('ignores a change that is not the toggle', async () => {
    const { ui, server } = await openQueue()
    ui.change(QueuePanel.List, QueueItem.Refresh, true)
    ui.change(QueuePanel.List, QueueItem.Enabled, 'no')
    await settle()
    expect(server.requestsOf(RequestKind.SetQueueEnabled)).toEqual([])
  })

  it('has no way to reorder: selecting a waiting row sends nothing', async () => {
    const { ui, server } = await openQueue()
    const before = server.requests.length
    ui.select(QueuePanel.List, 'queue.waiting-0')
    await settle()
    expect(server.requests).toHaveLength(before)
  })

  it('pages through the server', async () => {
    const waiting = Array.from({ length: PAGE_SIZE }, (_unused, index) => ({ position: index + 1, playerName: `P${index}`, levelName: null, waitedMs: 1000 }))
    const { ui, server } = await openQueue(queueView({ pageCount: 2, total: 60, waiting }))
    ui.select(QueuePanel.List, QueueItem.NextPage)
    await settle()
    expect(server.requests.at(-1)).toEqual({ kind: RequestKind.QueuePage, page: 2 })
  })

  it('notifies and does not open when the server throttles', async () => {
    const harness = await startAdmin()
    harness.server.answer(RequestKind.QueuePage, THROTTLED)
    harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Queue)
    await settle()
    expect(harness.ui.callsNamed('openMenu')).toHaveLength(0)
    expect(notificationTitles(harness.ui)).toEqual(['Too many requests, wait a moment.'])
  })

  it('says the action failed when the answer is not the one asked for', async () => {
    const harness = await startAdmin()
    harness.server.answerDone(RequestKind.QueuePage, { kind: RequestKind.SetQueueEnabled, enabled: true })
    harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Queue)
    await settle()
    expect(notificationTitles(harness.ui)).toEqual(['The action failed'])
    expect(harness.ui.callsNamed('openMenu')).toHaveLength(0)
  })

  it('tells the rejection of an open in the language of the user', async () => {
    const harness = await startAdmin()
    harness.server.answer(RequestKind.QueuePage, rejected(EntryError.Unavailable))
    harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Queue)
    await settle()
    expect(notificationTitles(harness.ui)).toEqual(['Storage unavailable.'])
  })

  it('closes everything and removes the radial entry on forbidden', async () => {
    const { ui, server } = await openQueue()
    server.answer(RequestKind.QueuePage, FORBIDDEN)
    ui.select(QueuePanel.List, QueueItem.Refresh)
    await settle()
    expect(ui.callsNamed('closePanel').map((call) => call.args[0])).toEqual([QueuePanel.List])
    expect(ui.callsNamed('removeRadialEntry').map((call) => call.args[0])).toEqual([AccessRadial.Main])
  })
})
