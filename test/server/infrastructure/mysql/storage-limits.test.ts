import { describe, expect, it } from 'vitest'
import { CONSOLE_AUTHOR, authorOf } from '../../../../src/server/application/actor-name'
import { ActorKind } from '../../../../src/server/application/ports'
import { truncatedPlayerName } from '../../../../src/server/domain/player-name'
import { displayablePlayerName } from '../../../../src/server/infrastructure/player-identity'
import { ADDED_BY_MAX_LENGTH, PRIORITY_NAME_MAX_LENGTH, PRIORITY_NAME_PATTERN } from '../../../../src/shared/limits'

const codePoints = (text: string): number => [...text].length

describe('column bounds of the MySQL storage', () => {
  it('fits the longest author that actor-name can form: a truncated player name or the console', () => {
    const longest = authorOf({ kind: ActorKind.Player, source: 1, name: displayablePlayerName('Z'.repeat(200)) })
    expect(codePoints(longest)).toBe(ADDED_BY_MAX_LENGTH)
    expect(codePoints(truncatedPlayerName('😀'.repeat(40)))).toBeLessThanOrEqual(ADDED_BY_MAX_LENGTH)
    expect(codePoints(authorOf({ kind: ActorKind.Console }))).toBeLessThanOrEqual(ADDED_BY_MAX_LENGTH)
    expect(CONSOLE_AUTHOR.length).toBeLessThan(ADDED_BY_MAX_LENGTH)
  })

  it('takes the level column length from the level name pattern', () => {
    expect(PRIORITY_NAME_PATTERN.test('a'.repeat(PRIORITY_NAME_MAX_LENGTH))).toBe(true)
    expect(PRIORITY_NAME_PATTERN.test('a'.repeat(PRIORITY_NAME_MAX_LENGTH + 1))).toBe(false)
  })
})
