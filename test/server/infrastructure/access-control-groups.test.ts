import { installNatives, type NativeRecorder } from '@openmemorykit/core/testing'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AccessAce, createAccessControl } from '../../../src/server/infrastructure/access-control'

const ADMIN_SOURCE = 4
const GROUP_SOURCE = 5

let natives: NativeRecorder
let asked: number[]

beforeEach(() => {
  natives = installNatives({ IsPlayerAceAllowed: (target: string, ace: string) => Number(target) === ADMIN_SOURCE && ace === AccessAce.Admin })
  asked = []
})

afterEach(() => natives.restore())

function inAdministratorGroup(source: number): boolean {
  asked.push(source)
  return source === GROUP_SOURCE
}

describe('access control with administrator groups', () => {
  it('lets a player of an administrator group administer without the ACE', () => {
    const control = createAccessControl(inAdministratorGroup)
    expect(control.canAdminister(GROUP_SOURCE)).toBe(true)
    expect(control.canAdminister(GROUP_SOURCE + 1)).toBe(false)
  })

  it('never lets a group bypass the whitelist', () => {
    const control = createAccessControl(inAdministratorGroup)
    expect(control.canBypass(GROUP_SOURCE)).toBe(false)
    expect(asked).toEqual([])
  })

  it('does not ask the group of a player who has the ACE', () => {
    const control = createAccessControl(inAdministratorGroup)
    expect(control.canAdminister(ADMIN_SOURCE)).toBe(true)
    expect(asked).toEqual([])
  })

  it('fails closed when reading the group throws', () => {
    const control = createAccessControl(() => { throw new Error('bridge down') })
    expect(control.canAdminister(GROUP_SOURCE)).toBe(false)
  })

  it('knows no group without a bridge', () => {
    expect(createAccessControl().canAdminister(GROUP_SOURCE)).toBe(false)
  })
})
