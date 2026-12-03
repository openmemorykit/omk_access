import { AdmissionKind, type AdmissionDecision } from '../../domain/admission-decision'
import { refreshLevels } from '../../domain/queue/refresh-levels'
import type { WaitingPlayer } from '../../domain/queue/queue-state'
import { strongestLevel, type PlayerLevel } from '../../domain/queue/strongest-level'
import { tick, type QueueTick } from '../../domain/queue/tick'
import { finishAdmission, logAdmission, recheckAdmission, type Admission } from './admit-from-queue'
import { currentRoom } from './current-room'
import { callDeferral } from './deferral-calls'
import type { QueuePorts, WaitingDeferral } from './ports'
import type { QueueContext } from './queue-memory'
import { readWaitingSettings, waitingMessage } from './waiting-message'

const UNAVAILABLE: AdmissionDecision = { kind: AdmissionKind.Unavailable }

function levelReader(ports: QueuePorts): (player: WaitingPlayer) => PlayerLevel | null {
  const levels = ports.config.levels()
  return (player) => {
    try {
      return strongestLevel(ports.priorities.prioritiesOf(player.source), levels)
    } catch {
      return null
    }
  }
}

function updatePositions(context: QueueContext, outcome: QueueTick): void {
  const { ports, memory } = context
  const settings = readWaitingSettings(ports.config, ports.translate)
  outcome.state.waiting.forEach((player) => {
    const place = outcome.positions.get(player.source)
    if (place === undefined) return
    const message = waitingMessage(ports.translate, settings, player.levelName, place)
    const deferral = memory.heldDeferral(player.source)
    if (deferral !== undefined && callDeferral(() => deferral.show(message))) return
    memory.forgetSource(player.source)
    if (deferral !== undefined) refuseAsUnavailable(ports, deferral)
  })
}

function refuseAsUnavailable(ports: QueuePorts, deferral: WaitingDeferral): void {
  callDeferral(() => { deferral.done(ports.recheck.refusalText(UNAVAILABLE)) })
}

export function tickQueue(context: QueueContext): void {
  const { ports, memory } = context
  if (!memory.enabled) return
  const now = ports.clock.now()
  memory.closeFullLines(now, ports.log)
  const before = refreshLevels(memory.state, levelReader(ports))
  const stillConnecting = (source: number): boolean => ports.capacity.stillConnecting(source)
  const outcome = tick(before, currentRoom(ports, before, now), stillConnecting, now, ports.config.reconnectGraceMs())
  const admissionsRecheckedBeforeTheStateChanges = before.waiting
    .filter((player) => outcome.admit.includes(player.source))
    .map((player) => recheckAdmission(ports.recheck, player))
  memory.replaceState(outcome.state)
  outcome.removed.forEach((source) => memory.takeDeferral(source))
  finishEveryAdmissionBeforeAnyLine(context, admissionsRecheckedBeforeTheStateChanges, now)
  updatePositions(context, outcome)
}

function finishEveryAdmissionBeforeAnyLine({ ports, memory }: QueueContext, admissions: readonly Admission[], now: number): void {
  admissions.forEach((admission) => { finishAdmission(memory, admission) })
  admissions.forEach((admission) => { logAdmission(ports.log, admission, now) })
}
