import { describe, expect, it } from 'vitest'
import { formatDuration, isoDate, isoTime } from '../../../src/client/domain/moments'
import { translateEnglish } from '../../support/translate'

describe('moments', () => {
  it('writes a date as AAAA-MM-JJ in UTC, without reading the clock', () => {
    expect(isoDate(Date.UTC(2026, 0, 2, 23, 59, 59))).toBe('2026-01-02')
    expect(isoDate(0)).toBe('1970-01-01')
  })

  it('writes nothing for an instant a date cannot hold', () => {
    expect(isoDate(Number.MAX_SAFE_INTEGER)).toBe('')
    expect(isoTime(Number.MAX_SAFE_INTEGER)).toBe('')
  })

  it('writes a time as HH:MM:SS in UTC', () => {
    expect(isoTime(Date.UTC(2026, 0, 2, 3, 4, 5))).toBe('03:04:05')
  })

  it.each([
    [0, '0 s'],
    [999, '0 s'],
    [4000, '4 s'],
    [59_999, '59 s'],
    [60_000, '1 min 0 s'],
    [95_000, '1 min 35 s'],
    [4_503_000, '75 min 3 s'],
  ])('writes %i ms as "%s"', (milliseconds, text) => {
    expect(formatDuration(milliseconds, translateEnglish)).toBe(text)
  })
})
