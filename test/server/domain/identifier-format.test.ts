import { describe, expect, it } from 'vitest'
import { EVERY_KIND, acceptedIdentifiersOf, firstAcceptedIdentifier, isOfAcceptedKind, normalizeIdentifier } from '../../../src/server/domain/identifier-format'
import { AcceptedKind, EntryError } from '../../../src/shared'

const LICENSE_VALUE = 'ab12'.repeat(10)
const DISCORD_VALUE = '123456789012345678'
const STEAM_VALUE = '110000112345678'

function accepted(raw: string, kinds: readonly AcceptedKind[] = EVERY_KIND): string {
  const result = normalizeIdentifier(raw, kinds)
  if (!result.ok) throw new Error(`refused: ${result.error}`)
  return result.value
}

function refusal(raw: string, kinds: readonly AcceptedKind[] = EVERY_KIND): string {
  const result = normalizeIdentifier(raw, kinds)
  if (result.ok) throw new Error(`accepted: ${result.value}`)
  return result.error
}

describe('normalizeIdentifier', () => {
  it('accepts a license of 40 hexadecimal characters', () => {
    expect(accepted(`license:${LICENSE_VALUE}`)).toBe(`license:${LICENSE_VALUE}`)
  })

  it('refuses a license of 39 or 41 characters', () => {
    expect(refusal(`license:${LICENSE_VALUE.slice(1)}`)).toBe(EntryError.InvalidFormat)
    expect(refusal(`license:${LICENSE_VALUE}a`)).toBe(EntryError.InvalidFormat)
  })

  it('refuses a license with a character outside hexadecimal', () => {
    expect(refusal(`license:${LICENSE_VALUE.slice(1)}g`)).toBe(EntryError.InvalidFormat)
  })

  it('lowers the case of the kind and of the value', () => {
    expect(accepted(`LICENSE:${LICENSE_VALUE.toUpperCase()}`)).toBe(`license:${LICENSE_VALUE}`)
  })

  it('accepts a Discord identifier of 17 to 20 digits', () => {
    expect(accepted(`discord:${DISCORD_VALUE.slice(1)}`)).toBe(`discord:${DISCORD_VALUE.slice(1)}`)
    expect(accepted(`discord:${DISCORD_VALUE}12`)).toBe(`discord:${DISCORD_VALUE}12`)
  })

  it('refuses a Discord identifier of 16 or 21 digits', () => {
    expect(refusal(`discord:${DISCORD_VALUE.slice(2)}`)).toBe(EntryError.InvalidFormat)
    expect(refusal(`discord:${DISCORD_VALUE}123`)).toBe(EntryError.InvalidFormat)
  })

  it('accepts a Steam identifier of 15 hexadecimal characters and refuses 14 or 16', () => {
    expect(accepted(`steam:${STEAM_VALUE}`)).toBe(`steam:${STEAM_VALUE}`)
    expect(refusal(`steam:${STEAM_VALUE.slice(1)}`)).toBe(EntryError.InvalidFormat)
    expect(refusal(`steam:${STEAM_VALUE}0`)).toBe(EntryError.InvalidFormat)
  })

  it('refuses an unknown kind', () => {
    expect(refusal('xbl:2535412345678901')).toBe(EntryError.KindNotAccepted)
  })

  it('refuses a known kind absent from the accepted kinds', () => {
    expect(refusal(`discord:${DISCORD_VALUE}`, [AcceptedKind.License])).toBe(EntryError.KindNotAccepted)
  })

  it('refuses a space at the start, in the middle or at the end', () => {
    expect(refusal(` license:${LICENSE_VALUE}`)).toBe(EntryError.InvalidFormat)
    expect(refusal(`license: ${LICENSE_VALUE}`)).toBe(EntryError.InvalidFormat)
    expect(refusal(`license:${LICENSE_VALUE} `)).toBe(EntryError.InvalidFormat)
  })

  it('refuses an empty value, an empty kind and a missing separator', () => {
    expect(refusal('license:')).toBe(EntryError.InvalidFormat)
    expect(refusal(`:${LICENSE_VALUE}`)).toBe(EntryError.InvalidFormat)
    expect(refusal(LICENSE_VALUE)).toBe(EntryError.InvalidFormat)
    expect(refusal('')).toBe(EntryError.InvalidFormat)
  })
})

describe('accepted identifiers of a player', () => {
  it('keeps the normalized identifiers of accepted kinds, in the player order', () => {
    const raw = [`steam:${STEAM_VALUE}`, `LICENSE:${LICENSE_VALUE}`, 'ip:127.0.0.1', `discord:${DISCORD_VALUE}`]
    expect(acceptedIdentifiersOf(raw, [AcceptedKind.License, AcceptedKind.Discord])).toEqual([`license:${LICENSE_VALUE}`, `discord:${DISCORD_VALUE}`])
  })

  it('picks the identifier of the first accepted kind the player has', () => {
    const normalized = [`discord:${DISCORD_VALUE}`, `license:${LICENSE_VALUE}`]
    expect(firstAcceptedIdentifier(normalized, [AcceptedKind.Steam, AcceptedKind.License, AcceptedKind.Discord])).toBe(`license:${LICENSE_VALUE}`)
    expect(firstAcceptedIdentifier(normalized, [AcceptedKind.Steam])).toBeNull()
  })
})

const LICENSE = `license:${LICENSE_VALUE}`

describe('isOfAcceptedKind', () => {
  it('reads the kind of a normalized identifier against the accepted kinds, without normalizing it again', () => {
    expect(isOfAcceptedKind(LICENSE, [AcceptedKind.License])).toBe(true)
    expect(isOfAcceptedKind(LICENSE, [AcceptedKind.Discord, AcceptedKind.Steam])).toBe(false)
    expect(EVERY_KIND).toEqual(Object.values(AcceptedKind))
  })
})
