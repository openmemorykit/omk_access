import { createPlayerDirectory, type PlayerDirectory } from '@openmemorykit/core/server'
import { printable } from '@openmemorykit/core/shared'
import type { PlayerIdentity } from '../application/ports'
import { truncatedPlayerName } from '../domain/player-name'

const NO_NAME = ''

export function displayablePlayerName(raw: unknown): string {
  return typeof raw === 'string' ? truncatedPlayerName(printable(raw)) : NO_NAME
}

function readSafely<Value>(read: () => Value, fallback: Value): Value {
  try {
    return read()
  } catch {
    return fallback
  }
}

export function createPlayerIdentity(directory: PlayerDirectory = createPlayerDirectory()): PlayerIdentity {
  const identifiersOf = (source: number): readonly string[] => readSafely(() => directory.identifiers(source), [])
  return {
    identifiersOf,
    nameOf: (source) => readSafely(() => displayablePlayerName(GetPlayerName(String(source))), NO_NAME),
    connectedIdentifiers: () => new Set(readSafely(() => directory.connected(), []).flatMap(identifiersOf)),
  }
}
