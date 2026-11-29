import type { WaitingDeferral } from './ports'

export function callDeferral(call: () => void): boolean {
  try {
    call()
    return true
  } catch {
    return false
  }
}

export function finishDeferral(deferral: WaitingDeferral | undefined, refusal?: string): void {
  if (deferral === undefined) return
  callDeferral(() => {
    if (refusal === undefined) deferral.done()
    else deferral.done(refusal)
  })
}
