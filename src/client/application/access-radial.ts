import { CallStatus } from '@openmemorykit/ui/contract'
import { buildAccessRadial } from '../domain/access-radial'
import { AccessRadial } from '../../shared'
import type { ClientLog, AccessUi, Translate } from './ports'

export interface RadialDestinations {
  readonly whitelist: () => Promise<unknown>
  readonly priorities: () => Promise<unknown>
  readonly queue: () => Promise<unknown>
}

export interface AccessRadialParts {
  readonly ui: Pick<AccessUi, 'addRadialEntry' | 'removeRadialEntry'>
  readonly translate: Translate
  readonly log: ClientLog
  readonly destinations: RadialDestinations
}

export class AccessRadialEntry {
  private added = false
  private readonly destinationOf: ReadonlyMap<string, () => Promise<unknown>>

  constructor(private readonly parts: AccessRadialParts) {
    const { destinations } = parts
    this.destinationOf = new Map([
      [AccessRadial.Whitelist, destinations.whitelist],
      [AccessRadial.Priorities, destinations.priorities],
      [AccessRadial.Queue, destinations.queue],
    ])
  }

  add(): boolean {
    if (this.added) return true
    const { ui, translate, log } = this.parts
    const result = ui.addRadialEntry(buildAccessRadial(translate), (childId) => this.open(childId))
    this.added = result.status === CallStatus.Done
    if (result.status === CallStatus.Refused) log.warn(`radial entry refused: ${result.errors.map((error) => error.code).join(', ')}`)
    return this.added
  }

  remove(): void {
    if (!this.added) return
    this.parts.ui.removeRadialEntry(AccessRadial.Main)
    this.added = false
  }

  private open(childId: string | undefined): void {
    const destination = childId === undefined ? undefined : this.destinationOf.get(childId)
    if (destination !== undefined) void destination()
  }
}
