export const LINE_WINDOW_MS = 60_000

interface LineWindow {
  readonly openedAt: number
  readonly repeats: number
}

export type LineKey = string | null
export type RepeatedLines = ReadonlyMap<LineKey, LineWindow>

export const NO_REPEATED_LINES: RepeatedLines = new Map()

export interface Repeated {
  readonly key: LineKey
  readonly count: number
}

export interface ClosedLines {
  readonly lines: RepeatedLines
  readonly closed: readonly Repeated[]
}

export interface LineNote extends ClosedLines {
  readonly print: boolean
}

function stillOpen(window: LineWindow, now: number): boolean {
  return now - window.openedAt < LINE_WINDOW_MS
}

export function closeExpiredLines(lines: RepeatedLines, now: number): ClosedLines {
  const closed = [...lines]
    .filter(([, window]) => !stillOpen(window, now) && window.repeats > 0)
    .map(([key, window]) => ({ key, count: window.repeats }))
  return { lines: new Map([...lines].filter(([, window]) => stillOpen(window, now))), closed }
}

export function noteLine(lines: RepeatedLines, key: LineKey, now: number): LineNote {
  const { lines: open, closed } = closeExpiredLines(lines, now)
  const current = open.get(key)
  const next = new Map(open)
  if (current === undefined) {
    next.set(key, { openedAt: now, repeats: 0 })
    return { lines: next, closed, print: true }
  }
  next.set(key, { openedAt: current.openedAt, repeats: current.repeats + 1 })
  return { lines: next, closed, print: false }
}
