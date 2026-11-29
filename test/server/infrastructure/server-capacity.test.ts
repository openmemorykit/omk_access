import { createManualClock, installNatives, type NativeRecorder } from '@openmemorykit/core/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { createServerCapacity } from '../../../src/server/infrastructure/server-capacity'
import { decodeText, echoTranslate } from '../../support/fake-fivem-connection'

const TEMPORARY_SOURCE = 65_537
const ONE_MINUTE_MS = 60_000
const MAX_CLIENTS_CONVAR = 'sv_maxclients'

let natives: NativeRecorder | null = null

afterEach(() => natives?.restore())

function capacityWith(implementations: Parameters<typeof installNatives>[0]): { capacity: ReturnType<typeof createServerCapacity>, lines: string[], clock: ReturnType<typeof createManualClock> } {
  natives = installNatives(implementations)
  const lines: string[] = []
  const clock = createManualClock()
  return { capacity: createServerCapacity({ print: (line) => lines.push(line), translate: echoTranslate, clock }), lines, clock }
}

describe('server capacity', () => {
  it('reads sv_maxclients and the number of present players', () => {
    const { capacity } = capacityWith({ GetConvarInt: (name: string, fallback: number) => (name === MAX_CLIENTS_CONVAR ? 64 : fallback), GetNumPlayerIndices: () => 12 })
    expect(capacity.maxClients()).toBe(64)
    expect(capacity.presentPlayers()).toBe(12)
  })

  it('takes FiveM default when sv_maxclients is not set', () => {
    const { capacity } = capacityWith({ GetConvarInt: (_name: string, fallback: number) => fallback })
    expect(capacity.maxClients()).toBe(48)
  })

  it('sees a source still connecting while it has an endpoint', () => {
    const { capacity } = capacityWith({ GetPlayerEndpoint: (target: string) => (target === String(TEMPORARY_SOURCE) ? 'connected-endpoint' : '') })
    expect(capacity.stillConnecting(TEMPORARY_SOURCE)).toBe(true)
    expect(natives?.callsOf('GetPlayerEndpoint')[0]).toEqual([String(TEMPORARY_SOURCE)])
  })

  it.each([[''], [null], [undefined]])('sees a source gone when its endpoint is %j', (endpoint) => {
    const { capacity } = capacityWith({ GetPlayerEndpoint: () => endpoint })
    expect(capacity.stillConnecting(TEMPORARY_SOURCE)).toBe(false)
  })

  it('keeps a source whose endpoint cannot be read, with one line per minute (B5)', () => {
    const { capacity, lines, clock } = capacityWith({ GetPlayerEndpoint: () => { throw new Error('^1boom\n') } })
    expect(capacity.stillConnecting(TEMPORARY_SOURCE)).toBe(true)
    expect(capacity.stillConnecting(TEMPORARY_SOURCE)).toBe(true)
    expect(lines).toHaveLength(1)
    expect(decodeText(lines[0])).toEqual({ key: 'gate.endpointFailed', params: { source: TEMPORARY_SOURCE, error: 'Error: ^ 1boom\n' } })
    clock.advance(ONE_MINUTE_MS)
    capacity.stillConnecting(TEMPORARY_SOURCE)
    expect(lines).toHaveLength(2)
  })
})
