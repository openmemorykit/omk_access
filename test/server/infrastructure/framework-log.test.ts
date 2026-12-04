import { ONE_LINE_PER_OPERATION_INTERVAL_MS } from '@openmemorykit/core/shared'
import { describe, expect, it } from 'vitest'
import { createFrameworkLog } from '../../../src/server/infrastructure/console-log'
import { FRAMEWORK_LOOKUP_TIMEOUT_TEXT } from '../../../src/server/infrastructure/esx-bridge'
import { FrameworkConvar } from '../../../src/server/infrastructure/framework-config'
import { Locale } from '../../../src/server/infrastructure/locale'
import { createTranslate } from '../../../src/server/infrastructure/translate'
import { ManualClock } from '../../support/fake-ports'

function frameworkLogging(): { log: ReturnType<typeof createFrameworkLog>, lines: string[], clock: ManualClock } {
  const lines: string[] = []
  const clock = new ManualClock()
  return { log: createFrameworkLog((line) => { lines.push(line) }, createTranslate(Locale.English), clock), lines, clock }
}

describe('framework log', () => {
  it('writes a line for each configuration warning, neutralised', () => {
    const { log, lines } = frameworkLogging()
    log.unknownFramework('qbcore^1\n')
    log.invalidGroup(FrameworkConvar.AdminGroups, 'Bad-Name')
    log.unknownLevel('donor:gold')
    log.invalidIdentifierForm('steam')
    log.invalidValue(FrameworkConvar.EsxCharacters, '9')
    expect(lines).toEqual([
      'The convar omk_access_framework has an unknown value: qbcore^ 1 . No framework bridge is used (none).',
      'The convar omk_access_admin_groups holds an invalid group, ignored: Bad-Name',
      'The pair donor:gold of omk_access_group_levels names a level missing from omk_access_priorities, ignored.',
      'The convar omk_access_esx_identifier has an unknown value: steam. The form license is used.',
      'Convar omk_access_esx_characters has an invalid value, default used: 9',
    ])
  })

  it('writes one lookup failure line per minute at most', () => {
    const { log, lines, clock } = frameworkLogging()
    log.lookupFailed(FRAMEWORK_LOOKUP_TIMEOUT_TEXT)
    log.lookupFailed(new Error('Table users does not exist'))
    expect(lines).toEqual([`Could not read the framework group of a connecting player: ${FRAMEWORK_LOOKUP_TIMEOUT_TEXT}. The player gets no group level.`])
    clock.advance(ONE_LINE_PER_OPERATION_INTERVAL_MS)
    log.lookupFailed(new Error('Table users does not exist'))
    expect(lines[1]).toBe('Could not read the framework group of a connecting player: Table users does not exist. The player gets no group level.')
  })

  it('writes one line per minute at most when es_extended cannot give the group of a player (t9 Minor 3)', () => {
    const { log, lines, clock } = frameworkLogging()
    log.groupReadFailed(new Error('No such export RunStaticPlayerMethod in resource es_extended'))
    log.groupReadFailed(new Error('No such export RunStaticPlayerMethod in resource es_extended'))
    log.lookupFailed(FRAMEWORK_LOOKUP_TIMEOUT_TEXT)
    expect(lines).toEqual([
      'Could not ask es_extended for the group of a player in game: No such export RunStaticPlayerMethod in resource es_extended. Rights through a group are refused until it answers.',
      `Could not read the framework group of a connecting player: ${FRAMEWORK_LOOKUP_TIMEOUT_TEXT}. The player gets no group level.`,
    ])
    clock.advance(ONE_LINE_PER_OPERATION_INTERVAL_MS)
    log.groupReadFailed('again')
    expect(lines).toHaveLength(3)
  })
})
