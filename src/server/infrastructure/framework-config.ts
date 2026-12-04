import { convarChoice, convarInteger, type ConvarSource, type ValueOf } from '@openmemorykit/core/shared'
import type { PriorityLevel } from '../../shared/access-types'
import { isGroupName, parseAdministratorGroupNames } from '../domain/group-names'
import { createPolledWarningMemory, readPolled, readPolledReporting, type PolledWarningMemory } from './config'
import { EsxIdentifierForm } from './esx-bridge'
import { readLevelPairs } from './level-pairs-config'

export const FrameworkConvar = {
  Framework: 'omk_access_framework',
  AdminGroups: 'omk_access_admin_groups',
  GroupLevels: 'omk_access_group_levels',
  EsxIdentifier: 'omk_access_esx_identifier',
  EsxCharacters: 'omk_access_esx_characters',
} as const

export const FrameworkKind = { None: 'none', Esx: 'esx' } as const
export type FrameworkKind = ValueOf<typeof FrameworkKind>

export const DEFAULT_ADMIN_GROUPS = 'admin owner'
export const ESX_CHARACTERS_MIN = 1
export const ESX_CHARACTERS_MAX = 8
export const ESX_CHARACTERS_DEFAULT = 4

export interface FrameworkWarnings {
  unknownFramework(raw: string): void
  invalidGroup(convar: string, entry: string): void
  unknownLevel(pair: string): void
  invalidIdentifierForm(raw: string): void
  invalidValue(name: string, raw: string): void
}

export interface FrameworkConfig {
  kind(): FrameworkKind
  adminGroups(): readonly string[]
  levelOfGroup(): ReadonlyMap<string, string>
  identifierForm(): EsxIdentifierForm
  characterSlots(): number
}

interface Reading {
  readonly source: ConvarSource
  readonly memory: PolledWarningMemory
  readonly warnings: FrameworkWarnings
}

function noteWarnings(reading: Reading, name: string, warnedValue: string | null, report: () => void): void {
  if (warnedValue === null) reading.memory.forget(name)
  else reading.memory.reportOncePerValue(name, warnedValue, report)
}

function readChoice<Value extends string>(reading: Reading, name: string, vocabulary: Readonly<Record<string, Value>>, fallback: Value, warn: (raw: string) => void): Value {
  return readPolledReporting(reading, name, convarChoice(vocabulary), fallback, warn)
}

function readAdminGroups(reading: Reading): readonly string[] {
  const name = FrameworkConvar.AdminGroups
  const raw = reading.source.read(name) ?? DEFAULT_ADMIN_GROUPS
  const { groups, rejected } = parseAdministratorGroupNames(raw)
  noteWarnings(reading, name, rejected.length === 0 ? null : raw, () => { rejected.forEach((group) => { reading.warnings.invalidGroup(name, group) }) })
  return groups
}

function readLevelOfGroup(reading: Reading, known: readonly PriorityLevel[]): ReadonlyMap<string, string> {
  const name = FrameworkConvar.GroupLevels
  return readLevelPairs(reading, name, known, isGroupName, {
    invalid: (pair) => { reading.warnings.invalidGroup(name, pair) },
    unknownLevel: (pair) => { reading.warnings.unknownLevel(pair) },
  })
}

function readCharacterSlots(reading: Reading): number {
  return readPolled(reading, FrameworkConvar.EsxCharacters, convarInteger(ESX_CHARACTERS_MIN, ESX_CHARACTERS_MAX), ESX_CHARACTERS_DEFAULT)
}

export function createFrameworkConfig(source: ConvarSource, levels: () => readonly PriorityLevel[], warnings: FrameworkWarnings): FrameworkConfig {
  const reading: Reading = { source, memory: createPolledWarningMemory(), warnings }
  return {
    kind: () => readChoice(reading, FrameworkConvar.Framework, FrameworkKind, FrameworkKind.None, (raw) => { warnings.unknownFramework(raw) }),
    adminGroups: () => readAdminGroups(reading),
    levelOfGroup: () => readLevelOfGroup(reading, levels()),
    identifierForm: () => readChoice(reading, FrameworkConvar.EsxIdentifier, EsxIdentifierForm, EsxIdentifierForm.License, (raw) => { warnings.invalidIdentifierForm(raw) }),
    characterSlots: () => readCharacterSlots(reading),
  }
}
