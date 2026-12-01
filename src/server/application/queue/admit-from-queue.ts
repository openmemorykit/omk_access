import { AdmissionKind, type AdmissionDecision } from '../../domain/admission-decision'
import type { WaitingPlayer } from '../../domain/queue/queue-state'
import { callDeferral, finishDeferral } from './deferral-calls'
import type { AdmissionRecheck, QueueLog } from './ports'
import type { QueueMemory } from './queue-memory'

export interface Admission {
  readonly player: WaitingPlayer
  readonly refusal: string | null
}

const ENTRY_DECISIONS: readonly AdmissionKind[] = [AdmissionKind.Open, AdmissionKind.Admitted, AdmissionKind.Bypassed]

function recheckSafely(recheck: AdmissionRecheck, source: number): AdmissionDecision {
  try {
    return recheck.recheck(source)
  } catch {
    return { kind: AdmissionKind.Unavailable }
  }
}

export function recheckAdmission(recheck: AdmissionRecheck, player: WaitingPlayer): Admission {
  const decision = recheckSafely(recheck, player.source)
  if (ENTRY_DECISIONS.includes(decision.kind)) return { player, refusal: null }
  return { player, refusal: recheck.refusalText(decision) }
}

export function finishAdmission(memory: QueueMemory, { player, refusal }: Admission): void {
  const deferral = memory.takeDeferral(player.source)
  if (refusal === null) {
    if (deferral !== undefined && !callDeferral(() => deferral.done())) memory.forgetSource(player.source)
    return
  }
  memory.forgetSource(player.source)
  finishDeferral(deferral, refusal)
}

export function logAdmission(log: QueueLog, { player, refusal }: Admission, now: number): void {
  if (refusal === null) log.admitted(player.playerName, now - player.joinedAt)
  else log.refusedAtAdmission(player.playerName)
}
