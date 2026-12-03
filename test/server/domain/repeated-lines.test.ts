import { describe, expect, it } from 'vitest'
import { LINE_WINDOW_MS, NO_REPEATED_LINES, closeExpiredLines, noteLine, type RepeatedLines } from '../../../src/server/domain/repeated-lines'
import { LICENSE_IDENTIFIER, OTHER_LICENSE, START } from '../../support/fake-ports'

function noteMany(lines: RepeatedLines, identifier: string | null, count: number, at: number): { lines: RepeatedLines, printed: number } {
  let current = lines
  let printed = 0
  for (let index = 0; index < count; index += 1) {
    const note = noteLine(current, identifier, at + index)
    current = note.lines
    if (note.print) printed += 1
  }
  return { lines: current, printed }
}

describe('noteLine', () => {
  it('prints the first refusal of an identifier and counts the 49 next ones of the minute', () => {
    const { lines, printed } = noteMany(NO_REPEATED_LINES, LICENSE_IDENTIFIER, 50, START)
    expect(printed).toBe(1)
    const next = noteLine(lines, LICENSE_IDENTIFIER, START + LINE_WINDOW_MS)
    expect(next.closed).toEqual([{ key: LICENSE_IDENTIFIER, count: 49 }])
    expect(next.print).toBe(true)
  })

  it('closes the count of another identifier at the first refusal after its minute', () => {
    const { lines } = noteMany(NO_REPEATED_LINES, LICENSE_IDENTIFIER, 3, START)
    const next = noteLine(lines, OTHER_LICENSE, START + LINE_WINDOW_MS)
    expect(next.closed).toEqual([{ key: LICENSE_IDENTIFIER, count: 2 }])
    expect(next.lines.has(LICENSE_IDENTIFIER)).toBe(false)
  })

  it('forgets a window without repeats once its minute is over, with nothing to close', () => {
    const first = noteLine(NO_REPEATED_LINES, LICENSE_IDENTIFIER, START)
    const next = noteLine(first.lines, OTHER_LICENSE, START + LINE_WINDOW_MS)
    expect(next.closed).toEqual([])
    expect([...next.lines.keys()]).toEqual([OTHER_LICENSE])
  })

  it('keeps identifiers apart and groups the refusals without identifier together', () => {
    const first = noteLine(NO_REPEATED_LINES, LICENSE_IDENTIFIER, START)
    const other = noteLine(first.lines, OTHER_LICENSE, START + 1)
    const anonymous = noteLine(other.lines, null, START + 2)
    const anonymousAgain = noteLine(anonymous.lines, null, START + 3)
    expect([other.print, anonymous.print, anonymousAgain.print]).toEqual([true, true, false])
  })

  it('never changes the lines it receives', () => {
    const first = noteLine(NO_REPEATED_LINES, LICENSE_IDENTIFIER, START)
    noteLine(first.lines, LICENSE_IDENTIFIER, START + 1)
    expect(first.lines.get(LICENSE_IDENTIFIER)).toEqual({ openedAt: START, repeats: 0 })
    expect(NO_REPEATED_LINES.size).toBe(0)
  })
})

describe('closeExpiredLines', () => {
  it('closes every window whose minute is over, with its repeats, without a new line', () => {
    const { lines } = noteMany(NO_REPEATED_LINES, LICENSE_IDENTIFIER, 50, START)
    const quiet = noteLine(lines, OTHER_LICENSE, START + 1)
    const closing = closeExpiredLines(quiet.lines, START + LINE_WINDOW_MS)
    expect(closing.closed).toEqual([{ key: LICENSE_IDENTIFIER, count: 49 }])
    expect([...closing.lines.keys()]).toEqual([OTHER_LICENSE])
  })

  it('keeps an open window and closes nothing before its minute is over', () => {
    const { lines } = noteMany(NO_REPEATED_LINES, LICENSE_IDENTIFIER, 3, START)
    expect(closeExpiredLines(lines, START + LINE_WINDOW_MS - 1)).toEqual({ lines, closed: [] })
  })
})
