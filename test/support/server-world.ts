import { createFivemKvpStore } from '@openmemorykit/core/server'
import type { ServerEventTransport } from '@openmemorykit/core/shared'
import { createEventBus, createKvpFake, createManualClock, createSerializationFake, EmptyTableShape, installNatives, type EventBus, type KvpFake, type ManualClock, type NativeRecorder } from '@openmemorykit/core/testing'
import { vi } from 'vitest'
import { MISSING_LISTENER } from '../../src/server/infrastructure/convar-changes'
import { composeServer } from '../../src/server/infrastructure/compose-server'
import { AccessAce } from '../../src/server/infrastructure/access-control'
import { AccessEvent, type AccessResponse } from '../../src/shared'
import { FakeFivemDeferrals, installFivemEvents, nextTurn, setEventSource, type FivemEvents } from './fake-fivem-connection'
import { createFakeSqlClient, type FakeSqlClient } from './fake-sql-client'
import { FakeHttpGet } from './fake-http'
import { createFakeTimer, type FakeTimer } from './fake-timer'

export const SV_MAX_CLIENTS = 48
const MAX_CLIENTS_CONVAR = 'sv_maxclients'
const CONSOLE_SOURCE = 0
const NO_ENDPOINT = ''
const CONNECTING_ENDPOINT = '127.0.0.1:30120'
const FIRST_REQUEST_ID = 1

interface Player {
  readonly name: string
  readonly identifiers: readonly string[]
  connecting: boolean
}

type CommandHandler = (source: number, args: string[]) => void

export interface SentToClient {
  readonly target: number
  readonly name: string
  readonly payload: unknown
  readonly requestChannelListening: boolean
}

function recordingTransport(transport: ServerEventTransport, sent: SentToClient[], afterSent: (record: SentToClient) => void, failListening: () => boolean): ServerEventTransport {
  const listened = new Set<string>()
  return {
    ...transport,
    onFromClient: (name, listener) => {
      if (failListening()) throw new Error('onFromClient is unavailable')
      listened.add(name)
      return transport.onFromClient(name, listener)
    },
    emitToClient: (target, name, payload) => {
      const record = { target, name, payload, requestChannelListening: listened.has(AccessEvent.Request) }
      sent.push(record)
      transport.emitToClient(target, name, payload)
      afterSent(record)
    },
  }
}

export interface ServerWorld {
  readonly bus: EventBus
  readonly events: FivemEvents
  readonly kvp: KvpFake
  readonly convars: Map<string, string>
  readonly clock: ManualClock
  readonly sql: FakeSqlClient
  readonly timer: FakeTimer
  readonly http: FakeHttpGet
  readonly printed: string[]
  readonly consoleLines: string[]
  readonly responses: Map<number, AccessResponse[]>
  readonly sentToClients: SentToClient[]
  failCommandRegistration: boolean
  failListening: boolean
  failAdapters: boolean
  convarWatchUnavailable: boolean
  watchedConvars: readonly string[]
  onSentToClient: (record: SentToClient) => void
  adapterFailure: unknown
  readonly gateRegisteredWhenAdaptersBuilt: () => boolean | null
  compose(): Promise<void>
  changeConvar(name: string, value: string): void
  connect(source: number, identifiers: readonly string[], name?: string, deferrals?: FakeFivemDeferrals): Promise<FakeFivemDeferrals>
  join(temporarySource: number, source: number): void
  leave(source: number): void
  tick(): void
  console(line: string): string[]
  makeAdmin(source: number): void
  ask(source: number, request: Record<string, unknown>): AccessResponse | undefined
  restore(): void
}

function installPlayerNatives(players: Map<number, Player>): NativeRecorder {
  const find = (source: string): Player | undefined => players.get(Number(source))
  const present = (): number[] => [...players.entries()].filter(([, player]) => !player.connecting).map(([source]) => source)
  return installNatives({
    GetNumPlayerIndices: () => present().length,
    GetPlayerFromIndex: (index: number) => String(present()[index]),
    GetNumPlayerIdentifiers: (source: string) => find(source)?.identifiers.length ?? 0,
    GetPlayerIdentifier: (source: string, index: number) => find(source)?.identifiers[index] ?? null,
    GetPlayerName: (source: string) => find(source)?.name ?? '',
    GetPlayerEndpoint: (source: string) => (find(source)?.connecting === true ? CONNECTING_ENDPOINT : NO_ENDPOINT),
  })
}

export function createServerWorld(): ServerWorld {
  const events = installFivemEvents()
  const bus = createEventBus(createSerializationFake(EmptyTableShape.List))
  const kvp = createKvpFake()
  const convars = new Map<string, string>()
  const clock = createManualClock(1_764_000_000_000)
  const sql = createFakeSqlClient()
  const timer = createFakeTimer()
  const http = new FakeHttpGet()
  const players = new Map<number, Player>()
  const tasks: (() => void)[] = []
  const printed: string[] = []
  const consoleLines: string[] = []
  const responses = new Map<number, AccessResponse[]>()
  const sentToClients: SentToClient[] = []
  let command: CommandHandler | null = null
  const convarListeners: ((name: string) => void)[] = []
  const world: { failCommandRegistration: boolean, failListening: boolean, failAdapters: boolean, convarWatchUnavailable: boolean, watchedConvars: readonly string[], onSentToClient: (record: SentToClient) => void, adapterFailure: unknown } = {
    failCommandRegistration: false,
    failListening: false,
    onSentToClient: () => undefined,
    failAdapters: false,
    convarWatchUnavailable: false,
    watchedConvars: [],
    adapterFailure: new Error('adapters unavailable'),
  }
  let gateRegisteredWhenAdaptersBuilt: boolean | null = null
  const playerNatives = installPlayerNatives(players)
  const logSpy = vi.spyOn(console, 'log').mockImplementation((line: string) => void consoleLines.push(line))
  const otherNatives = installNatives({
    ...kvp.natives,
    GetConvarInt: (name: string, fallback: number) => (name === MAX_CLIENTS_CONVAR ? SV_MAX_CLIENTS : fallback),
    TriggerClientEvent: () => undefined,
    RegisterCommand: (_name: string, handler: CommandHandler) => {
      if (world.failCommandRegistration) throw new Error('RegisterCommand is unavailable')
      command = handler
    },
  })

  return Object.assign(world, {
    bus, events, kvp, convars, clock, sql, timer, http, printed, consoleLines, responses, sentToClients,
    gateRegisteredWhenAdaptersBuilt: () => gateRegisteredWhenAdaptersBuilt,
    async compose(): Promise<void> {
      composeServer({
        print: (line: string) => void printed.push(line),
        createAdapters: () => {
          gateRegisteredWhenAdaptersBuilt = events.handlers.has('playerConnecting')
          if (world.failAdapters) throw world.adapterFailure
          return {
            convars: { read: (name: string) => convars.get(name) ?? null },
            store: createFivemKvpStore(),
            sql,
            transport: recordingTransport(bus.server(), sentToClients, (record) => { world.onSentToClient(record) }, () => world.failListening),
            ticker: { every: (_milliseconds: number, task: () => void) => void tasks.push(task) },
            timer,
            clock,
            http,
            convarChanges: {
              onChange: (convars: readonly string[], listener: (name: string) => void) => {
                if (world.convarWatchUnavailable) throw new Error(MISSING_LISTENER)
                world.watchedConvars = convars
                const watched = convars.map((convar) => convar.toLowerCase())
                convarListeners.push((name) => { if (watched.includes(name.toLowerCase())) listener(name) })
              },
            },
          }
        },
      })
      await nextTurn()
    },
    changeConvar(name: string, value: string): void {
      convars.set(name, value)
      convarListeners.forEach((listener) => { listener(name) })
    },
    async connect(source: number, identifiers: readonly string[], name = `Player ${source}`, deferrals = new FakeFivemDeferrals()): Promise<FakeFivemDeferrals> {
      players.set(source, { name, identifiers, connecting: true })
      setEventSource(source)
      events.emit('playerConnecting', name, () => undefined, deferrals)
      await nextTurn()
      await nextTurn()
      return deferrals
    },
    join(temporarySource: number, source: number): void {
      const connecting = players.get(temporarySource)
      if (connecting === undefined) throw new Error(`nobody is connecting as ${temporarySource}`)
      players.delete(temporarySource)
      players.set(source, { ...connecting, connecting: false })
      setEventSource(source)
      events.emit('playerJoining', String(temporarySource))
    },
    leave(source: number): void {
      players.delete(source)
      setEventSource(source)
      events.emit('playerDropped')
    },
    tick: () => tasks.forEach((task) => task()),
    console(line: string): string[] {
      if (command === null) throw new Error('the command is not registered')
      consoleLines.length = 0
      command(CONSOLE_SOURCE, line.split(' ').filter((word) => word.length > 0))
      return [...consoleLines]
    },
    makeAdmin: (source: number) => void events.aces.set(source, new Set([AccessAce.Admin])),
    ask(source: number, request: Record<string, unknown>): AccessResponse | undefined {
      const client = bus.client(source)
      if (!responses.has(source)) {
        responses.set(source, [])
        client.onFromServer(AccessEvent.Response, (response) => responses.get(source)?.push(response as AccessResponse))
      }
      client.emitToServer(AccessEvent.Request, { requestId: FIRST_REQUEST_ID, ...request })
      bus.deliverNetwork()
      bus.deliverNetwork()
      return responses.get(source)?.at(-1)
    },
    restore(): void {
      playerNatives.restore()
      otherNatives.restore()
      logSpy.mockRestore()
      events.restore()
    },
  })
}
