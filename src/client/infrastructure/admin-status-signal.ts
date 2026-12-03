import type { ClientEvents } from '@openmemorykit/core/shared'
import type { AdminStatusStaleSource } from '../application/administration-start'
import { AccessEvent, type ACCESS_EVENT_SCHEMAS } from '../../shared'

export function createAdminStatusStaleSource(events: Pick<ClientEvents<typeof ACCESS_EVENT_SCHEMAS>, 'onFromServer'>): AdminStatusStaleSource {
  return {
    onStale: (listener) => {
      events.onFromServer(AccessEvent.AdminStatusStale, () => listener())
    },
  }
}
