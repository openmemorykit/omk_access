import { KVP_KEYS_MAX, type KvpStore } from '@openmemorykit/core/shared'

export function watchKvpKeys(store: KvpStore, onPossiblyCut: (prefix: string) => void): KvpStore {
  return {
    getString: (key) => store.getString(key),
    setString: (key, value) => { store.setString(key, value) },
    delete: (key) => { store.delete(key) },
    keysWithPrefix(prefix) {
      const keys = store.keysWithPrefix(prefix)
      if (keys.length === KVP_KEYS_MAX) onPossiblyCut(prefix)
      return keys
    },
  }
}
