import { describe, expect, it } from 'vitest'
import { truncatedPlayerName } from '../../../src/server/domain/player-name'
import { RecentRefusals } from '../../../src/server/domain/recent-refusals'
import { PLAYER_NAME_MAX_LENGTH, RECENT_REFUSAL_TTL_MS } from '../../../src/shared'
import { LICENSE_IDENTIFIER, OTHER_LICENSE, START, licenseNumber } from '../../support/fake-ports'

describe('RecentRefusals', () => {
  it('keeps the 20 most recent refusals, newest first', () => {
    const refusals = new RecentRefusals()
    for (let index = 0; index < 25; index += 1) refusals.record(licenseNumber(index), `Player ${index}`, START + index)
    const listed = refusals.list(START + 25)
    expect(listed).toHaveLength(20)
    expect(listed[0]).toEqual({ identifier: licenseNumber(24), playerName: 'Player 24', refusedAt: START + 24 })
    expect(listed[19]?.identifier).toBe(licenseNumber(5))
  })

  it('keeps one line per identifier, moved to the top with its last name and instant', () => {
    const refusals = new RecentRefusals()
    refusals.record(LICENSE_IDENTIFIER, 'Sam', START)
    refusals.record(OTHER_LICENSE, 'Kim', START + 1)
    refusals.record(LICENSE_IDENTIFIER, 'Samuel', START + 2)
    expect(refusals.list(START + 3)).toEqual([
      { identifier: LICENSE_IDENTIFIER, playerName: 'Samuel', refusedAt: START + 2 },
      { identifier: OTHER_LICENSE, playerName: 'Kim', refusedAt: START + 1 },
    ])
  })

  it('forgets a refusal 30 minutes after it happened', () => {
    const refusals = new RecentRefusals()
    refusals.record(LICENSE_IDENTIFIER, 'Sam', START)
    expect(refusals.list(START + RECENT_REFUSAL_TTL_MS - 1)).toHaveLength(1)
    expect(refusals.list(START + RECENT_REFUSAL_TTL_MS)).toEqual([])
  })

  it('drops expired refusals when a new one arrives', () => {
    const refusals = new RecentRefusals()
    refusals.record(LICENSE_IDENTIFIER, 'Sam', START)
    refusals.record(OTHER_LICENSE, 'Kim', START + RECENT_REFUSAL_TTL_MS)
    expect(refusals.list(START).map((refusal) => refusal.identifier)).toEqual([OTHER_LICENSE])
  })

  it('keeps a name of 300 characters cut to 24, without adding anything', () => {
    const refusals = new RecentRefusals()
    const hostile = `^1${'x'.repeat(150)}\n‮${'y'.repeat(146)}`
    refusals.record(LICENSE_IDENTIFIER, hostile, START)
    const [refusal] = refusals.list(START)
    expect(hostile).toHaveLength(300)
    expect(refusal?.playerName).toBe(hostile.slice(0, PLAYER_NAME_MAX_LENGTH))
  })
})

describe('truncatedPlayerName', () => {
  it('leaves a short name untouched', () => {
    expect(truncatedPlayerName('Sam')).toBe('Sam')
    expect(truncatedPlayerName('')).toBe('')
  })

  it('never cuts a surrogate pair in half', () => {
    const name = `${'a'.repeat(23)}😀b`
    expect(truncatedPlayerName(name)).toBe('a'.repeat(23))
    expect(truncatedPlayerName(`${'a'.repeat(22)}😀b`)).toBe(`${'a'.repeat(22)}😀`)
  })
})
