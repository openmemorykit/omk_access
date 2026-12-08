import { ALL_PLAYERS, createServerEvents, isPlayerSource, type RejectionHandler, type ServerEventTransport } from '@openmemorykit/core/shared'
import { ACCESS_EVENT_SCHEMAS, AccessEvent } from '../../shared'
import type { Clock, ConvarChangeWatch, PlayerIdentity, Timer } from '../application/ports'
import { FivemEvent } from './fivem-events'
import { FrameworkConvar } from './framework-config'

export const FrameworkPlayerEvent = { CharacterLoaded: 'esx:playerLoaded', GroupChanged: 'esx:setGroup' } as const

export interface AdminStatusSignalParts {
  readonly transport: ServerEventTransport
  readonly identity: Pick<PlayerIdentity, 'identifiersOf'>
  readonly clock: Clock
  readonly timer: Timer
  readonly convarChanges: ConvarChangeWatch
  readonly onConvarWatchUnavailable: (error: unknown) => void
}

export const SIGNAL_INTERVAL_MS = 1000
const RIGHT_CONVARS: ReadonlySet<string> = new Set([FrameworkConvar.AdminGroups, FrameworkConvar.GroupLevels, FrameworkConvar.Framework])
const NO_PAYLOAD = null
const SENT_ONLY_SO_NEVER_REJECTED: RejectionHandler = () => undefined

interface SignalScheduler {
  signal(source: number): void
  forget(source: number): void
}

function createSignalScheduler({ clock, timer }: Pick<AdminStatusSignalParts, 'clock' | 'timer'>, send: (source: number) => void): SignalScheduler {
  const lastSentAt = new Map<number, number>()
  const cancelDeferred = new Map<number, () => void>()
  const dropDeferred = (source: number): void => {
    cancelDeferred.get(source)?.()
    cancelDeferred.delete(source)
  }
  const sendNow = (source: number): void => {
    dropDeferred(source)
    lastSentAt.set(source, clock.now())
    send(source)
  }
  return {
    signal(source) {
      const last = lastSentAt.get(source)
      const waited = last === undefined ? SIGNAL_INTERVAL_MS : clock.now() - last
      if (waited >= SIGNAL_INTERVAL_MS) sendNow(source)
      else if (!cancelDeferred.has(source)) cancelDeferred.set(source, timer.after(SIGNAL_INTERVAL_MS - waited, () => { sendNow(source) }))
    },
    forget(source) {
      dropDeferred(source)
      lastSentAt.delete(source)
    },
  }
}

function isConnectedPlayer(identity: AdminStatusSignalParts['identity'], playerId: unknown): playerId is number {
  return isPlayerSource(playerId) && identity.identifiersOf(playerId).length > 0
}

function watchRightConvars({ convarChanges, timer, onConvarWatchUnavailable }: Pick<AdminStatusSignalParts, 'convarChanges' | 'timer' | 'onConvarWatchUnavailable'>, signalEveryone: () => void): void {
  let cancelPending: (() => void) | null = null
  const signalOnceTheBatchEnds = (convar: string): void => {
    if (!RIGHT_CONVARS.has(convar) || cancelPending !== null) return
    cancelPending = timer.after(SIGNAL_INTERVAL_MS, () => {
      cancelPending = null
      signalEveryone()
    })
  }
  try {
    convarChanges.onChange(signalOnceTheBatchEnds)
  } catch (error) {
    onConvarWatchUnavailable(error)
  }
}

export function startAdminStatusSignals({ transport, identity, clock, timer, convarChanges, onConvarWatchUnavailable }: AdminStatusSignalParts): void {
  const events = createServerEvents(ACCESS_EVENT_SCHEMAS, transport, SENT_ONLY_SO_NEVER_REJECTED)
  const scheduler = createSignalScheduler({ clock, timer }, (playerId) => { events.emitToClient(playerId, AccessEvent.AdminStatusStale, NO_PAYLOAD) })
  const signalPlayer = (playerId: unknown): void => {
    if (isConnectedPlayer(identity, playerId)) scheduler.signal(playerId)
  }
  Object.values(FrameworkPlayerEvent).forEach((event) => on(event, signalPlayer))
  on(FivemEvent.PlayerDropped, () => { scheduler.forget(Number(source)) })
  const signalEveryone = (): void => { events.emitToClient(ALL_PLAYERS, AccessEvent.AdminStatusStale, NO_PAYLOAD) }
  signalEveryone()
  watchRightConvars({ convarChanges, timer, onConvarWatchUnavailable }, signalEveryone)
}
