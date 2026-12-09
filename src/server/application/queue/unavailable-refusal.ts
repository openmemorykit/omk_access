import { AdmissionKind, type AdmissionDecision } from '../../domain/admission-decision'
import type { QueuePorts } from './ports'

const UNAVAILABLE: AdmissionDecision = { kind: AdmissionKind.Unavailable }

export function unavailableRefusal(ports: QueuePorts): string {
  return ports.recheck.refusalText(UNAVAILABLE)
}
