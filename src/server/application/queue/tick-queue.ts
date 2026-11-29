import { tick, type QueueTick } from '../../domain/queue/tick'
import { finishAdmission, logAdmission, recheckAdmission } from './admit-from-queue'
import { currentRoom } from './current-room'
import { callDeferral } from './deferral-calls'
import type { QueueContext } from './queue-memory'
import { positionText } from './queue-texts'

function updatePositions(context: QueueContext, outcome: QueueTick): void {
  const { ports, memory } = context
  const extra = ports.config.extraMessage()
  outcome.state.waiting.forEach((player) => {
    const place = outcome.positions.get(player.source)
    if (place === undefined) return
    const text = positionText(ports.translate, player.levelName, place, extra)
    const deferral = memory.heldDeferral(player.source)
    if (deferral === undefined || !callDeferral(() => deferral.update(text))) memory.forgetSource(player.source)
  })
}

export function tickQueue(context: QueueContext): void {
  const { ports, memory } = context
  if (!memory.enabled) return
  const now = ports.clock.now()
  const before = memory.state
  const stillConnecting = (source: number): boolean => ports.capacity.stillConnecting(source)
  const outcome = tick(before, currentRoom(ports, before, now), stillConnecting, now, ports.config.reconnectGraceMs())
  const admissions = before.waiting
    .filter((player) => outcome.admit.includes(player.source))
    .map((player) => recheckAdmission(ports.recheck, player))
  memory.replaceState(outcome.state)
  outcome.removed.forEach((source) => memory.takeDeferral(source))
  admissions.forEach((admission) => { finishAdmission(memory, admission) })
  admissions.forEach((admission) => { logAdmission(ports.log, admission, now) })
  updatePositions(context, outcome)
}
