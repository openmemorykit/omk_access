import { createConvarSource, type ConvarSource } from '@openmemorykit/core/shared'
import type { ConfigWarnings } from '../../src/server/infrastructure/config'

export interface FakeConvars {
  readonly source: ConvarSource
  set(name: string, value: string): void
  unset(name: string): void
}

export function createFakeConvars(initial: Readonly<Record<string, string>> = {}): FakeConvars {
  const values = new Map(Object.entries(initial))
  return {
    source: createConvarSource((name, fallback) => values.get(name) ?? fallback),
    set: (name, value) => { values.set(name, value) },
    unset: (name) => { values.delete(name) },
  }
}

export class RecordingWarnings implements ConfigWarnings {
  readonly lines: string[] = []

  invalidValue(name: string, raw: string): void {
    this.lines.push(`invalid ${name} ${raw}`)
  }

  priorityRejected(pair: string): void {
    this.lines.push(`priority ${pair}`)
  }

  kindRejected(kind: string): void {
    this.lines.push(`kind ${kind}`)
  }

  unknownStorageKind(raw: string): void {
    this.lines.push(`storage ${raw}`)
  }

  invalidLink(raw: string): void {
    this.lines.push(`link ${raw}`)
  }
}
