import { QueueJoinKind, join, type JoinOutcome, type QueueJoin } from '../../domain/queue/join'
import type { WaitingPlayer } from '../../domain/queue/queue-state'
import { strongestLevel } from '../../domain/queue/strongest-level'
import { currentRoom } from './current-room'
import { callDeferral, finishDeferral } from './deferral-calls'
import type { QueueEntrant, QueuePorts, WaitingDeferral, WaitingMessage } from './ports'
import type { QueueContext } from './queue-memory'
import { QueueText } from './queue-texts'
import { readWaitingSettings, waitingMessage } from './waiting-message'

type WaitResult = Extract<QueueJoin, { readonly kind: typeof QueueJoinKind.Wait }>

interface WaitingJoin {
  readonly source: number
  readonly deferral: WaitingDeferral
  readonly outcome: JoinOutcome
  readonly result: WaitResult
  readonly now: number
}

const ENTER: QueueJoin = { kind: QueueJoinKind.Enter }

function arrivingPlayer(ports: QueuePorts, source: number, entrant: QueueEntrant, now: number): WaitingPlayer {
  const { weight, levelName } = strongestLevel(entrant.priorities, ports.config.levels())
  return { source, identifier: entrant.identifier, playerName: entrant.playerName, weight, levelName, joinedAt: now, returning: false }
}

export function waitingEntry(outcome: JoinOutcome, source: number): WaitingPlayer {
  const entry = outcome.state.waiting.find((player) => player.source === source)
  if (entry === undefined) throw new Error(`queue: source ${source} should be waiting`)
  return entry
}

interface Replacement {
  readonly source: number
  readonly text: string
}

interface WaitingTexts {
  readonly position: WaitingMessage
  readonly replacement: Replacement | null
}

function textsAndLinesBeforeTheStateChanges(ports: QueuePorts, waiting: WaitingJoin): WaitingTexts {
  const { source, outcome, result, now } = waiting
  const entry = waitingEntry(outcome, source)
  const waited = { position: result.position, total: result.total, waitedMs: now - entry.joinedAt }
  const position = waitingMessage(ports.translate, readWaitingSettings(ports.config, ports.translate), entry.levelName, waited)
  const replacement = outcome.replaced === null ? null : { source: outcome.replaced, text: ports.translate(QueueText.Replaced) }
  ports.log.waiting(entry.playerName, result.position, result.total, entry.returning)
  if (replacement !== null) ports.log.replaced(entry.playerName)
  return { position, replacement }
}

function keepWaiting(context: QueueContext, waiting: WaitingJoin): QueueJoin {
  const { ports, memory } = context
  const { source, deferral, outcome, result } = waiting
  const texts = textsAndLinesBeforeTheStateChanges(ports, waiting)
  memory.replaceState(outcome.state)
  if (texts.replacement !== null) finishDeferral(memory.takeDeferral(texts.replacement.source), texts.replacement.text)
  try {
    deferral.show(texts.position)
  } catch (error) {
    memory.forgetSource(source)
    throw error
  }
  memory.holdDeferral(source, deferral)
  return result
}

function refuseFull({ ports, memory }: QueueContext, entrant: QueueEntrant, deferral: WaitingDeferral, result: QueueJoin): QueueJoin {
  const text = ports.translate(QueueText.Full)
  if (memory.firstFullLineOfTheMinute(ports.clock.now(), ports.log)) ports.log.full(entrant.playerName)
  finishDeferral(deferral, text)
  return result
}

export function joinQueue(context: QueueContext, source: number, entrant: QueueEntrant, deferral: WaitingDeferral): QueueJoin {
  const { ports, memory } = context
  if (!memory.enabled) {
    finishDeferral(deferral)
    return ENTER
  }
  const now = ports.clock.now()
  const player = arrivingPlayer(ports, source, entrant, now)
  const outcome = join(memory.state, player, currentRoom(ports, memory.state, now), now, ports.config.reconnectGraceMs())
  const { result } = outcome
  switch (result.kind) {
    case QueueJoinKind.Ignored:
      return result
    case QueueJoinKind.Full:
      return refuseFull(context, entrant, deferral, result)
    case QueueJoinKind.Enter:
      memory.replaceState(outcome.state)
      if (!callDeferral(() => deferral.done())) memory.forgetSource(source)
      return result
    case QueueJoinKind.Wait:
      return keepWaiting(context, { source, deferral, outcome, result, now })
  }
}
