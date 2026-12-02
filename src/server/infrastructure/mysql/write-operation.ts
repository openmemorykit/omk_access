import type { ValueOf } from '@openmemorykit/core/shared'
import * as v from 'valibot'
import type { AccessSettings, PlayerRecord } from '../../domain/player-record'
import { AccessSettingsSchema, PlayerRecordSchema } from './mysql-rows'

export const WriteKind = { SaveRecord: 'saveRecord', DeleteRecord: 'deleteRecord', SaveSettings: 'saveSettings' } as const
export type WriteKind = ValueOf<typeof WriteKind>

export type WriteOperation =
  | { readonly kind: typeof WriteKind.SaveRecord, readonly record: PlayerRecord }
  | { readonly kind: typeof WriteKind.DeleteRecord, readonly identifier: string }
  | { readonly kind: typeof WriteKind.SaveSettings, readonly settings: AccessSettings }

export const WriteOperationSchema = v.variant('kind', [
  v.strictObject({ kind: v.literal(WriteKind.SaveRecord), record: PlayerRecordSchema }),
  v.strictObject({ kind: v.literal(WriteKind.DeleteRecord), identifier: PlayerRecordSchema.entries.identifier }),
  v.strictObject({ kind: v.literal(WriteKind.SaveSettings), settings: AccessSettingsSchema }),
])
