import { isPlayerSource, printable } from '@openmemorykit/core/shared'
import type { MessageKey } from '../../shared/message-key'
import type { AccessService } from '../application/access-service'
import type { ConnectingGroupLookup } from '../application/connecting-group-lookup'
import type { AccessControl, Translate } from '../application/ports'
import type { QueueService } from '../application/queue/ports'
import { AdmissionKind, type AdmissionDecision } from '../domain/admission-decision'
import { QueueJoinKind } from '../domain/queue/join'
import { createAccessControl } from './access-control'
import { Locale } from './locale'
import { createServerClock } from './clock'
import { createCardOutput, createOneShotDeferral, type CardOutput, type ConnectionDeferrals, type OneShotDeferral } from './one-shot-deferral'
import { errorText } from './error-text'
import { displayablePlayerName } from './player-identity'
import { createTranslate, UNAVAILABLE_FALLBACK, type RefusalText } from './translate'

export interface GateServices {
  readonly access: AccessService
  readonly queue: QueueService
  readonly refusalText: RefusalText
  readonly translate: Translate
  readonly groups: ConnectingGroupLookup
}

export const GateEvent = {
  PlayerConnecting: 'playerConnecting',
  PlayerJoining: 'playerJoining',
  PlayerDropped: 'playerDropped',
  ResourceStop: 'onResourceStop',
} as const

type LineParams = Record<string, string | number>
type SetKickReason = (reason: string) => void

interface Gate {
  readonly services: () => GateServices | null
  readonly print: (line: string) => void
  readonly control: AccessControl
  readonly cards: CardOutput
}

interface Connection {
  readonly source: number
  readonly playerName: string
  readonly deferral: OneShotDeferral
}

const UNAVAILABLE: AdmissionDecision = { kind: AdmissionKind.Unavailable }
const ADMITTING_KINDS: ReadonlySet<AdmissionKind> = new Set([AdmissionKind.Open, AdmissionKind.Admitted, AdmissionKind.Bypassed])
const ENGLISH_BEFORE_COMPOSITION = createTranslate(Locale.English)

export function createConnectionGate(services: () => GateServices | null, print: (line: string) => void): void {
  const gate: Gate = { services, print, control: createAccessControl(), cards: createCardOutput(createServerClock()) }
  on(GateEvent.PlayerConnecting, onPlayerConnecting(gate))
  registerQueueEvents(gate)
}

function onPlayerConnecting(gate: Gate): (name: unknown, setKickReason: SetKickReason, deferrals: ConnectionDeferrals) => void {
  return (name, setKickReason, deferrals) => {
    const connection = openConnection(gate, name, setKickReason, deferrals)
    if (connection === null) return
    try {
      deferrals.defer()
    } catch (error) {
      const current = currentServices(gate, GateEvent.PlayerConnecting)
      reportFailure(gate, current, connection, error)
      cancelSinceAnUndeferredConnectionWouldEnter(gate, current, setKickReason)
      return
    }
    setImmediate(() => admitOnNextTurn(gate, connection))
  }
}

function openConnection(gate: Gate, name: unknown, setKickReason: SetKickReason, deferrals: ConnectionDeferrals): Connection | null {
  try {
    const connectingSource = Number(source)
    return { source: connectingSource, playerName: displayablePlayerName(name), deferral: createOneShotDeferral(deferrals, gate.print, gate.cards) }
  } catch (error) {
    refuseUnopenedConnection(gate, setKickReason, deferrals, error)
    return null
  }
}

function refuseUnopenedConnection(gate: Gate, setKickReason: SetKickReason, deferrals: ConnectionDeferrals, error: unknown): void {
  const current = currentServices(gate, GateEvent.PlayerConnecting)
  reportEventFailure(gate, current, GateEvent.PlayerConnecting, error)
  try {
    deferrals.defer()
  } catch (deferError) {
    reportEventFailure(gate, current, GateEvent.PlayerConnecting, deferError)
    cancelSinceAnUndeferredConnectionWouldEnter(gate, current, setKickReason)
    return
  }
  setImmediate(() => {
    try {
      deferrals.done(unavailableText(gate, current))
    } catch (refusalError) {
      reportEventFailure(gate, current, GateEvent.PlayerConnecting, refusalError)
    }
  })
}

function cancelSinceAnUndeferredConnectionWouldEnter(gate: Gate, current: GateServices | null, setKickReason: SetKickReason): void {
  try {
    setKickReason(unavailableText(gate, current))
  } catch (error) {
    reportEventFailure(gate, current, GateEvent.PlayerConnecting, error)
  }
  try {
    CancelEvent()
  } catch (error) {
    reportEventFailure(gate, current, GateEvent.PlayerConnecting, error)
  }
}

function admitOnNextTurn(gate: Gate, connection: Connection): void {
  const current = currentServices(gate, GateEvent.PlayerConnecting)
  const queueServices = servicesAfterWhitelist(gate, current, connection)
  if (queueServices !== null) joinAfterGroupLookup(gate, queueServices, connection)
}

function servicesAfterWhitelist(gate: Gate, current: GateServices | null, connection: Connection): GateServices | null {
  try {
    connection.deferral.update(textOf(current, 'gate.checking'))
    if (current === null) {
      serveBeforeComposition(gate, connection)
      return null
    }
    const decision = current.access.checkConnection(connection.source, connection.playerName)
    if (ADMITTING_KINDS.has(decision.kind)) return current
    connection.deferral.done(current.refusalText(decision))
  } catch (error) {
    failBeforeQueue(gate, current, connection, error)
  }
  return null
}

function serveBeforeComposition(gate: Gate, connection: Connection): void {
  if (gate.control.canBypass(connection.source)) connection.deferral.done()
  else connection.deferral.done(UNAVAILABLE_FALLBACK)
}

function joinAfterGroupLookup(gate: Gate, current: GateServices, connection: Connection): void {
  const lookup = startGroupLookup(gate, current, connection)
  const join = (): void => { joinQueue(gate, current, connection) }
  if (lookup === null) join()
  else void lookup.then(join, (error: unknown) => {
    reportFailure(gate, current, connection, error)
    join()
  })
}

function startGroupLookup(gate: Gate, current: GateServices, connection: Connection): Promise<void> | null {
  try {
    current.groups.forget(connection.source)
    return current.groups.wanted() ? current.groups.lookUp(connection.source) : null
  } catch (error) {
    reportFailure(gate, current, connection, error)
    return null
  }
}

function joinQueue(gate: Gate, current: GateServices, connection: Connection): void {
  try {
    const entrant = { ...current.access.queueProfile(connection.source), playerName: connection.playerName }
    const joined = current.queue.join(connection.source, entrant, connection.deferral)
    if (joined.kind === QueueJoinKind.Ignored) report(gate, current, 'gate.ignored', { playerName: connection.playerName })
    if (joined.kind === QueueJoinKind.Full) current.groups.forget(connection.source)
  } catch (error) {
    failInQueue(gate, current, connection, error)
  }
}

function failBeforeQueue(gate: Gate, current: GateServices | null, connection: Connection, error: unknown): void {
  reportFailure(gate, current, connection, error)
  refuseIfOpen(gate, current, connection)
}

function failInQueue(gate: Gate, current: GateServices, connection: Connection, error: unknown): void {
  reportFailure(gate, current, connection, error)
  if (connection.deferral.settled()) return
  attempt(gate, current, connection, () => current.queue.withdraw(connection.source))
  attempt(gate, current, connection, () => current.groups.forget(connection.source))
  refuseIfOpen(gate, current, connection)
}

function refuseIfOpen(gate: Gate, current: GateServices | null, connection: Connection): void {
  if (connection.deferral.settled()) return
  attempt(gate, current, connection, () => connection.deferral.done(unavailableText(gate, current)))
}

function attempt(gate: Gate, current: GateServices | null, connection: Connection, action: () => void): void {
  try {
    action()
  } catch (error) {
    reportFailure(gate, current, connection, error)
  }
}

function reportFailure(gate: Gate, current: GateServices | null, connection: Connection, error: unknown): void {
  report(gate, current, 'gate.failed', { playerName: connection.playerName, error: errorText(error) })
}

function registerQueueEvents(gate: Gate): void {
  on(GateEvent.ResourceStop, (stoppedResource: unknown) => {
    if (stoppedResource !== GetCurrentResourceName() || stoppedByAnotherResource()) return
    relayToQueue(gate, GateEvent.ResourceStop, (current) => current.queue.stop())
  })
  on(GateEvent.PlayerJoining, (temporarySourceOfPlayerConnecting: unknown) => {
    const temporarySource = Number(temporarySourceOfPlayerConnecting)
    if (!isPlayerSource(temporarySource)) return
    relayToQueue(gate, GateEvent.PlayerJoining, (current) => {
      current.groups.forget(temporarySource)
      current.queue.playerJoined(temporarySource)
    })
  })
  on(GateEvent.PlayerDropped, () => {
    const droppedSource = Number(source)
    if (!isPlayerSource(droppedSource)) return
    relayToQueue(gate, GateEvent.PlayerDropped, (current) => {
      current.groups.forget(droppedSource)
      current.queue.playerLeft(current.access.queueProfile(droppedSource).identifier)
    })
  })
}

function stoppedByAnotherResource(): boolean {
  const invokingResource: unknown = GetInvokingResource()
  return typeof invokingResource === 'string' && invokingResource.length > 0
}

function relayToQueue(gate: Gate, event: string, action: (current: GateServices) => void): void {
  const current = currentServices(gate, event)
  if (current === null) return
  try {
    action(current)
  } catch (error) {
    reportEventFailure(gate, current, event, error)
  }
}

function currentServices(gate: Gate, event: string): GateServices | null {
  try {
    return gate.services()
  } catch (error) {
    reportEventFailure(gate, null, event, error)
    return null
  }
}

function reportEventFailure(gate: Gate, current: GateServices | null, event: string, error: unknown): void {
  report(gate, current, 'gate.eventFailed', { event, error: errorText(error) })
}

function textOf(current: GateServices | null, key: MessageKey, params?: LineParams): string {
  return (current?.translate ?? ENGLISH_BEFORE_COMPOSITION)(key, params)
}

function unavailableText(gate: Gate, current: GateServices | null): string {
  if (current === null) return UNAVAILABLE_FALLBACK
  try {
    return current.refusalText(UNAVAILABLE)
  } catch (error) {
    reportEventFailure(gate, current, GateEvent.PlayerConnecting, error)
    return UNAVAILABLE_FALLBACK
  }
}

function report(gate: Gate, current: GateServices | null, key: MessageKey, params: LineParams): void {
  try {
    gate.print(printable(textOf(current, key, params)))
  } catch {
    return
  }
}
