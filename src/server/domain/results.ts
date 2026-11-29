import type { Result } from '../../shared/result'

export function succeed<Value>(value: Value): { ok: true, value: Value } {
  return { ok: true, value }
}

export function fail<Failure>(error: Failure): { ok: false, error: Failure } {
  return { ok: false, error }
}

export type { Result }
