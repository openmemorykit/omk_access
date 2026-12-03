import type { KvpStore } from '@openmemorykit/core/shared'

export interface MemoryKvp extends KvpStore {
  readonly values: Map<string, string>
  failWrites: boolean
}

export function createMemoryKvp(): MemoryKvp {
  const values = new Map<string, string>()
  const kvp: MemoryKvp = {
    values,
    failWrites: false,
    getString: (key) => values.get(key) ?? null,
    setString(key, value) {
      if (kvp.failWrites) throw new Error('SetResourceKvp failed')
      values.set(key, value)
    },
    delete: (key) => { values.delete(key) },
    keysWithPrefix: (prefix) => [...values.keys()].filter((key) => key.startsWith(prefix)),
  }
  return kvp
}
