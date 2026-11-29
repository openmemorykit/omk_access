import { createClientEvents } from '@openmemorykit/core/shared'
import { createEventBus, type EventBus } from '@openmemorykit/core/testing'
import { KIT_READY_EVENT, KIT_RESOURCE, ContractErrorCode, refusedCall, type MenuPanel, type RadialEntry } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import french from '../../locales/fr.json'
import type { PlayerRecord } from '../../src/server/domain/player-record'
import { createAccessService } from '../../src/server/application/access-service'
import { startAccessClient, type AccessClientStartParts } from '../../src/client/infrastructure/start-access-client'
import type { KitNatives } from '../../src/client/infrastructure/kit-link'
import { RadialState } from '../../src/client/application/admin-status'
import { ACCESS_EVENT_SCHEMAS, AccessRadial, PriorityItem, type PriorityLevel, WhitelistField, WhitelistItem, WhitelistPanel } from '../../src/shared'
import { settle } from '../support/access-harness'
import { serveAccess } from '../support/access-endpoint'
import { fakePorts, LICENSE_IDENTIFIER, OTHER_LICENSE, recordOf, type FakePorts } from '../support/fake-ports'
import { createFakeUiClient, type FakeUiClient } from '../support/fake-ui-client'

const PLAYER = 5
const ADMIN_SOURCE = 3
const SERIALIZATION = { cross: (value: unknown) => structuredClone(value), crossFromLua: () => undefined, functionReferences: () => [] }

interface World {
  readonly bus: EventBus
  readonly ports: FakePorts
  readonly ui: FakeUiClient
  readonly lines: string[]
  readonly kit: { state: string, invoker: unknown, readyHandlers: (() => void)[] }
  readonly createUiCalls: () => number
  start(): Promise<RadialState | null>
  settle(): Promise<void>
  announceKitReady(): void
}

const ROUNDS = 6

function world(options: { admin?: boolean, locale?: string | null, records?: PlayerRecord[], levels?: PriorityLevel[] } = {}): World {
  const bus = createEventBus(SERIALIZATION)
  const ports = fakePorts({ records: options.records ?? [], settings: null })
  if (options.levels !== undefined) ports.config.levels = options.levels
  serveAccess(bus, createAccessService(ports), ADMIN_SOURCE, options.admin ?? true)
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
      return ui
    },
    events: createClientEvents(ACCESS_EVENT_SCHEMAS, bus.client(PLAYER), () => undefined),
    timer: { after: () => () => undefined },
    convars: { read: () => options.locale ?? null },
    kit: natives,
    log: { warn: (line) => void lines.push(line) },
  }
  const settleWorld = async (): Promise<void> => {
    for (let round = 0; round < ROUNDS; round += 1) {
      bus.deliverNetwork()
      await settle()
    }
  }
  return {
    bus, ports, ui, lines, kit,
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
const ALEX = recordOf(LICENSE_IDENTIFIER, { label: 'Alex' })

describe('the client composition: administrator', () => {
  it('adds the Access entry with its three children, then opens the whitelist from the server', async () => {
    const handle = world({ records: [ALEX] })
    expect(await handle.start()).toBe(RadialState.Added)
    const entry = handle.ui.callsNamed('addRadialEntry')[0]?.args[0] as RadialEntry
    expect(entry.children?.map((child) => child.id)).toEqual([AccessRadial.Whitelist, AccessRadial.Priorities, AccessRadial.Queue])
    await open(handle, AccessRadial.Whitelist)
    const rows = lastMenu(handle, WhitelistPanel.List).items.map((item) => item.label)
    expect(rows).toContain('Alex')
  })

  it('adds a player to the whitelist from the form, all the way to the stored record', async () => {
    const handle = world()
    await handle.start()
    await open(handle, AccessRadial.Whitelist)
    handle.ui.select(WhitelistPanel.List, WhitelistItem.Add)
    const submitted = handle.ui.submit(WhitelistPanel.Add, { [WhitelistField.Identifier]: OTHER_LICENSE, [WhitelistField.Label]: 'Robin' })
    await handle.settle()
    expect(await submitted).toEqual({ outcome: 'accepted' })
    expect(handle.ports.repository.calls).toMatchObject([{ record: { identifier: OTHER_LICENSE, label: 'Robin', allowed: true } }])
    expect(handle.ports.log.changes()).toEqual([{ actor: { kind: 'player', source: ADMIN_SOURCE, name: 'Admin' }, change: { kind: 'added', identifier: OTHER_LICENSE } }])
  })

  it('sets a priority from the cycle of the record, all the way to the stored record', async () => {
    const handle = world({ records: [ALEX] })
    await handle.start()
    await open(handle, AccessRadial.Whitelist)
    handle.ui.select(WhitelistPanel.List, 'whitelist.entry-0')
    handle.ui.change(WhitelistPanel.Entry, PriorityItem.Level, 'priority.level.vip')
    await handle.settle()
    expect(handle.ports.repository.calls).toMatchObject([{ record: { identifier: LICENSE_IDENTIFIER, priority: 'vip', allowed: true } }])
  })

  it('offers the levels of the last answer: a convar changed between two requests shows at the next one', async () => {
    const handle = world({ records: [ALEX] })
    await handle.start()
    await open(handle, AccessRadial.Whitelist)
    handle.ui.select(WhitelistPanel.List, 'whitelist.entry-0')
    const optionsOf = (): string[] => (lastMenu(handle, WhitelistPanel.Entry).items.find((item) => item.id === PriorityItem.Level) as unknown as { options: { id: string }[] }).options.map((option) => option.id)
    expect(optionsOf()).toEqual(['priority.none', 'priority.level.vip', 'priority.level.staff'])
    handle.ports.config.levels = [{ name: 'vip', weight: 50 }, { name: 'guest', weight: 5 }]
    handle.ui.change(WhitelistPanel.Entry, PriorityItem.Level, 'priority.level.guest')
    await handle.settle()
    expect(optionsOf()).toEqual(['priority.none', 'priority.level.guest', 'priority.level.vip'])
  })

  it('removes the whole record from the record screen', async () => {
    const handle = world({ records: [ALEX] })
    await handle.start()
    await open(handle, AccessRadial.Whitelist)
    handle.ui.select(WhitelistPanel.List, 'whitelist.entry-0')
    handle.ui.select(WhitelistPanel.Entry, WhitelistItem.Remove)
    await handle.settle()
    expect(handle.ports.repository.calls).toEqual([{ kind: 'deleteRecord', identifier: LICENSE_IDENTIFIER }])
  })

  it('speaks the language of the convar', async () => {
    const handle = world({ locale: 'fr' })
    await handle.start()
    const entry = handle.ui.callsNamed('addRadialEntry')[0]?.args[0] as RadialEntry
    expect(entry.label).toBe(french['ui.radial.access'])
  })
})

describe('the client composition: other players and the kit', () => {
  it('adds nothing for a player who is not an administrator', async () => {
    const handle = world({ admin: false })
    expect(await handle.start()).toBe(RadialState.NotAdmin)
    expect(handle.ui.callsNamed('addRadialEntry')).toEqual([])
  })

  it('adds the entry when the kit becomes ready after it refused the first one', async () => {
    const handle = world()
    handle.ui.resultByCallName.set('addRadialEntry', RADIAL_FULL)
    expect(await handle.start()).toBe(RadialState.Refused)
    handle.ui.resultByCallName.delete('addRadialEntry')
    handle.announceKitReady()
    await handle.settle()
    expect(handle.ui.callsNamed('addRadialEntry')).toHaveLength(2)
  })

  it('ignores a ready event that another resource forged', async () => {
    const handle = world()
    handle.ui.resultByCallName.set('addRadialEntry', RADIAL_FULL)
    await handle.start()
    handle.kit.invoker = 'omk_other'
    handle.announceKitReady()
    await handle.settle()
    expect(handle.ui.callsNamed('addRadialEntry')).toHaveLength(1)
  })

  it('writes one line and does nothing else when the kit is missing', async () => {
    const handle = world()
    handle.kit.state = 'missing'
    expect(await handle.start()).toBeNull()
    expect(handle.lines).toHaveLength(1)
    expect(handle.createUiCalls()).toBe(0)
    expect(handle.bus.pendingNetwork()).toBe(0)
    expect(handle.ui.calls).toEqual([])
    expect(handle.kit.readyHandlers).toEqual([])
  })
})
