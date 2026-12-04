import { CloseReason, ItemKind, type MenuPanel } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { AccessRadial, EntryError, PAGE_SIZE, RecordPanel, RequestKind, WhitelistItem, WhitelistPanel } from '../../../src/shared'
import { recordViewsOf, recordViewNumber } from '../../support/client-fixtures'
import { answerList, createHarness, lastPanel, notificationTitles, panelsOf, settle, startAdmin } from '../../support/access-harness'
import { LEVELS } from '../../support/shared-fixtures'
import { FORBIDDEN, TIMEOUT, rejected } from '../../support/fake-server'

async function started(options: Parameters<typeof answerList>[1] = {}): Promise<ReturnType<typeof createHarness>> {
  const harness = createHarness()
  harness.server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin: true, levels: LEVELS })
  await harness.client.start()
  answerList(harness.server, options)
  harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Whitelist)
  await settle()
  return harness
}

describe('the whitelist list', () => {
  it('asks for page 1 and opens the list with what the server answered', async () => {
    const { ui, server } = await started()
    expect(server.requests).toEqual([{ kind: RequestKind.AdminStatus }, { kind: RequestKind.ListPage, page: 1 }])
    const panel = lastPanel(ui, 'openMenu') as MenuPanel
    expect(panel.id).toBe(WhitelistPanel.List)
    expect(panel.items.map((item) => item.id).slice(0, 4)).toEqual([WhitelistItem.Enabled, WhitelistItem.Add, WhitelistItem.Refused, 'whitelist.entry-0'])
  })

  it('shows the toggle in the state received', async () => {
    const { ui } = await started({ whitelistEnabled: false })
    expect((lastPanel(ui, 'openMenu') as MenuPanel).items[0]).toMatchObject({ kind: ItemKind.Toggle, value: false })
  })

  it('goes to the next page: asks the server for it, then updates the panel', async () => {
    const { ui, server } = await started({ page: 1, pageCount: 3, total: 120, entries: recordViewsOf(PAGE_SIZE) })
    answerList(server, { page: 2, pageCount: 3, total: 120, entries: recordViewsOf(PAGE_SIZE) })
    ui.select(WhitelistPanel.List, WhitelistItem.NextPage)
    await settle()
    expect(server.requests.at(-1)).toEqual({ kind: RequestKind.ListPage, page: 2 })
    expect((lastPanel(ui, 'updatePanel') as MenuPanel).subtitle).toBe('Page 2 of 3 · 120 identifiers')
  })

  it('goes back to the previous page', async () => {
    const { ui, server } = await started({ page: 2, pageCount: 3, total: 120 })
    ui.select(WhitelistPanel.List, WhitelistItem.PreviousPage)
    await settle()
    expect(server.requests.at(-1)).toEqual({ kind: RequestKind.ListPage, page: 1 })
  })

  it('turns the whitelist on from the toggle, says so, and shows the state answered', async () => {
    const { ui, server } = await started({ whitelistEnabled: false })
    server.answerDone(RequestKind.SetWhitelistEnabled, { kind: RequestKind.SetWhitelistEnabled, enabled: true })
    ui.change(WhitelistPanel.List, WhitelistItem.Enabled, true)
    await settle()
    expect(server.requests.at(-1)).toEqual({ kind: RequestKind.SetWhitelistEnabled, enabled: true })
    expect(notificationTitles(ui)).toEqual(['Whitelist enabled'])
    expect((lastPanel(ui, 'updatePanel') as MenuPanel).items[0]).toMatchObject({ value: true })
  })

  it('turns the whitelist off from the toggle', async () => {
    const { ui, server } = await started()
    server.answerDone(RequestKind.SetWhitelistEnabled, { kind: RequestKind.SetWhitelistEnabled, enabled: false })
    ui.change(WhitelistPanel.List, WhitelistItem.Enabled, false)
    await settle()
    expect(notificationTitles(ui)).toEqual(['Whitelist disabled'])
  })

  it('tells to add someone first when the list is empty, and puts the toggle back', async () => {
    const { ui, server } = await started({ whitelistEnabled: false, total: 0, entries: [] })
    server.answer(RequestKind.SetWhitelistEnabled, rejected(EntryError.Empty))
    ui.change(WhitelistPanel.List, WhitelistItem.Enabled, true)
    await settle()
    expect(notificationTitles(ui)).toEqual(['Add someone first, then enable the whitelist.'])
    expect((lastPanel(ui, 'updatePanel') as MenuPanel).items[0]).toMatchObject({ value: false })
  })

  it('keeps the page and says so when the next page does not come', async () => {
    const { ui, server } = await started({ page: 1, pageCount: 3, total: 120 })
    server.answer(RequestKind.ListPage, TIMEOUT)
    ui.select(WhitelistPanel.List, WhitelistItem.NextPage)
    await settle()
    expect(ui.callsNamed('updatePanel')).toHaveLength(0)
    expect(notificationTitles(ui)).toEqual(['Server unreachable'])
  })

  it('tells any other rejection of the toggle in the language of the user', async () => {
    const { ui, server } = await started()
    server.answer(RequestKind.SetWhitelistEnabled, rejected(EntryError.Unavailable))
    ui.change(WhitelistPanel.List, WhitelistItem.Enabled, true)
    await settle()
    expect(notificationTitles(ui)).toEqual(['Storage unavailable.'])
  })

  it('closes everything on a forbidden toggle, and sends no update to the closed list', async () => {
    const { ui, server } = await started()
    server.answer(RequestKind.SetWhitelistEnabled, FORBIDDEN)
    ui.change(WhitelistPanel.List, WhitelistItem.Enabled, false)
    await settle()
    expect(ui.callsNamed('closePanel').map((call) => call.args[0])).toEqual([WhitelistPanel.List])
    expect(ui.callsNamed('updatePanel')).toEqual([])
  })

  it('ignores a change on an item that is not the toggle', async () => {
    const { ui, server } = await started()
    const before = server.requests.length
    ui.change(WhitelistPanel.List, WhitelistItem.Add, true)
    ui.change(WhitelistPanel.List, WhitelistItem.Enabled, 'yes')
    await settle()
    expect(server.requests).toHaveLength(before)
  })

  it('opens the add form from Add, and comes back to a fresh list when the form closes', async () => {
    const { ui, server } = await started()
    ui.select(WhitelistPanel.List, WhitelistItem.Add)
    expect(lastPanel(ui, 'openForm').id).toBe(WhitelistPanel.Add)
    ui.closeFromKit(WhitelistPanel.Add, CloseReason.ClosedByOwner)
    await settle()
    expect(server.requestsOf(RequestKind.ListPage)).toHaveLength(2)
    expect(panelsOf(ui, 'openMenu').map((panel) => panel.id)).toEqual([WhitelistPanel.List, WhitelistPanel.List])
  })

  it('does not reopen the list when the form is left by Back', async () => {
    const { ui, server } = await started()
    ui.select(WhitelistPanel.List, WhitelistItem.Add)
    ui.closeFromKit(WhitelistPanel.Add, CloseReason.Back)
    await settle()
    expect(server.requestsOf(RequestKind.ListPage)).toHaveLength(1)
  })

  it('opens the record of the chosen row, with the levels of the page that was just answered', async () => {
    const entries = [recordViewNumber(1), recordViewNumber(2, { priority: 'staff' })]
    const { ui } = await started({ entries, total: 2 })
    ui.select(WhitelistPanel.List, 'whitelist.entry-1')
    const [pushed] = ui.callsNamed('pushMenu')
    expect((pushed?.args[0] as MenuPanel).id).toBe(RecordPanel.Main)
    expect(pushed?.args[1]).toBe(WhitelistPanel.List)
    expect((pushed?.args[0] as MenuPanel).subtitle).toBe('Player 2')
  })

  it('ignores a row that does not exist', async () => {
    const { ui } = await started()
    ui.select(WhitelistPanel.List, 'whitelist.entry-9')
    expect(ui.callsNamed('pushMenu')).toHaveLength(0)
  })

  it('opens nothing and tells so when the server does not answer', async () => {
    const harness = await startAdmin()
    harness.server.answer(RequestKind.ListPage, TIMEOUT)
    harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Whitelist)
    await settle()
    expect(harness.ui.callsNamed('openMenu')).toHaveLength(0)
    expect(notificationTitles(harness.ui)).toEqual(['Server unreachable'])
  })
})
