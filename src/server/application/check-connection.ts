import { decideAdmission } from '../domain/admission'
import { AdmissionKind, type AdmissionDecision } from '../domain/admission-decision'
import type { AccessContext } from './access-memory'
import { closeDecisionLines, decisionLinePrinted } from './decision-lines'

function logDecision(context: AccessContext, decision: AdmissionDecision, playerName: string, now: number): void {
  closeDecisionLines(context, now)
  if (decisionLinePrinted(context, decision, now)) context.ports.log.decision(decision, playerName)
}

export function checkConnection(context: AccessContext, source: number, playerName: string): AdmissionDecision {
  const { identity, control, config, clock } = context.ports
  const decision = decideAdmission({
    identifiers: identity.identifiersOf(source),
    bypass: control.canBypass(source),
    state: context.memory.current(),
    accepted: config.acceptedKinds(),
  })
  const now = clock.now()
  logDecision(context, decision, playerName, now)
  context.memory.rememberDecision(decision)
  if (decision.kind === AdmissionKind.Refused && decision.shownIdentifier !== null) context.memory.recordRefusal(decision.shownIdentifier, playerName, now)
  return decision
}
