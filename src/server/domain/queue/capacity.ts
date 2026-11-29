import { QUEUE_SLOTS_MAX } from '../../../shared'

function isValidSlots(slots: number): boolean {
  return Number.isInteger(slots) && slots >= 1 && slots <= QUEUE_SLOTS_MAX
}

export function capacityOf(maxClients: number, slots: number | null): number {
  if (slots === null || !isValidSlots(slots)) return maxClients
  return Math.min(maxClients, slots)
}
