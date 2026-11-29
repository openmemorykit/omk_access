import { ADMITTING_HOLD_MS } from '../../../shared'
import type { QueueState } from './queue-state'

export function isAdmissionHeld(admittedAt: number, now: number): boolean {
  return now - admittedAt <= ADMITTING_HOLD_MS
}

export function heldAdmissions(state: QueueState, now: number): number {
  return [...state.admitting.values()].filter((admittedAt) => isAdmissionHeld(admittedAt, now)).length
}

export function occupiedPlaces(state: QueueState, presentPlayers: number, now: number): number {
  return presentPlayers + heldAdmissions(state, now)
}
