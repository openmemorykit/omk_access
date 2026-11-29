import { createOperationLimiter, printable } from '@openmemorykit/core/shared'
import type { Clock, Translate } from '../application/ports'
import type { ServerCapacity } from '../application/queue/ports'

const MAX_CLIENTS_CONVAR = 'sv_maxclients'
const FIVEM_DEFAULT_MAX_CLIENTS = 48
const ENDPOINT_FAILURE = 'endpoint'

export interface CapacityLines {
  readonly print: (line: string) => void
  readonly translate: Translate
  readonly clock: Clock
}

function hasEndpoint(source: number): boolean {
  const endpoint: unknown = GetPlayerEndpoint(String(source))
  return typeof endpoint === 'string' && endpoint.length > 0
}

export function createServerCapacity({ print, translate, clock }: CapacityLines): ServerCapacity {
  const allowsLine = createOperationLimiter(clock)
  return {
    maxClients: () => GetConvarInt(MAX_CLIENTS_CONVAR, FIVEM_DEFAULT_MAX_CLIENTS),
    presentPlayers: () => GetNumPlayerIndices(),
    stillConnecting(source) {
      try {
        return hasEndpoint(source)
      } catch (error) {
        if (allowsLine(ENDPOINT_FAILURE)) print(printable(translate('gate.endpointFailed', { source, error: String(error) })))
        return true
      }
    },
  }
}
