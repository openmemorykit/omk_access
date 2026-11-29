import { decideAdmission } from '../domain/admission'
import { AdmissionKind, type AdmissionDecision } from '../domain/admission-decision'
import { noteRefusal } from '../domain/refusal-lines'
import type { AccessContext } from './access-memory'

type Refusal = Extract<AdmissionDecision, { kind: typeof AdmissionKind.Refused }>

function logRefusal(context: AccessContext, decision: Refusal, playerName: string, now: number): void {
  const { log } = context.ports
  const note = noteRefusal(context.memory.lines(), decision.shownIdentifier, now)
  context.memory.replaceLines(note.lines)
  note.closed.forEach((repeated) => log.repeatedRefusals(repeated.shownIdentifier, repeated.count))
  if (note.print) log.decision(decision, playerName)
}

function rememberRefusal(context: AccessContext, decision: Refusal, playerName: string, now: number): void {
  logRefusal(context, decision, playerName, now)
  if (decision.shownIdentifier !== null) context.memory.refusals.record(decision.shownIdentifier, playerName, now)
}

export function checkConnection(context: AccessContext, source: number, playerName: string): AdmissionDecision {
  const { identity, control, config, clock, log } = context.ports
  const decision = decideAdmission({
    identifiers: identity.identifiersOf(source),
    bypass: control.canBypass(source),
    state: context.memory.current(),
    accepted: config.acceptedKinds(),
  })
  context.memory.rememberDecision(decision)
  if (decision.kind === AdmissionKind.Refused) rememberRefusal(context, decision, playerName, clock.now())
  else log.decision(decision, playerName)
  return decision
}
