import { createClientEvents } from '@openmemorykit/core/shared'
import { KIT_READY_EVENT, KIT_RESOURCE, ContractErrorCode, refusedCall, type MenuPanel, type RadialEntry } from '@openmemorykit/ui/contract'
import { afterEach, describe, expect, it } from 'vitest'
import english from '../../locales/en.json'
import french from '../../locales/fr.json'
import { ACCESS_CLIENT_START_FAILED_LINE, startAccessClient, type AccessClientStartParts } from '../../src/client/infrastructure/start-access-client'
import type { KitNatives } from '../../src/client/infrastructure/kit-link'
import { RadialState } from '../../src/client/application/admin-status'
import { ACCESS_EVENT_SCHEMAS, AccessEvent, AccessRadial, RecordItem, RecordPanel, WhitelistField, WhitelistItem, WhitelistPanel } from '../../src/shared'
import { settle } from '../support/access-harness'
import { createGroupDatabase, installEsxExports, type FakeEsx } from '../support/fake-esx'
import { LICENSE_IDENTIFIER, OTHER_LICENSE } from '../support/fake-ports'
import { createFakeUiClient, type FakeUiClient } from '../support/fake-ui-client'
import { createServerWorld, type ServerWorld } from '../support/server-world'

const PLAYER = 5
const ROUNDS = 6
const ALEX_RECORD = { label: 'Alex', allowed: true, priority: null, addedBy: 'console', addedAt: 1_764_000_000_000 }

interface World {
  readonly server: ServerWorld
  readonly esx: FakeEsx
  readonly ui: FakeUiClient
  readonly lines: string[]
  readonly kit: { state: string, invoker: unknown, readyHandlers: (() => void)[] }
  readonly createUiCalls: () => number
  start(): Promise<RadialState | null>
  settle(): Promise<void>
  announceKitReady(): void
}

let current: ServerWorld | null = null

afterEach(() => {
  current?.restore()
  current = null
})

async function world(options: { admin?: boolean, framework?: string, locale?: string, stored?: readonly string[], uiThrows?: boolean } = {}): Promise<World> {
  const server = createServerWorld()
  current = server
  server.convars.set('omk_access_priorities', 'staff:100 vip:50')
  if (options.locale !== undefined) server.convars.set('omk_access_locale', options.locale)
  options.stored?.forEach((identifier) => server.kvp.setString(`player:${identifier}`, JSON.stringify(ALEX_RECORD)))
  if (options.admin ?? true) server.makeAdmin(PLAYER)
  if (options.framework !== undefined) server.convars.set('omk_access_framework', options.framework)
  const esx = installEsxExports()
  server.sql.query = createGroupDatabase().query
  await server.compose()
  const ui = createFakeUiClient()
  const lines: string[] = []
  const kit = { state: 'started', invoker: KIT_RESOURCE as unknown, readyHandlers: [] as (() => void)[] }
  let createUiCalls = 0
  const natives: KitNatives = {
    resourceState: () => kit.state,
    invokingResource: () => kit.invoker,
    listen: (event, handler) => {
      if (event === KIT_READY_EVENT) kit.readyHandlers.push(handler)
    },
  }
  const parts: AccessClientStartParts = {
    createUi: () => {
      createUiCalls += 1
      if (options.uiThrows === true) throw new Error('kit client unavailable')
      return ui
    },
    events: createClientEvents(ACCESS_EVENT_SCHEMAS, server.bus.client(PLAYER), () => undefined),
    timer: { after: () => () => undefined },
    convars: { read: (name) => server.convars.get(name) ?? null },
    kit: natives,
    log: { warn: (line) => void lines.push(line) },
  }
  const settleWorld = async (): Promise<void> => {
    for (let round = 0; round < ROUNDS; round += 1) {
      server.bus.deliverNetwork()
      await settle()
    }
  }
  return {
    server, esx, ui, lines, kit,
    createUiCalls: () => createUiCalls,
    start: async () => {
      const started = startAccessClient(parts)
      await settleWorld()
      return started
    },
    settle: settleWorld,
    announceKitReady: () => kit.readyHandlers.forEach((handler) => handler()),
  }
}

function storedRecord(handle: World, identifier: string): unknown {
  const text = handle.server.kvp.getString(`player:${identifier}`)
  return text === null ? null : JSON.parse(text)
}

async function open(handle: World, childId: string): Promise<void> {
  handle.ui.selectRadial(AccessRadial.Main, childId)
  await handle.settle()
}

function lastMenu(handle: World, panelId: string): MenuPanel {
  const panels = [...handle.ui.callsNamed('openMenu'), ...handle.ui.callsNamed('pushMenu'), ...handle.ui.callsNamed('updatePanel')].map((call) => call.args[0] as MenuPanel)
  const panel = panels.filter((candidate) => candidate.id === panelId).at(-1)
  if (panel === undefined) throw new Error(`panel ${panelId} was never shown`)
  return panel
}

const RADIAL_FULL = refusedCall([{ path: '', code: ContractErrorCode.RadialFull }])

describe('the client composition: administrator', () => {
  it('adds the Access entry with its three children, then opens the whitelist from the server', async () => {
    const handle = await world({ stored: [LICENSE_IDENTIFIER] })
    expect(await handle.start()).toBe(RadialState.Added)
    const entry = handle.ui.callsNamed('addRadialEntry')[0]?.args[0] as RadialEntry
    expect(entry.children?.map((child) => child.id)).toEqual([AccessRadial.Whitelist, AccessRadial.Priorities, AccessRadial.Queue])
    await open(handle, AccessRadial.Whitelist)
    const rows = lastMenu(handle, WhitelistPanel.List).items.map((item) => item.label)
    expect(rows).toContain('Alex')
  })

  it('adds a player to the whitelist from the form, all the way to the stored record', async () => {
    const handle = await world()
    await handle.start()
    await open(handle, AccessRadial.Whitelist)
    handle.ui.select(WhitelistPanel.List, WhitelistItem.Add)
    const submitted = handle.ui.submit(WhitelistPanel.Add, { [WhitelistField.Identifier]: OTHER_LICENSE, [WhitelistField.Label]: 'Robin' })
    await handle.settle()
    expect(await submitted).toEqual({ outcome: 'accepted' })
    expect(storedRecord(handle, OTHER_LICENSE)).toMatchObject({ label: 'Robin', allowed: true })
  })

  it('sets a priority from the cycle of the record, all the way to the stored record', async () => {
    const handle = await world({ stored: [LICENSE_IDENTIFIER] })
    await handle.start()
    await open(handle, AccessRadial.Whitelist)
    handle.ui.select(WhitelistPanel.List, 'whitelist.entry-0')
    handle.ui.change(RecordPanel.Main, RecordItem.Level, 'priority.level.vip')
    await handle.settle()
    expect(storedRecord(handle, LICENSE_IDENTIFIER)).toMatchObject({ priority: 'vip', allowed: true })
  })

  it('offers the levels of the last answer: a convar changed between two requests shows at the next one', async () => {
    const handle = await world({ stored: [LICENSE_IDENTIFIER] })
    await handle.start()
    await open(handle, AccessRadial.Whitelist)
    handle.ui.select(WhitelistPanel.List, 'whitelist.entry-0')
    const optionsOf = (): string[] => (lastMenu(handle, RecordPanel.Main).items.find((item) => item.id === RecordItem.Level) as unknown as { options: { id: string }[] }).options.map((option) => option.id)
    expect(optionsOf()).toEqual(['priority.none', 'priority.level.vip', 'priority.level.staff'])
    handle.server.convars.set('omk_access_priorities', 'vip:50 guest:5')
    handle.ui.change(RecordPanel.Main, RecordItem.Level, 'priority.level.guest')
    await handle.settle()
    expect(optionsOf()).toEqual(['priority.none', 'priority.level.guest', 'priority.level.vip'])
  })

  it('removes the whole record from the record screen', async () => {
    const handle = await world({ stored: [LICENSE_IDENTIFIER] })
    await handle.start()
    await open(handle, AccessRadial.Whitelist)
    handle.ui.select(WhitelistPanel.List, 'whitelist.entry-0')
    handle.ui.select(RecordPanel.Main, RecordItem.Remove)
    await handle.settle()
    expect(handle.server.kvp.getString(`player:${LICENSE_IDENTIFIER}`)).toBeNull()
  })

  it('speaks the language of the convar', async () => {
    const handle = await world({ locale: 'fr' })
    await handle.start()
    const entry = handle.ui.callsNamed('addRadialEntry')[0]?.args[0] as RadialEntry
    expect(entry.label).toBe(french['ui.radial.access'])
  })
})

describe('the client composition: other players and the kit', () => {
  it('adds nothing for a player who is not an administrator', async () => {
    const handle = await world({ admin: false })
    expect(await handle.start()).toBe(RadialState.NotAdmin)
    expect(handle.ui.callsNamed('addRadialEntry')).toEqual([])
  })

  it('adds the entry when the server signals a new status, without reconnecting (D1)', async () => {
    const handle = await world({ admin: false })
    expect(await handle.start()).toBe(RadialState.NotAdmin)
    handle.server.makeAdmin(PLAYER)
    handle.server.bus.server().emitToClient(PLAYER, AccessEvent.AdminStatusStale, null)
    await handle.settle()
    expect(handle.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('removes the entry and warns once when the character changes and the new one is not an administrator', async () => {
    const handle = await world({ admin: false, framework: 'esx' })
    handle.esx.groups.set(PLAYER, 'admin')
    await handle.server.connect(1, [`license:${'66ff'.repeat(10)}`])
    handle.server.join(1, PLAYER)
    expect(await handle.start()).toBe(RadialState.Added)
    handle.esx.groups.set(PLAYER, 'user')
    handle.server.events.emit('esx:playerLoaded', PLAYER, {}, false)
    await handle.settle()
    expect(handle.ui.callsNamed('removeRadialEntry')).toHaveLength(1)
    expect(handle.ui.callsNamed('notify').map((call) => (call.args[0] as { title: string }).title)).toEqual([english['ui.notify.accessRevoked']])
  })

  it('adds the entry when the kit becomes ready after it refused the first one', async () => {
    const handle = await world()
    handle.ui.resultByCallName.set('addRadialEntry', RADIAL_FULL)
    expect(await handle.start()).toBe(RadialState.Refused)
    handle.ui.resultByCallName.delete('addRadialEntry')
    handle.announceKitReady()
    await handle.settle()
    expect(handle.ui.callsNamed('addRadialEntry')).toHaveLength(2)
  })

  it('ignores a ready event that another resource forged', async () => {
    const handle = await world()
    handle.ui.resultByCallName.set('addRadialEntry', RADIAL_FULL)
    await handle.start()
    handle.kit.invoker = 'omk_other'
    handle.announceKitReady()
    await handle.settle()
    expect(handle.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('writes one line and does nothing else when the kit is missing', async () => {
    const handle = await world()
    handle.kit.state = 'missing'
    expect(await handle.start()).toBeNull()
    expect(handle.lines).toHaveLength(1)
    expect(handle.createUiCalls()).toBe(0)
    expect(handle.server.bus.pendingNetwork()).toBe(0)
    expect(handle.ui.calls).toEqual([])
    expect(handle.kit.readyHandlers).toEqual([])
  })

  it('writes one line and resolves without an entry when the kit client cannot be created', async () => {
    const handle = await world({ uiThrows: true })
    expect(await handle.start()).toBeNull()
    expect(handle.lines).toEqual([`${ACCESS_CLIENT_START_FAILED_LINE}: Error: kit client unavailable`])
    expect(handle.ui.calls).toEqual([])
  })
})
