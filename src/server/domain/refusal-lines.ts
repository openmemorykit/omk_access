export const REFUSAL_LINE_WINDOW_MS = 60_000

interface RefusalWindow {
  readonly openedAt: number
  readonly repeats: number
}

export type RefusalLines = ReadonlyMap<string | null, RefusalWindow>

export const NO_REFUSAL_LINES: RefusalLines = new Map()

export interface RepeatedRefusals {
  readonly shownIdentifier: string | null
  readonly count: number
}

export interface RefusalNote {
  readonly lines: RefusalLines
  readonly closed: readonly RepeatedRefusals[]
  readonly print: boolean
}

function stillOpen(window: RefusalWindow, now: number): boolean {
  return now - window.openedAt < REFUSAL_LINE_WINDOW_MS
}

export function noteRefusal(lines: RefusalLines, shownIdentifier: string | null, now: number): RefusalNote {
  const open = new Map([...lines].filter(([, window]) => stillOpen(window, now)))
  const closed = [...lines]
    .filter(([, window]) => !stillOpen(window, now) && window.repeats > 0)
    .map(([key, window]) => ({ shownIdentifier: key, count: window.repeats }))
  const current = open.get(shownIdentifier)
  if (current === undefined) {
    open.set(shownIdentifier, { openedAt: now, repeats: 0 })
    return { lines: open, closed, print: true }
  }
  open.set(shownIdentifier, { openedAt: current.openedAt, repeats: current.repeats + 1 })
  return { lines: open, closed, print: false }
}
