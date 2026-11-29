import { isPlayerSource, printable } from '@openmemorykit/core/shared'
import english from '../../../locales/en.json'
import type { MessageKey } from '../../shared/message-key'
import type { AccessService } from '../application/access-service'
import type { AccessControl, Translate } from '../application/ports'
import type { QueueService } from '../application/queue/ports'
import { AdmissionKind, type AdmissionDecision } from '../domain/admission-decision'
import { QueueJoinKind } from '../domain/queue/join'
import { createAccessControl } from './access-control'
import { createOneShotDeferral, type ConnectionDeferrals, type OneShotDeferral } from './one-shot-deferral'
import { displayablePlayerName } from './player-identity'

export interface GateServices {
  readonly access: AccessService
  readonly queue: QueueService
  readonly refusalText: (decision: AdmissionDecision) => string
  readonly translate: Translate
}

export const GateEvent = {
  PlayerConnecting: 'playerConnecting',
  PlayerJoining: 'playerJoining',
  PlayerDropped: 'playerDropped',
  ResourceStop: 'onResourceStop',
} as const

type LineParams = Record<string, string | number>

interface Gate {
  readonly services: () => GateServices | null
  readonly print: (line: string) => void
  readonly control: AccessControl
}

interface Connection {
  readonly source: number
  readonly playerName: string
  readonly deferral: OneShotDeferral
}

const UNAVAILABLE: AdmissionDecision = { kind: AdmissionKind.Unavailable }
const REFUSING_KINDS: ReadonlySet<AdmissionKind> = new Set([AdmissionKind.Refused, AdmissionKind.Unavailable])
function englishText(key: MessageKey, params: LineParams = {}): string {
  return Object.entries(params).reduce((text, [name, value]) => text.split(`{${name}}`).join(String(value)), english[key])
}

function textOf(current: GateServices | null, key: MessageKey, params?: LineParams): string {
  return current === null ? englishText(key, params) : current.translate(key, params)
}

function unavailableText(current: GateServices | null): string {
  return current === null ? englishText('refusal.unavailable') : current.refusalText(UNAVAILABLE)
}

function report(gate: Gate, current: GateServices | null, key: MessageKey, params: LineParams): void {
  try {
    gate.print(printable(textOf(current, key, params)))
  } catch {
    return
  }
}

function reportFailure(gate: Gate, current: GateServices | null, connection: Connection, error: unknown): void {
  report(gate, current, 'gate.failed', { playerName: connection.playerName, error: String(error) })
}

function attempt(gate: Gate, current: GateServices | null, connection: Connection, action: () => void): void {
  try {
    action()
  } catch (error) {
    reportFailure(gate, current, connection, error)
  }
}

function refuseIfOpen(gate: Gate, current: GateServices | null, connection: Connection): void {
  if (connection.deferral.settled()) return
  attempt(gate, current, connection, () => connection.deferral.done(unavailableText(current)))
}

function failBeforeQueue(gate: Gate, current: GateServices | null, connection: Connection, error: unknown): void {
  reportFailure(gate, current, connection, error)
  refuseIfOpen(gate, current, connection)
}

function failInQueue(gate: Gate, current: GateServices, connection: Connection, error: unknown): void {
  reportFailure(gate, current, connection, error)
  if (connection.deferral.settled()) return
  attempt(gate, current, connection, () => current.queue.withdraw(connection.source))
  refuseIfOpen(gate, current, connection)
}

function serveBeforeComposition(gate: Gate, connection: Connection): void {
  if (gate.control.canBypass(connection.source)) connection.deferral.done()
  else connection.deferral.done(unavailableText(null))
}

function passesWhitelist(gate: Gate, current: GateServices | null, connection: Connection): current is GateServices {
  try {
    connection.deferral.update(textOf(current, 'gate.checking'))
    if (current === null) {
      serveBeforeComposition(gate, connection)
      return false
    }
    const decision = current.access.checkConnection(connection.source, connection.playerName)
    if (!REFUSING_KINDS.has(decision.kind)) return true
    connection.deferral.done(current.refusalText(decision))
  } catch (error) {
    failBeforeQueue(gate, current, connection, error)
  }
  return false
}

function joinQueue(gate: Gate, current: GateServices, connection: Connection): void {
  try {
    const entrant = { ...current.access.queueProfile(connection.source), playerName: connection.playerName }
    const joined = current.queue.join(connection.source, entrant, connection.deferral)
    if (joined.kind === QueueJoinKind.Ignored) report(gate, current, 'gate.ignored', { playerName: connection.playerName })
  } catch (error) {
    failInQueue(gate, current, connection, error)
  }
}

function admitOnNextTurn(gate: Gate, connection: Connection): void {
  const current = gate.services()
  if (passesWhitelist(gate, current, connection)) joinQueue(gate, current, connection)
}

function onPlayerConnecting(gate: Gate): (name: unknown, setKickReason: unknown, deferrals: ConnectionDeferrals) => void {
  return (name, _setKickReason, deferrals) => {
    const connectingSource = Number(source)
    const connection: Connection = { source: connectingSource, playerName: displayablePlayerName(name), deferral: createOneShotDeferral(deferrals, gate.print) }
    try {
      deferrals.defer()
    } catch (error) {
      failBeforeQueue(gate, gate.services(), connection, error)
      return
    }
    setImmediate(() => admitOnNextTurn(gate, connection))
  }
}

function relayToQueue(gate: Gate, event: string, action: (current: GateServices) => void): void {
  const current = gate.services()
  if (current === null) return
  try {
    action(current)
  } catch (error) {
    report(gate, current, 'gate.eventFailed', { event, error: String(error) })
  }
}

function stoppedByAnotherResource(): boolean {
  const invokingResource: unknown = GetInvokingResource()
  return typeof invokingResource === 'string' && invokingResource.length > 0
}

function registerQueueEvents(gate: Gate): void {
  on(GateEvent.ResourceStop, (stoppedResource: unknown) => {
    if (stoppedResource !== GetCurrentResourceName() || stoppedByAnotherResource()) return
    relayToQueue(gate, GateEvent.ResourceStop, (current) => current.queue.stop())
  })
  on(GateEvent.PlayerJoining, (temporarySourceOfPlayerConnecting: unknown) => {
    const temporarySource = Number(temporarySourceOfPlayerConnecting)
    if (!isPlayerSource(temporarySource)) return
    relayToQueue(gate, GateEvent.PlayerJoining, (current) => current.queue.playerJoined(temporarySource))
  })
  on(GateEvent.PlayerDropped, () => {
    const droppedSource = Number(source)
    if (!isPlayerSource(droppedSource)) return
    relayToQueue(gate, GateEvent.PlayerDropped, (current) => current.queue.playerLeft(current.access.queueProfile(droppedSource).identifier))
  })
}

export function createConnectionGate(services: () => GateServices | null, print: (line: string) => void): void {
  const gate: Gate = { services, print, control: createAccessControl() }
  on(GateEvent.PlayerConnecting, onPlayerConnecting(gate))
  registerQueueEvents(gate)
}
