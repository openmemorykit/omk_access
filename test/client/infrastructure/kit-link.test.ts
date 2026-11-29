import { KIT_READY_EVENT, KIT_RESOURCE } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { createKitReadySource, isKitMissing, ResourceState, type KitNatives } from '../../../src/client/infrastructure/kit-link'

function natives(state: string, invoker: unknown = KIT_RESOURCE): { natives: KitNatives, fire(): void, listened: string[] } {
  const handlers: (() => void)[] = []
  const listened: string[] = []
  return {
    natives: {
      resourceState: (name) => (name === KIT_RESOURCE ? state : 'started'),
      invokingResource: () => invoker,
      listen: (event, handler) => {
        listened.push(event)
        handlers.push(handler)
      },
    },
    fire: () => handlers.forEach((handler) => handler()),
    listened,
  }
}

describe('the link with the kit', () => {
  it('knows the kit is missing only when the engine says the resource is missing', () => {
    expect(ResourceState.Missing).toBe('missing')
    expect(isKitMissing(natives('missing').natives)).toBe(true)
    expect(isKitMissing(natives('stopped').natives)).toBe(false)
    expect(isKitMissing(natives('started').natives)).toBe(false)
  })

  it('listens for the ready event of the kit and tells the listener when the kit itself triggers it', () => {
    const stub = natives('started')
    let told = 0
    createKitReadySource(stub.natives).onReady(() => void (told += 1))
    expect(stub.listened).toEqual([KIT_READY_EVENT])
    stub.fire()
    expect(told).toBe(1)
  })

  it.each([['another resource', 'omk_other'], ['the engine', ''], ['nobody', null]])('ignores a ready event triggered by %s', (_name, invoker) => {
    const stub = natives('started', invoker)
    let told = 0
    createKitReadySource(stub.natives).onReady(() => void (told += 1))
    stub.fire()
    expect(told).toBe(0)
  })
})
