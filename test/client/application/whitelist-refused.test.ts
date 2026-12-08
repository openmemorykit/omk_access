import { type FormPanel, type MenuPanel } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import english from '../../../locales/en.json'
import { AccessRadial, RequestKind, WhitelistItem, WhitelistPanel } from '../../../src/shared'
import { answerList, createHarness, lastPanel, notificationTitles, settle } from '../../support/access-harness'
import { refusalNumber } from '../../support/client-fixtures'
import { FORBIDDEN } from '../../support/fake-server'
import { LEVELS } from '../../support/shared-fixtures'

async function openRefused(refusals = [refusalNumber(1), refusalNumber(2)]): Promise<ReturnType<typeof createHarness>> {
  const harness = createHarness()
  harness.server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin: true, levels: LEVELS })
  await harness.client.start()
  answerList(harness.server)
  harness.ui.selectRadial(AccessRadial.Main, AccessRadial.Whitelist)
  await settle()
  harness.server.answerDone(RequestKind.RecentRefusals, { kind: RequestKind.RecentRefusals, refusals })
  harness.ui.select(WhitelistPanel.List, WhitelistItem.Refused)
  await settle()
  return harness
}

describe('the refused attempts', () => {
  it('asks the server and pushes the panel on top of the list', async () => {
    const { ui, server } = await openRefused()
    expect(server.requests.at(-1)).toEqual({ kind: RequestKind.RecentRefusals })
    const [pushed] = ui.callsNamed('pushMenu')
    expect((pushed?.args[0] as MenuPanel).id).toBe(WhitelistPanel.Refused)
    expect(pushed?.args[1]).toBe(WhitelistPanel.List)
  })

  it('opens the add form already filled with the chosen attempt', async () => {
    const refusals = [refusalNumber(1), refusalNumber(2)]
    const { ui } = await openRefused(refusals)
    ui.select(WhitelistPanel.Refused, 'whitelist.refusal-1')
    const form = lastPanel(ui, 'openForm') as FormPanel
    expect(form.id).toBe(WhitelistPanel.Add)
    expect(form.items).toMatchObject([{ value: refusals[1]?.identifier }, { value: 'Visitor 2' }])
  })

  it('ignores a row that does not exist', async () => {
    const { ui } = await openRefused()
    ui.select(WhitelistPanel.Refused, 'whitelist.refusal-7')
    expect(ui.callsNamed('openForm')).toHaveLength(0)
  })

  it('shows the empty text when nobody was refused', async () => {
    const { ui } = await openRefused([])
    expect((lastPanel(ui, 'pushMenu') as MenuPanel).emptyText).toBe('No refused attempt')
  })

  it('closes everything and removes the radial entry when the server forbids', async () => {
    const { ui, server } = await openRefused()
    server.answer(RequestKind.RecentRefusals, FORBIDDEN)
    ui.select(WhitelistPanel.List, WhitelistItem.Refused)
    await settle()
    expect(ui.callsNamed('closePanel').map((call) => call.args[0])).toEqual([WhitelistPanel.List])
    expect(ui.callsNamed('removeRadialEntry').map((call) => call.args[0])).toEqual([AccessRadial.Main])
    expect(notificationTitles(ui)).toEqual([english['ui.notify.accessRevoked']])
  })
})
