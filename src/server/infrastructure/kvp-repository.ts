import type { KvpStore } from '@openmemorykit/core/shared'
import * as v from 'valibot'
import type { AccessRepository, StoredRecords } from '../application/ports'
import type { AccessSettings, PlayerRecord } from '../domain/player-record'

export const KvpKey = { PlayerPrefix: 'player:', Settings: 'settings', Schema: 'schema' } as const
export const SCHEMA_VERSION = '1'

const StoredRecordSchema = v.strictObject({
  label: v.string(),
  allowed: v.boolean(),
  priority: v.nullable(v.string()),
  addedBy: v.string(),
  addedAt: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
})

const StoredSettingsSchema = v.strictObject({ whitelistEnabled: v.boolean(), queueEnabled: v.boolean() })

function unreadable(key: string): Error {
  return new Error(`Unreadable value in the KVP, key ${key}`)
}

function parseStored<Output>(key: string, text: string | null, schema: v.GenericSchema<unknown, Output>): Output {
  let parsed: unknown
  try {
    parsed = JSON.parse(text ?? '')
  } catch {
    throw unreadable(key)
  }
  const checked = v.safeParse(schema, parsed)
  if (!checked.success) throw unreadable(key)
  return checked.output
}

function loadRecord(store: KvpStore, key: string): PlayerRecord {
  const identifier = key.slice(KvpKey.PlayerPrefix.length)
  if (identifier.length === 0) throw unreadable(key)
  return { identifier, ...parseStored(key, store.getString(key), StoredRecordSchema) }
}

function loadSettings(store: KvpStore): AccessSettings | null {
  const text = store.getString(KvpKey.Settings)
  return text === null ? null : parseStored(KvpKey.Settings, text, StoredSettingsSchema)
}

function checkSchema(store: KvpStore): void {
  const version = store.getString(KvpKey.Schema)
  if (version !== null && version !== SCHEMA_VERSION) throw unreadable(KvpKey.Schema)
}

export function createKvpAccessRepository(store: KvpStore): AccessRepository {
  const write = (key: string, value: unknown): void => {
    store.setString(KvpKey.Schema, SCHEMA_VERSION)
    store.setString(key, JSON.stringify(value))
  }
  return {
    load(): StoredRecords {
      checkSchema(store)
      const records = store.keysWithPrefix(KvpKey.PlayerPrefix).map((key) => loadRecord(store, key))
      return { records, settings: loadSettings(store) }
    },
    saveRecord(record) {
      const { label, allowed, priority, addedBy, addedAt } = record
      write(`${KvpKey.PlayerPrefix}${record.identifier}`, { label, allowed, priority, addedBy, addedAt })
    },
    deleteRecord(identifier) {
      store.delete(`${KvpKey.PlayerPrefix}${identifier}`)
    },
    saveSettings(settings) {
      write(KvpKey.Settings, { whitelistEnabled: settings.whitelistEnabled, queueEnabled: settings.queueEnabled })
    },
  }
}
