import { CloseReason, FormOutcome, type FormPanel } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { RadialState } from '../../../src/client/application/admin-status'
import { AccessRadial, EntryError, RequestKind, WhitelistField, WhitelistItem, WhitelistPanel } from '../../../src/shared'
import { answerRecordView, answerList, createHarness, lastPanel, notificationTitles, settle } from '../../support/access-harness'
import { recordViewNumber } from '../../support/client-fixtures'
import { FORBIDDEN, THROTTLED, TIMEOUT, rejected } from '../../support/fake-server'
import { LEVELS, LICENSE_IDENTIFIER } from '../../support/shared-fixtures'

async function openForm(): Promise<ReturnType<typeof createHarness>> {
  const harness = createHarness()
  harness.server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin: true, levels: LEVELS })
  await harness.client.start()
  answerList(harness.server)
  harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Whitelist)
  await settle()
  harness.ui.select(WhitelistPanel.List, WhitelistItem.Add)
  return harness
}

const VALUES = { [WhitelistField.Identifier]: ` ${LICENSE_IDENTIFIER} `, [WhitelistField.Label]: 'Alex' }

describe('the whitelist add form', () => {
  it('sends the trimmed identifier and the label, then accepts', async () => {
    const { ui, server } = await openForm()
    answerRecordView(server, RequestKind.AddEntry, recordViewNumber(1))
    expect(await ui.submit(WhitelistPanel.Add, VALUES)).toEqual({ outcome: FormOutcome.Accepted })
    expect(server.requests.at(-1)).toEqual({ kind: RequestKind.AddEntry, identifier: LICENSE_IDENTIFIER, label: 'Alex' })
    expect(notificationTitles(ui)).toEqual(['Added to the whitelist'])
  })

  it('goes back to the list once the form is closed after the acceptance', async () => {
    const { ui, server } = await openForm()
    answerRecordView(server, RequestKind.AddEntry, recordViewNumber(1))
    await ui.submit(WhitelistPanel.Add, VALUES)
    ui.closeFromKit(WhitelistPanel.Add, CloseReason.ClosedByOwner)
    await settle()
    expect(ui.callsNamed('openMenu').at(-1)?.args[0]).toMatchObject({ id: WhitelistPanel.List })
  })

  it.each([EntryError.Duplicate, EntryError.InvalidFormat, EntryError.KindNotAccepted])('puts %s on the identifier field', async (error) => {
    const { ui, server } = await openForm()
    server.answer(RequestKind.AddEntry, rejected(error))
    const result = await ui.submit(WhitelistPanel.Add, VALUES)
    expect(result).toMatchObject({ outcome: FormOutcome.Rejected, fieldErrors: { [WhitelistField.Identifier]: expect.any(String) as string } })
  })

  it('says "Already in the whitelist." for a duplicate', async () => {
    const { ui, server } = await openForm()
    server.answer(RequestKind.AddEntry, rejected(EntryError.Duplicate))
    expect(await ui.submit(WhitelistPanel.Add, VALUES)).toEqual({ outcome: FormOutcome.Rejected, fieldErrors: { [WhitelistField.Identifier]: 'Already in the whitelist.' } })
  })

  it('puts a label that is too long on the label field', async () => {
    const { ui, server } = await openForm()
    server.answer(RequestKind.AddEntry, rejected(EntryError.LabelTooLong))
    expect(await ui.submit(WhitelistPanel.Add, VALUES)).toMatchObject({ fieldErrors: { [WhitelistField.Label]: 'Label too long.' } })
  })

  it('puts a full whitelist in the message of the form', async () => {
    const { ui, server } = await openForm()
    server.answer(RequestKind.AddEntry, rejected(EntryError.Full))
    expect(await ui.submit(WhitelistPanel.Add, VALUES)).toEqual({ outcome: FormOutcome.Rejected, message: 'Too many records.' })
  })

  it('rejects with a message when the server does not answer or throttles', async () => {
    const { ui, server } = await openForm()
    server.answer(RequestKind.AddEntry, TIMEOUT)
    expect(await ui.submit(WhitelistPanel.Add, VALUES)).toEqual({ outcome: FormOutcome.Rejected, message: 'Server unreachable' })
    server.answer(RequestKind.AddEntry, THROTTLED)
    expect(await ui.submit(WhitelistPanel.Add, VALUES)).toEqual({ outcome: FormOutcome.Rejected, message: 'Too many requests, wait a moment.' })
  })

  it('treats a missing field as empty', async () => {
    const { ui, server } = await openForm()
    server.answer(RequestKind.AddEntry, rejected(EntryError.InvalidFormat))
    await ui.submit(WhitelistPanel.Add, {})
    expect(server.requests.at(-1)).toEqual({ kind: RequestKind.AddEntry, identifier: '', label: '' })
  })

  it('opens empty from Add', async () => {
    const { ui } = await openForm()
    expect((lastPanel(ui, 'openForm') as FormPanel).items).toMatchObject([{ value: '' }, { value: '' }])
  })

  it('does not reopen the list when the form is closed by the forbidden answer it just got', async () => {
    const { ui, server } = await openForm()
    server.answer(RequestKind.AddEntry, FORBIDDEN)
    await ui.submit(WhitelistPanel.Add, VALUES)
    expect(ui.callsNamed('closePanel').map((call) => call.args[0])).toEqual([WhitelistPanel.Add])
    await settle()
    expect(server.requestsOf(RequestKind.ListPage)).toHaveLength(1)
    expect(ui.callsNamed('openMenu')).toHaveLength(1)
  })

  it('reopens the list after an accepted form again, once the screens are opened anew after a forbidden', async () => {
    const { ui, server, client } = await openForm()
    server.answer(RequestKind.AddEntry, FORBIDDEN)
    await ui.submit(WhitelistPanel.Add, VALUES)
    expect(await client.start()).toBe(RadialState.Added)
    ui.selectRadial(AccessRadial.Main, AccessRadial.Whitelist)
    await settle()
    ui.select(WhitelistPanel.List, WhitelistItem.Add)
    answerRecordView(server, RequestKind.AddEntry, recordViewNumber(1))
    await ui.submit(WhitelistPanel.Add, VALUES)
    ui.closeFromKit(WhitelistPanel.Add, CloseReason.ClosedByOwner)
    await settle()
    expect(server.requestsOf(RequestKind.ListPage)).toHaveLength(3)
    expect(ui.callsNamed('openMenu')).toHaveLength(3)
  })
})
