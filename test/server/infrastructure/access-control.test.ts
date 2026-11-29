import { installNatives, type NativeRecorder } from '@openmemorykit/core/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { AccessAce, createAccessControl } from '../../../src/server/infrastructure/access-control'

const ADMIN_SOURCE = 4
const BYPASS_SOURCE = 5
const PLAYER_SOURCE = 6

let natives: NativeRecorder | null = null

function grant(granted: ReadonlyMap<number, readonly string[]>): void {
  natives = installNatives({
    IsPlayerAceAllowed: (target: string, ace: string) => granted.get(Number(target))?.includes(ace) ?? false,
  })
}

afterEach(() => natives?.restore())

describe('access control', () => {
  it('names the two ACE of the resource', () => {
    expect(AccessAce).toEqual({ Admin: 'omk_access.admin', Bypass: 'omk_access.bypass' })
  })

  it('asks IsPlayerAceAllowed with the source as a string', () => {
    grant(new Map([[ADMIN_SOURCE, [AccessAce.Admin]], [BYPASS_SOURCE, [AccessAce.Bypass]]]))
    const control = createAccessControl()
    expect(control.canAdminister(ADMIN_SOURCE)).toBe(true)
    expect(control.canBypass(ADMIN_SOURCE)).toBe(false)
    expect(control.canBypass(BYPASS_SOURCE)).toBe(true)
    expect(control.canAdminister(BYPASS_SOURCE)).toBe(false)
    expect(control.canAdminister(PLAYER_SOURCE)).toBe(false)
    expect(natives?.callsOf('IsPlayerAceAllowed')[0]).toEqual([String(ADMIN_SOURCE), AccessAce.Admin])
  })

  it('fails closed when the native throws (B5)', () => {
    natives = installNatives({ IsPlayerAceAllowed: () => { throw new Error('no such player') } })
    const control = createAccessControl()
    expect(control.canAdminister(ADMIN_SOURCE)).toBe(false)
    expect(control.canBypass(BYPASS_SOURCE)).toBe(false)
  })

  it('reads a numeric answer of the native as a boolean', () => {
    natives = installNatives({ IsPlayerAceAllowed: (_target: string, ace: string) => (ace === AccessAce.Admin ? 1 : 0) })
    const control = createAccessControl()
    expect(control.canAdminister(ADMIN_SOURCE)).toBe(true)
    expect(control.canBypass(ADMIN_SOURCE)).toBe(false)
  })
})
