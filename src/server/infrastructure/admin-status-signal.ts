import { ALL_PLAYERS, createServerEvents, isPlayerSource, type RejectionHandler, type ServerEventTransport } from '@openmemorykit/core/shared'
import { ACCESS_EVENT_SCHEMAS, AccessEvent } from '../../shared'
import type { Clock, PlayerIdentity } from '../application/ports'
import { ChannelEvent } from './request-channel'

export const FrameworkPlayerEvent = { CharacterLoaded: 'esx:playerLoaded', GroupChanged: 'esx:setGroup' } as const

export interface AdminStatusSignalParts {
  readonly transport: ServerEventTransport
  readonly identity: Pick<PlayerIdentity, 'identifiersOf'>
  readonly clock: Clock
}

export const SIGNAL_INTERVAL_MS = 1000
const NO_PAYLOAD = null
const SENT_ONLY_SO_NEVER_REJECTED: RejectionHandler = () => undefined

interface SignalLimiter {
  allows(source: number): boolean
  forget(source: number): void
}

function createSignalLimiter(clock: Clock): SignalLimiter {
  const lastSignalAt = new Map<number, number>()
  return {
    allows(source) {
      const now = clock.now()
      const last = lastSignalAt.get(source)
      if (last !== undefined && now - last < SIGNAL_INTERVAL_MS) return false
      lastSignalAt.set(source, now)
      return true
    },
    forget: (source) => {
      lastSignalAt.delete(source)
    },
  }
}

function isConnectedPlayer(identity: AdminStatusSignalParts['identity'], playerId: unknown): playerId is number {
  return isPlayerSource(playerId) && identity.identifiersOf(playerId).length > 0
}

export function startAdminStatusSignals({ transport, identity, clock }: AdminStatusSignalParts): void {
  const events = createServerEvents(ACCESS_EVENT_SCHEMAS, transport, SENT_ONLY_SO_NEVER_REJECTED)
  const limiter = createSignalLimiter(clock)
  const signalPlayer = (playerId: unknown): void => {
    if (!isConnectedPlayer(identity, playerId) || !limiter.allows(playerId)) return
    events.emitToClient(playerId, AccessEvent.AdminStatusStale, NO_PAYLOAD)
  }
  Object.values(FrameworkPlayerEvent).forEach((event) => on(event, signalPlayer))
  on(ChannelEvent.PlayerDropped, () => limiter.forget(Number(source)))
  events.emitToClient(ALL_PLAYERS, AccessEvent.AdminStatusStale, NO_PAYLOAD)
}
