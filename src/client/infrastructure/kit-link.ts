import { KIT_READY_EVENT, KIT_RESOURCE } from '@openmemorykit/ui/contract'
import type { KitReadySource } from '../application/administration-start'

export const ResourceState = { Missing: 'missing' } as const

export interface KitNatives {
  resourceState(resource: string): string
  invokingResource(): unknown
  listen(event: string, handler: () => void): void
}

export function isKitMissing(natives: KitNatives): boolean {
  return natives.resourceState(KIT_RESOURCE) === ResourceState.Missing
}

export function createKitReadySource(natives: KitNatives): KitReadySource {
  return {
    onReady: (listener) =>
      natives.listen(KIT_READY_EVENT, () => {
        if (natives.invokingResource() === KIT_RESOURCE) listener()
      }),
  }
}
