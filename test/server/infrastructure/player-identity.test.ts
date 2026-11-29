import { installNatives, type NativeRecorder } from '@openmemorykit/core/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { createPlayerIdentity, displayablePlayerName } from '../../../src/server/infrastructure/player-identity'
import { PLAYER_NAME_MAX_LENGTH } from '../../../src/shared'
import { DISCORD_IDENTIFIER, LICENSE_IDENTIFIER, OTHER_LICENSE } from '../../support/fake-ports'

const FIRST_SOURCE = 3
const SECOND_SOURCE = 9
const HOSTILE_NAME = `^1Bad\nName‮${'x'.repeat(300)}`

let natives: NativeRecorder | null = null

interface FakePlayers {
  readonly identifiers: ReadonlyMap<number, readonly string[]>
  readonly names?: ReadonlyMap<number, unknown>
  readonly failingSources?: ReadonlySet<number>
}

function installPlayers(players: FakePlayers): void {
  const sources = [...players.identifiers.keys()]
  const identifiersOf = (target: string): readonly string[] => {
    if (players.failingSources?.has(Number(target)) === true) throw new Error('player gone')
    return players.identifiers.get(Number(target)) ?? []
  }
  natives = installNatives({
    GetNumPlayerIdentifiers: (target: string) => identifiersOf(target).length,
    GetPlayerIdentifier: (target: string, index: number) => identifiersOf(target)[index],
    GetNumPlayerIndices: () => sources.length,
    GetPlayerFromIndex: (index: number) => String(sources[index]),
    GetPlayerName: (target: string) => players.names?.get(Number(target)) ?? null,
  })
}

afterEach(() => natives?.restore())

describe('player identity', () => {
  it('reads the identifiers of a source through the player directory of core', () => {
    installPlayers({ identifiers: new Map([[FIRST_SOURCE, [LICENSE_IDENTIFIER, DISCORD_IDENTIFIER]]]) })
    expect(createPlayerIdentity().identifiersOf(FIRST_SOURCE)).toEqual([LICENSE_IDENTIFIER, DISCORD_IDENTIFIER])
    expect(natives?.callsOf('GetNumPlayerIdentifiers')[0]).toEqual([String(FIRST_SOURCE)])
  })

  it('gives no identifier when the natives throw (B5)', () => {
    installPlayers({ identifiers: new Map([[FIRST_SOURCE, [LICENSE_IDENTIFIER]]]), failingSources: new Set([FIRST_SOURCE]) })
    expect(createPlayerIdentity().identifiersOf(FIRST_SOURCE)).toEqual([])
  })

  it('neutralises a hostile name, then cuts it to the player name limit', () => {
    installPlayers({ identifiers: new Map(), names: new Map([[FIRST_SOURCE, HOSTILE_NAME]]) })
    const name = createPlayerIdentity().nameOf(FIRST_SOURCE)
    expect(name).toBe('^ 1Bad Name xxxxxxxxxxxx')
    expect(name).toHaveLength(PLAYER_NAME_MAX_LENGTH)
  })

  it('never keeps half of a surrogate pair at the cut', () => {
    installPlayers({ identifiers: new Map(), names: new Map([[FIRST_SOURCE, `${'a'.repeat(PLAYER_NAME_MAX_LENGTH - 1)}😀`]]) })
    expect(createPlayerIdentity().nameOf(FIRST_SOURCE)).toBe('a'.repeat(PLAYER_NAME_MAX_LENGTH - 1))
  })

  it('gives an empty name for a missing name or a native that throws (B5)', () => {
    installPlayers({ identifiers: new Map() })
    expect(createPlayerIdentity().nameOf(FIRST_SOURCE)).toBe('')
    natives?.restore()
    natives = installNatives({ GetPlayerName: () => { throw new Error('player gone') } })
    expect(createPlayerIdentity().nameOf(FIRST_SOURCE)).toBe('')
  })

  it('gathers the identifiers of every connected player', () => {
    installPlayers({ identifiers: new Map([[FIRST_SOURCE, [LICENSE_IDENTIFIER, DISCORD_IDENTIFIER]], [SECOND_SOURCE, [OTHER_LICENSE]]]) })
    expect(createPlayerIdentity().connectedIdentifiers()).toEqual(new Set([LICENSE_IDENTIFIER, DISCORD_IDENTIFIER, OTHER_LICENSE]))
  })

  it('keeps the other players when the identifiers of one cannot be read', () => {
    installPlayers({ identifiers: new Map([[FIRST_SOURCE, [LICENSE_IDENTIFIER]], [SECOND_SOURCE, [OTHER_LICENSE]]]), failingSources: new Set([FIRST_SOURCE]) })
    expect(createPlayerIdentity().connectedIdentifiers()).toEqual(new Set([OTHER_LICENSE]))
  })

  it('sees nobody online when the list of players cannot be read', () => {
    natives = installNatives({ GetNumPlayerIndices: () => { throw new Error('not ready') } })
    expect(createPlayerIdentity().connectedIdentifiers()).toEqual(new Set())
  })
})

describe('displayable player name', () => {
  it('neutralises and cuts any text, and gives an empty name for anything else', () => {
    expect(displayablePlayerName(HOSTILE_NAME)).toBe('^ 1Bad Name xxxxxxxxxxxx')
    expect(displayablePlayerName('Alex')).toBe('Alex')
    expect(displayablePlayerName(undefined)).toBe('')
    expect(displayablePlayerName(42)).toBe('')
  })
})
