import type { AdmissionDecision } from '../domain/admission-decision'
import { AdmissionKind } from '../domain/admission-decision'
import { closeExpiredLines, noteLine, type LineKey } from '../domain/repeated-lines'
import { DecisionLines, type AccessContext } from './access-memory'

export function closeDecisionLines({ memory, ports }: AccessContext, now: number): void {
  const refused = closeExpiredLines(memory.linesOf(DecisionLines.Refused), now)
  memory.replaceLinesOf(DecisionLines.Refused, refused.lines)
  refused.closed.forEach((repeated) => { ports.log.repeatedRefusals(repeated.key, repeated.count) })
  const unavailable = closeExpiredLines(memory.linesOf(DecisionLines.Unavailable), now)
  memory.replaceLinesOf(DecisionLines.Unavailable, unavailable.lines)
  unavailable.closed.forEach((repeated) => { ports.log.repeatedUnavailable(repeated.count) })
}

function firstOfTheMinute({ memory }: AccessContext, kind: DecisionLines, key: LineKey, now: number): boolean {
  const note = noteLine(memory.linesOf(kind), key, now)
  memory.replaceLinesOf(kind, note.lines)
  return note.print
}

export function decisionLinePrinted(context: AccessContext, decision: AdmissionDecision, now: number): boolean {
  switch (decision.kind) {
    case AdmissionKind.Refused:
      return firstOfTheMinute(context, DecisionLines.Refused, decision.shownIdentifier, now)
    case AdmissionKind.Unavailable:
      return firstOfTheMinute(context, DecisionLines.Unavailable, null, now)
    default:
      return true
  }
}
