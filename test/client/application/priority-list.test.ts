import { CloseReason, FormOutcome, type FormPanel, type MenuPanel } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { AccessRadial, EntryError, PAGE_SIZE, PriorityField, PriorityItem, PriorityPanel, RecordItem, RecordPanel, RequestKind } from '../../../src/shared'
import { answerRecordView, answerPriorities, lastPanel, notificationTitles, panelsOf, settle, startAdmin } from '../../support/access-harness'
import { recordViewsOf, recordViewNumber } from '../../support/client-fixtures'
import { FORBIDDEN, THROTTLED, TIMEOUT, rejected } from '../../support/fake-server'
import { LEVELS, LICENSE_IDENTIFIER, levelsOf } from '../../support/shared-fixtures'

async function openPriorities(page: Parameters<typeof answerPriorities>[1] = {}, levels = LEVELS): Promise<Awaited<ReturnType<typeof startAdmin>>> {
  const harness = await startAdmin()
  answerPriorities(harness.server, page, levels)
  harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Priorities)
  await settle()
  return harness
}

const VALUES = {
  [PriorityField.Identifier]: LICENSE_IDENTIFIER,
  [PriorityField.Label]: 'Alex',
  [PriorityField.Level]: 'priority.level.staff',
}

describe('the priorities list', () => {
  it('asks for page 1 and opens the list', async () => {
    const { ui, server } = await openPriorities()
    expect(server.requestsOf(RequestKind.PriorityPage)).toEqual([{ kind: RequestKind.PriorityPage, page: 1 }])
    expect(lastPanel(ui, 'openMenu').id).toBe(PriorityPanel.List)
  })

  it('has no Add row when the server has no level', async () => {
    const { ui } = await openPriorities({}, [])
    expect((lastPanel(ui, 'openMenu') as MenuPanel).items.map((item) => item.id)).not.toContain(PriorityItem.Add)
  })

  it('pages through the server', async () => {
    const { ui, server } = await openPriorities({ page: 1, pageCount: 2, total: 60, entries: recordViewsOf(PAGE_SIZE) })
    answerPriorities(server, { page: 2, pageCount: 2, total: 60, entries: recordViewsOf(10) })
    ui.select(PriorityPanel.List, PriorityItem.NextPage)
    await settle()
    expect(server.requests.at(-1)).toEqual({ kind: RequestKind.PriorityPage, page: 2 })
    expect((lastPanel(ui, 'updatePanel') as MenuPanel).subtitle).toBe('Page 2 of 2 · 60 identifiers')
  })

  it('opens the record of a row on top of the list', async () => {
    const { ui } = await openPriorities()
    ui.select(PriorityPanel.List, 'priority.entry-2')
    expect(ui.callsNamed('pushMenu')[0]?.args[1]).toBe(PriorityPanel.List)
    expect(lastPanel(ui, 'pushMenu').id).toBe(RecordPanel.Main)
  })

  it('opens nothing when the server does not answer', async () => {
    const harness = await startAdmin()
    harness.server.answer(RequestKind.PriorityPage, TIMEOUT)
    harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Priorities)
    await settle()
    expect(harness.ui.callsNamed('openMenu')).toHaveLength(0)
  })

  it('opens the record only when the list could be opened again', async () => {
    const { ui, server } = await openPriorities()
    ui.select(PriorityPanel.List, PriorityItem.Add)
    answerRecordView(server, RequestKind.SetPriority, recordViewNumber(1, { priority: 'staff' }))
    await ui.submit(PriorityPanel.Add, VALUES)
    server.answer(RequestKind.PriorityPage, TIMEOUT)
    ui.closeFromKit(PriorityPanel.Add, CloseReason.ClosedByOwner)
    await settle()
    expect(ui.callsNamed('pushMenu')).toHaveLength(0)
  })

  it('accepts a form whose answer holds no record, and opens only the list', async () => {
    const { ui, server } = await openPriorities()
    ui.select(PriorityPanel.List, PriorityItem.Add)
    answerRecordView(server, RequestKind.SetPriority, null)
    expect(await ui.submit(PriorityPanel.Add, VALUES)).toEqual({ outcome: FormOutcome.Accepted })
    ui.closeFromKit(PriorityPanel.Add, CloseReason.ClosedByOwner)
    await settle()
    expect(ui.callsNamed('pushMenu')).toHaveLength(0)
  })

  it('forgets the list when the kit stops, so a later forbidden closes nothing', async () => {
    const { ui, server } = await openPriorities()
    ui.closeFromKit(PriorityPanel.List, CloseReason.KitStopped)
    server.answer(RequestKind.PriorityPage, FORBIDDEN)
    ui.selectRadial(AccessRadial.Main, AccessRadial.Priorities)
    await settle()
    expect(ui.callsNamed('closePanel')).toEqual([])
    expect(ui.callsNamed('removeRadialEntry')).toHaveLength(1)
  })

  it('ignores a row that does not exist', async () => {
    const { ui } = await openPriorities()
    ui.select(PriorityPanel.List, 'priority.entry-9')
    expect(ui.callsNamed('pushMenu')).toHaveLength(0)
  })
})

describe('the priority add form', () => {
  it('opens from Add with the levels of the page that was just answered', async () => {
    const { ui } = await openPriorities({}, levelsOf(3))
    ui.select(PriorityPanel.List, PriorityItem.Add)
    const form = lastPanel(ui, 'openForm') as FormPanel
    expect(form.id).toBe(PriorityPanel.Add)
    expect(form.items[2]).toMatchObject({ options: [{ label: 'level0' }, { label: 'level1' }, { label: 'level2' }] })
  })

  it('sends setPriority with identifier, level and label, then accepts', async () => {
    const { ui, server } = await openPriorities()
    ui.select(PriorityPanel.List, PriorityItem.Add)
    answerRecordView(server, RequestKind.SetPriority, recordViewNumber(1, { priority: 'staff' }))
    expect(await ui.submit(PriorityPanel.Add, VALUES)).toEqual({ outcome: FormOutcome.Accepted })
    expect(server.requests.at(-1)).toEqual({ kind: RequestKind.SetPriority, identifier: LICENSE_IDENTIFIER, priority: 'staff', label: 'Alex' })
    expect(notificationTitles(ui)).toEqual(['Priority added'])
  })

  it('opens the list again and the record received once the form is closed after the acceptance', async () => {
    const { ui, server } = await openPriorities()
    ui.select(PriorityPanel.List, PriorityItem.Add)
    answerRecordView(server, RequestKind.SetPriority, recordViewNumber(1, { priority: 'level1' }), levelsOf(2))
    await ui.submit(PriorityPanel.Add, VALUES)
    ui.closeFromKit(PriorityPanel.Add, CloseReason.ClosedByOwner)
    await settle()
    expect(panelsOf(ui, 'openMenu').map((panel) => panel.id)).toEqual([PriorityPanel.List, PriorityPanel.List])
    const record = lastPanel(ui, 'pushMenu') as MenuPanel
    expect(record.id).toBe(RecordPanel.Main)
    expect(record.items.find((item) => item.id === RecordItem.Level)).toMatchObject({ value: 'priority.level.level1' })
  })

  it('opens only the list when the closing form had not been accepted', async () => {
    const { ui } = await openPriorities()
    ui.select(PriorityPanel.List, PriorityItem.Add)
    ui.closeFromKit(PriorityPanel.Add, CloseReason.ClosedByOwner)
    await settle()
    expect(ui.callsNamed('pushMenu')).toHaveLength(0)
    expect(ui.callsNamed('openMenu')).toHaveLength(2)
  })

  it('does not reopen anything when the form is left by Back', async () => {
    const { ui } = await openPriorities()
    ui.select(PriorityPanel.List, PriorityItem.Add)
    ui.closeFromKit(PriorityPanel.Add, CloseReason.Back)
    await settle()
    expect(ui.callsNamed('openMenu')).toHaveLength(1)
  })

  it.each([EntryError.InvalidFormat, EntryError.KindNotAccepted])('puts %s on the identifier field', async (error) => {
    const { ui, server } = await openPriorities()
    ui.select(PriorityPanel.List, PriorityItem.Add)
    server.answer(RequestKind.SetPriority, rejected(error))
    expect(await ui.submit(PriorityPanel.Add, VALUES)).toMatchObject({ outcome: FormOutcome.Rejected, fieldErrors: { [PriorityField.Identifier]: expect.any(String) as string } })
  })

  it('puts unknownLevel on the level field, and a long label on the label field', async () => {
    const { ui, server } = await openPriorities()
    ui.select(PriorityPanel.List, PriorityItem.Add)
    server.answer(RequestKind.SetPriority, rejected(EntryError.UnknownLevel))
    expect(await ui.submit(PriorityPanel.Add, VALUES)).toEqual({ outcome: FormOutcome.Rejected, fieldErrors: { [PriorityField.Level]: 'Unknown priority level.' } })
    server.answer(RequestKind.SetPriority, rejected(EntryError.LabelTooLong))
    expect(await ui.submit(PriorityPanel.Add, VALUES)).toMatchObject({ fieldErrors: { [PriorityField.Label]: 'Label too long.' } })
  })

  it.each([EntryError.Full, EntryError.Unavailable])('rejects %s with a message', async (error) => {
    const { ui, server } = await openPriorities()
    ui.select(PriorityPanel.List, PriorityItem.Add)
    server.answer(RequestKind.SetPriority, rejected(error))
    expect(await ui.submit(PriorityPanel.Add, VALUES)).toMatchObject({ outcome: FormOutcome.Rejected, message: expect.any(String) as string })
  })

  it('rejects on the level field without asking the server when the option is not a level', async () => {
    const { ui, server } = await openPriorities()
    ui.select(PriorityPanel.List, PriorityItem.Add)
    const result = await ui.submit(PriorityPanel.Add, { ...VALUES, [PriorityField.Level]: 'priority.none' })
    expect(result).toMatchObject({ fieldErrors: { [PriorityField.Level]: expect.any(String) as string } })
    expect(server.requestsOf(RequestKind.SetPriority)).toEqual([])
  })

  it('rejects with the reason when the server throttles, and closes everything when it forbids', async () => {
    const { ui, server } = await openPriorities()
    ui.select(PriorityPanel.List, PriorityItem.Add)
    server.answer(RequestKind.SetPriority, THROTTLED)
    expect(await ui.submit(PriorityPanel.Add, VALUES)).toEqual({ outcome: FormOutcome.Rejected, message: 'Too many requests, wait a moment.' })
    server.answer(RequestKind.SetPriority, FORBIDDEN)
    expect(await ui.submit(PriorityPanel.Add, VALUES)).toMatchObject({ outcome: FormOutcome.Rejected })
    expect(ui.callsNamed('closePanel').map((call) => call.args[0])).toEqual([PriorityPanel.Add])
    expect(ui.callsNamed('removeRadialEntry')).toHaveLength(1)
  })

  it('does not reopen the list when the form is closed by the forbidden answer it just got', async () => {
    const { ui, server } = await openPriorities()
    ui.select(PriorityPanel.List, PriorityItem.Add)
    server.answer(RequestKind.SetPriority, FORBIDDEN)
    await ui.submit(PriorityPanel.Add, VALUES)
    expect(ui.callsNamed('closePanel').map((call) => call.args[0])).toEqual([PriorityPanel.Add])
    await settle()
    expect(server.requestsOf(RequestKind.PriorityPage)).toHaveLength(1)
    expect(ui.callsNamed('openMenu')).toHaveLength(1)
  })
})
