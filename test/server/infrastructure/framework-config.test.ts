import { beforeEach, describe, expect, it } from 'vitest'
import { EsxIdentifierForm } from '../../../src/server/infrastructure/esx-bridge'
import { createFrameworkConfig, FrameworkConvar, FrameworkKind, type FrameworkConfig, type FrameworkWarnings } from '../../../src/server/infrastructure/framework-config'
import type { PriorityLevel } from '../../../src/shared'
import { createFakeConvars, type FakeConvars } from '../../support/fake-fivem-config'

const LEVELS: readonly PriorityLevel[] = [{ name: 'staff', weight: 100 }, { name: 'vip', weight: 50 }]

class RecordingFrameworkWarnings implements FrameworkWarnings {
  readonly lines: string[] = []
  unknownFramework(raw: string): void {
    this.lines.push(`framework ${raw}`)
  }
  invalidGroup(convar: string, entry: string): void {
    this.lines.push(`group ${convar} ${entry}`)
  }
  unknownLevel(pair: string): void {
    this.lines.push(`level ${pair}`)
  }
  invalidIdentifierForm(raw: string): void {
    this.lines.push(`form ${raw}`)
  }
  invalidValue(name: string, raw: string): void {
    this.lines.push(`invalid ${name} ${raw}`)
  }
}

let convars: FakeConvars
let warnings: RecordingFrameworkWarnings
let config: FrameworkConfig

beforeEach(() => {
  convars = createFakeConvars()
  warnings = new RecordingFrameworkWarnings()
  config = createFrameworkConfig(convars.source, () => LEVELS, warnings)
})

describe('omk_access_framework', () => {
  it('is none by default, and esx when written so', () => {
    expect(config.kind()).toBe(FrameworkKind.None)
    convars.set(FrameworkConvar.Framework, 'esx')
    expect(config.kind()).toBe(FrameworkKind.Esx)
    expect(warnings.lines).toEqual([])
  })

  it('falls back to none with one line for an unknown value', () => {
    convars.set(FrameworkConvar.Framework, 'qbcore')
    expect(config.kind()).toBe(FrameworkKind.None)
    expect(config.kind()).toBe(FrameworkKind.None)
    expect(warnings.lines).toEqual(['framework qbcore'])
  })
})

describe('omk_access_admin_groups', () => {
  it('is admin and owner by default', () => {
    expect(config.adminGroups()).toEqual(['admin', 'owner'])
  })

  it('ignores an invalid name with one line, at every read of the same value', () => {
    convars.set(FrameworkConvar.AdminGroups, 'admin Bad-Name owner')
    expect(config.adminGroups()).toEqual(['admin', 'owner'])
    expect(config.adminGroups()).toEqual(['admin', 'owner'])
    expect(warnings.lines).toEqual([`group ${FrameworkConvar.AdminGroups} Bad-Name`])
  })

  it('gives no group when every name is invalid', () => {
    convars.set(FrameworkConvar.AdminGroups, 'Admin')
    expect(config.adminGroups()).toEqual([])
  })
})

describe('omk_access_group_levels', () => {
  it('is empty by default', () => {
    expect(config.levelOfGroup()).toEqual(new Map())
  })

  it('links groups to existing levels, ignores an unknown level and a malformed pair with one line each', () => {
    convars.set(FrameworkConvar.GroupLevels, 'vip:vip donor:gold mod')
    expect(config.levelOfGroup()).toEqual(new Map([['vip', 'vip']]))
    expect(config.levelOfGroup()).toEqual(new Map([['vip', 'vip']]))
    expect(warnings.lines).toEqual([`group ${FrameworkConvar.GroupLevels} mod`, 'level donor:gold'])
  })
})

describe('the ESX identifier convars', () => {
  it('read the license form and 4 character slots by default', () => {
    expect(config.identifierForm()).toBe(EsxIdentifierForm.License)
    expect(config.characterSlots()).toBe(4)
  })

  it('read the char form and 1 to 8 character slots', () => {
    convars.set(FrameworkConvar.EsxIdentifier, 'char')
    convars.set(FrameworkConvar.EsxCharacters, '8')
    expect(config.identifierForm()).toBe(EsxIdentifierForm.Char)
    expect(config.characterSlots()).toBe(8)
    convars.set(FrameworkConvar.EsxCharacters, '1')
    expect(config.characterSlots()).toBe(1)
  })

  it('fall back to their default with one line for an invalid value', () => {
    convars.set(FrameworkConvar.EsxIdentifier, 'steam')
    convars.set(FrameworkConvar.EsxCharacters, '9')
    expect(config.identifierForm()).toBe(EsxIdentifierForm.License)
    expect(config.characterSlots()).toBe(4)
    expect(config.characterSlots()).toBe(4)
    convars.set(FrameworkConvar.EsxCharacters, '0')
    expect(config.characterSlots()).toBe(4)
    expect(warnings.lines).toEqual(['form steam', `invalid ${FrameworkConvar.EsxCharacters} 9`, `invalid ${FrameworkConvar.EsxCharacters} 0`])
  })
})
