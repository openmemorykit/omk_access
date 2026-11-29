import { describe, expect, it } from 'vitest'
import { NO_REFUSAL_LINES, REFUSAL_LINE_WINDOW_MS, noteRefusal, type RefusalLines } from '../../../src/server/domain/refusal-lines'
import { LICENSE_IDENTIFIER, OTHER_LICENSE, START } from '../../support/fake-ports'

function noteMany(lines: RefusalLines, identifier: string | null, count: number, at: number): { lines: RefusalLines, printed: number } {
  let current = lines
  let printed = 0
  for (let index = 0; index < count; index += 1) {
    const note = noteRefusal(current, identifier, at + index)
    current = note.lines
    if (note.print) printed += 1
  }
  return { lines: current, printed }
}

describe('noteRefusal', () => {
  it('prints the first refusal of an identifier and counts the 49 next ones of the minute', () => {
    const { lines, printed } = noteMany(NO_REFUSAL_LINES, LICENSE_IDENTIFIER, 50, START)
    expect(printed).toBe(1)
    const next = noteRefusal(lines, LICENSE_IDENTIFIER, START + REFUSAL_LINE_WINDOW_MS)
    expect(next.closed).toEqual([{ shownIdentifier: LICENSE_IDENTIFIER, count: 49 }])
    expect(next.print).toBe(true)
  })

  it('closes the count of another identifier at the first refusal after its minute', () => {
    const { lines } = noteMany(NO_REFUSAL_LINES, LICENSE_IDENTIFIER, 3, START)
    const next = noteRefusal(lines, OTHER_LICENSE, START + REFUSAL_LINE_WINDOW_MS)
    expect(next.closed).toEqual([{ shownIdentifier: LICENSE_IDENTIFIER, count: 2 }])
    expect(next.lines.has(LICENSE_IDENTIFIER)).toBe(false)
  })

  it('forgets a window without repeats once its minute is over, with nothing to close', () => {
    const first = noteRefusal(NO_REFUSAL_LINES, LICENSE_IDENTIFIER, START)
    const next = noteRefusal(first.lines, OTHER_LICENSE, START + REFUSAL_LINE_WINDOW_MS)
    expect(next.closed).toEqual([])
    expect([...next.lines.keys()]).toEqual([OTHER_LICENSE])
  })

  it('keeps identifiers apart and groups the refusals without identifier together', () => {
    const first = noteRefusal(NO_REFUSAL_LINES, LICENSE_IDENTIFIER, START)
    const other = noteRefusal(first.lines, OTHER_LICENSE, START + 1)
    const anonymous = noteRefusal(other.lines, null, START + 2)
    const anonymousAgain = noteRefusal(anonymous.lines, null, START + 3)
    expect([other.print, anonymous.print, anonymousAgain.print]).toEqual([true, true, false])
  })

  it('never changes the lines it receives', () => {
    const first = noteRefusal(NO_REFUSAL_LINES, LICENSE_IDENTIFIER, START)
    noteRefusal(first.lines, LICENSE_IDENTIFIER, START + 1)
    expect(first.lines.get(LICENSE_IDENTIFIER)).toEqual({ openedAt: START, repeats: 0 })
    expect(NO_REFUSAL_LINES.size).toBe(0)
  })
})
