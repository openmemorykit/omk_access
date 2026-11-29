export function isWithinReconnectGrace(leftAt: number, now: number, reconnectGraceMs: number): boolean {
  return reconnectGraceMs > 0 && now - leftAt <= reconnectGraceMs
}
