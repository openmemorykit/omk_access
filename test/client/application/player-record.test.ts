import { ItemKind, type MenuPanel } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { AccessRadial, EntryError, PriorityItem, RequestKind, WhitelistItem, WhitelistPanel } from '../../../src/shared'
import { answerEntry, answerList, answerPriorities, lastPanel, notificationTitles, settle, startAdmin } from '../../support/access-harness'
import { entryNumber } from '../../support/client-fixtures'
import { FORBIDDEN, TIMEOUT, rejected } from '../../support/fake-server'
import { LEVELS, levelsOf } from '../../support/shared-fixtures'
import { translateEnglish } from '../../support/translate'

const PLAYER = entryNumber(1, { priority: 'vip', allowed: true })

async function openRecord(entry = PLAYER, levels = LEVELS): Promise<Awaited<ReturnType<typeof startAdmin>>> {
  const harness = await startAdmin()
  answerList(harness.server, { entries: [entry], total: 1 }, levels)
  harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Whitelist)
  await settle()
  harness.ui.select(WhitelistPanel.List, 'whitelist.entry-0')
  return harness
}

function cycleOptions(panel: MenuPanel): string[] {
  const cycle = panel.items.find((item) => item.id === PriorityItem.Level)
  return cycle?.kind === ItemKind.Cycle ? cycle.options.map((option) => option.label) : []
}

describe('the player record', () => {
  it('opens on the level received', async () => {
    const { ui } = await openRecord()
    const panel = lastPanel(ui, 'pushMenu') as MenuPanel
    expect(panel.items.find((item) => item.id === PriorityItem.Level)).toMatchObject({ value: 'priority.level.vip' })
  })

  it('sends setPriority when the cycle changes, then shows the answered record and refreshes the list', async () => {
    const { ui, server } = await openRecord()
    answerEntry(server, RequestKind.SetPriority, { ...PLAYER, priority: 'staff' })
    answerList(server, { entries: [{ ...PLAYER, priority: 'staff' }], total: 1 })
    ui.change(WhitelistPanel.Entry, PriorityItem.Level, 'priority.level.staff')
    await settle()
    expect(server.requestsOf(RequestKind.SetPriority)).toEqual([{ kind: RequestKind.SetPriority, identifier: PLAYER.identifier, priority: 'staff' }])
    expect(notificationTitles(ui)).toEqual(['Priority updated'])
    const updated = ui.callsNamed('updatePanel').map((call) => (call.args[0] as MenuPanel).id)
    expect(updated).toEqual([WhitelistPanel.Entry, WhitelistPanel.List])
  })

  it('sends a null priority for None', async () => {
    const { ui, server } = await openRecord()
    answerEntry(server, RequestKind.SetPriority, { ...PLAYER, priority: null })
    answerList(server)
    ui.change(WhitelistPanel.Entry, PriorityItem.Level, 'priority.none')
    await settle()
    expect(server.requests.find((request) => request.kind === RequestKind.SetPriority)).toMatchObject({ priority: null })
  })

  it('sends nothing for an option it does not know, and puts the cycle back', async () => {
    const { ui, server } = await openRecord()
    ui.change(WhitelistPanel.Entry, PriorityItem.Level, 'priority.other')
    await settle()
    expect(server.requestsOf(RequestKind.SetPriority)).toEqual([])
    expect((lastPanel(ui, 'updatePanel') as MenuPanel).id).toBe(WhitelistPanel.Entry)
  })

  it('tells the level is gone on unknownLevel, and shows the record again', async () => {
    const { ui, server } = await openRecord()
    server.answer(RequestKind.SetPriority, rejected(EntryError.UnknownLevel))
    ui.change(WhitelistPanel.Entry, PriorityItem.Level, 'priority.level.staff')
    await settle()
    expect(notificationTitles(ui)).toEqual(['This level no longer exists.'])
    expect((lastPanel(ui, 'updatePanel') as MenuPanel).id).toBe(WhitelistPanel.Entry)
  })

  it('refreshes the list on unknownLevel, and rebuilds the record with the levels it answered', async () => {
    const { ui, server } = await openRecord()
    server.answer(RequestKind.SetPriority, rejected(EntryError.UnknownLevel))
    answerList(server, { entries: [PLAYER], total: 1 }, levelsOf(2))
    ui.change(WhitelistPanel.Entry, PriorityItem.Level, 'priority.level.staff')
    await settle()
    expect(server.requestsOf(RequestKind.ListPage)).toHaveLength(2)
    const updated = ui.callsNamed('updatePanel').map((call) => call.args[0] as MenuPanel)
    expect(updated.map((panel) => panel.id)).toEqual([WhitelistPanel.Entry, WhitelistPanel.List, WhitelistPanel.Entry])
    expect(cycleOptions(updated[2] as MenuPanel)).toEqual(['None', 'level0', 'level1'])
  })

  it('takes the levels of the refreshed priorities on unknownLevel, when opened from the priorities', async () => {
    const harness = await startAdmin()
    answerPriorities(harness.server, { entries: [PLAYER], total: 1 })
    harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Priorities)
    await settle()
    harness.ui.select('priority.list', 'priority.entry-0')
    harness.server.answer(RequestKind.SetPriority, rejected(EntryError.UnknownLevel))
    answerPriorities(harness.server, { entries: [PLAYER], total: 1 }, levelsOf(1))
    harness.ui.change(WhitelistPanel.Entry, PriorityItem.Level, 'priority.level.staff')
    await settle()
    expect(cycleOptions(lastPanel(harness.ui, 'updatePanel') as MenuPanel)).toEqual(['None', 'level0'])
  })

  it('sends no update to the closed record when the refresh after unknownLevel is forbidden', async () => {
    const { ui, server } = await openRecord()
    server.answer(RequestKind.SetPriority, rejected(EntryError.UnknownLevel))
    server.answer(RequestKind.ListPage, FORBIDDEN)
    ui.change(WhitelistPanel.Entry, PriorityItem.Level, 'priority.level.staff')
    await settle()
    expect(ui.callsNamed('closePanel').map((call) => call.args[0])).toEqual([WhitelistPanel.List])
    expect(ui.callsNamed('updatePanel').map((call) => (call.args[0] as MenuPanel).id)).toEqual([WhitelistPanel.Entry])
  })

  it('keeps the levels it had on unknownLevel when the list does not come again', async () => {
    const { ui, server } = await openRecord()
    server.answer(RequestKind.SetPriority, rejected(EntryError.UnknownLevel))
    server.answer(RequestKind.ListPage, TIMEOUT)
    ui.change(WhitelistPanel.Entry, PriorityItem.Level, 'priority.level.staff')
    await settle()
    expect(cycleOptions(lastPanel(ui, 'updatePanel') as MenuPanel)).toEqual(['None', 'vip', 'staff'])
  })

  it('removes the player from the whitelist with removeEntry, and keeps the record when it still has a level', async () => {
    const { ui, server } = await openRecord()
    answerEntry(server, RequestKind.RemoveEntry, { ...PLAYER, allowed: false })
    answerList(server)
    ui.change(WhitelistPanel.Entry, WhitelistItem.Allowed, false)
    await settle()
    expect(server.requestsOf(RequestKind.RemoveEntry)).toEqual([{ kind: RequestKind.RemoveEntry, identifier: PLAYER.identifier }])
    expect(notificationTitles(ui)).toEqual(['Removed from the whitelist'])
    expect(ui.callsNamed('closePanel')).toEqual([])
    expect((ui.callsNamed('updatePanel')[0]?.args[0] as MenuPanel).items[0]).toMatchObject({ value: false })
  })

  it('closes the record when removeEntry deletes the record', async () => {
    const { ui, server } = await openRecord()
    answerEntry(server, RequestKind.RemoveEntry, null)
    answerList(server)
    ui.change(WhitelistPanel.Entry, WhitelistItem.Allowed, false)
    await settle()
    expect(ui.callsNamed('closePanel').map((call) => call.args[0])).toEqual([WhitelistPanel.Entry])
  })

  it('adds the player with addEntry, keeping the label', async () => {
    const { ui, server } = await openRecord({ ...PLAYER, allowed: false })
    answerEntry(server, RequestKind.AddEntry, PLAYER)
    answerList(server)
    ui.change(WhitelistPanel.Entry, WhitelistItem.Allowed, true)
    await settle()
    expect(server.requestsOf(RequestKind.AddEntry)).toEqual([{ kind: RequestKind.AddEntry, identifier: PLAYER.identifier, label: PLAYER.label }])
    expect(notificationTitles(ui)).toEqual(['Added to the whitelist'])
  })

  it.each([
    { kind: RequestKind.AddEntry, itemId: WhitelistItem.Allowed, value: true },
    { kind: RequestKind.RemoveEntry, itemId: WhitelistItem.Allowed, value: false },
    { kind: RequestKind.SetPriority, itemId: PriorityItem.Level, value: 'priority.level.staff' },
  ] as const)('rebuilds the cycle with the levels of the $kind answer (no cache)', async ({ kind, itemId, value }) => {
    const { ui, server } = await openRecord()
    expect(cycleOptions(lastPanel(ui, 'pushMenu') as MenuPanel)).toEqual(['None', 'vip', 'staff'])
    answerEntry(server, kind, PLAYER, levelsOf(3))
    answerList(server)
    ui.change(WhitelistPanel.Entry, itemId, value)
    await settle()
    expect(cycleOptions(ui.callsNamed('updatePanel')[0]?.args[0] as MenuPanel)).toEqual(['None', 'level0', 'level1', 'level2'])
  })

  it('takes the levels of a priorityPage answer when opened from the priorities', async () => {
    const harness = await startAdmin()
    answerPriorities(harness.server, { entries: [PLAYER], total: 1 }, levelsOf(2))
    harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Priorities)
    await settle()
    harness.ui.select('priority.list', 'priority.entry-0')
    expect(cycleOptions(lastPanel(harness.ui, 'pushMenu') as MenuPanel)).toEqual(['None', 'level0', 'level1'])
  })

  it('shows the unknown level row for a level the server does not have', async () => {
    const { ui } = await openRecord({ ...PLAYER, priority: 'gone' })
    expect((lastPanel(ui, 'pushMenu') as MenuPanel).items.map((item) => item.id)).toContain('priority.unknown-level')
  })

  it('ignores a change on another item or of another type', async () => {
    const { ui, server } = await openRecord()
    const before = server.requests.length
    ui.change(WhitelistPanel.Entry, WhitelistItem.Remove, true)
    ui.change(WhitelistPanel.Entry, WhitelistItem.Allowed, 'yes')
    ui.change(WhitelistPanel.Entry, PriorityItem.Level, true)
    await settle()
    expect(server.requests).toHaveLength(before)
  })

  it('tells the rejection of a change in the language of the user', async () => {
    const { ui, server } = await openRecord()
    server.answer(RequestKind.RemoveEntry, rejected(EntryError.NotFound))
    ui.change(WhitelistPanel.Entry, WhitelistItem.Allowed, false)
    await settle()
    expect(notificationTitles(ui)).toEqual([translateEnglish('entry.error.notFound')])
  })

  it('closes everything on forbidden', async () => {
    const { ui, server } = await openRecord()
    server.answer(RequestKind.SetPriority, FORBIDDEN)
    ui.change(WhitelistPanel.Entry, PriorityItem.Level, 'priority.level.staff')
    await settle()
    expect(ui.callsNamed('closePanel').map((call) => call.args[0])).toEqual([WhitelistPanel.List])
    expect(ui.callsNamed('removeRadialEntry')).toHaveLength(1)
    expect(ui.callsNamed('updatePanel')).toEqual([])
  })
})

describe('Remove the record', () => {
  it('sends nothing when the confirmation is refused', async () => {
    const { ui, server } = await openRecord()
    ui.confirmAnswer = false
    ui.select(WhitelistPanel.Entry, WhitelistItem.Remove)
    await settle()
    expect(ui.callsNamed('confirm')).toHaveLength(1)
    expect(server.requestsOf(RequestKind.RemoveRecord)).toEqual([])
    expect(ui.callsNamed('closePanel')).toEqual([])
  })

  it('asks a dangerous confirmation, then sends one removeRecord, closes the record, says so and refreshes the list', async () => {
    const { ui, server } = await openRecord()
    server.answerDone(RequestKind.RemoveRecord, { kind: RequestKind.RemoveRecord, identifier: PLAYER.identifier })
    answerList(server, { entries: [], total: 0 })
    ui.select(WhitelistPanel.Entry, WhitelistItem.Remove)
    await settle()
    expect(ui.callsNamed('confirm')[0]?.args[0]).toMatchObject({ danger: true, title: 'Remove this record?', confirmLabel: 'Remove' })
    expect(server.requestsOf(RequestKind.RemoveRecord)).toEqual([{ kind: RequestKind.RemoveRecord, identifier: PLAYER.identifier }])
    expect(server.requests.filter((request) => request.kind === RequestKind.RemoveEntry || request.kind === RequestKind.SetPriority)).toEqual([])
    expect(ui.callsNamed('closePanel').map((call) => call.args[0])).toEqual([WhitelistPanel.Entry])
    expect(notificationTitles(ui)).toEqual(['Record removed'])
    expect((lastPanel(ui, 'updatePanel') as MenuPanel).id).toBe(WhitelistPanel.List)
  })

  it('keeps the record open and says why when the server rejects the removal', async () => {
    const { ui, server } = await openRecord()
    server.answer(RequestKind.RemoveRecord, rejected(EntryError.NotFound))
    ui.select(WhitelistPanel.Entry, WhitelistItem.Remove)
    await settle()
    expect(ui.callsNamed('closePanel')).toEqual([])
    expect(notificationTitles(ui)).toEqual(['Record not found.'])
  })

  it('ignores a selection that is not Remove', async () => {
    const { ui } = await openRecord()
    ui.select(WhitelistPanel.Entry, WhitelistItem.Allowed)
    await settle()
    expect(ui.callsNamed('confirm')).toHaveLength(0)
  })

  it('asks the page it was on after the last record of the last page is removed (the server brings it back within bounds), and shows the page it answers', async () => {
    const harness = await startAdmin()
    answerList(harness.server, { page: 2, pageCount: 2, total: 51, entries: [PLAYER] })
    harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Whitelist)
    await settle()
    harness.ui.select(WhitelistPanel.List, 'whitelist.entry-0')
    harness.server.answerDone(RequestKind.RemoveRecord, { kind: RequestKind.RemoveRecord, identifier: PLAYER.identifier })
    answerList(harness.server, { page: 1, pageCount: 1, total: 50 })
    harness.ui.select(WhitelistPanel.Entry, WhitelistItem.Remove)
    await settle()
    const asked = harness.server.requestsOf(RequestKind.ListPage).at(-1)
    expect(asked).toEqual({ kind: RequestKind.ListPage, page: 2 })
    expect((lastPanel(harness.ui, 'updatePanel') as MenuPanel).subtitle).toBe('Page 1 of 1 · 50 identifiers')
  })
})
