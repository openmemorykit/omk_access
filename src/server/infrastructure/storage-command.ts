import type { MessageKey } from '../../shared/message-key'
import { StorageStatus, type Actor, type StatusView } from '../application/ports'
import { errorText } from './error-text'
import type { Values } from './line-writer'
import type { PendingCommand } from './pending-command'
import { CopyOutcome, type CopyReport, type PlainOutcome } from './storage-copy'
import { ALLOWED_STORAGE_KINDS, StorageKind } from './storage-kind'

export interface StorageCommand {
  readonly kind: StorageKind
  copy(actor: Actor): Promise<CopyReport>
  readonly pending: PendingCommand
}

type Say = (key: MessageKey, values?: Values) => void

const PLAIN_OUTCOME_KEYS: Readonly<Record<PlainOutcome, MessageKey>> = {
  [CopyOutcome.RefusedPlayer]: 'storage.copyRefusedPlayer',
  [CopyOutcome.RefusedAlreadyMysql]: 'storage.copyRefusedAlreadyMysql',
  [CopyOutcome.RefusedNoDatabase]: 'storage.copyRefusedNoDatabase',
  [CopyOutcome.RefusedFrozen]: 'storage.copyRefusedFrozen',
  [CopyOutcome.RefusedNotEmpty]: 'storage.copyRefusedNotEmpty',
  [CopyOutcome.RefusedPendingWrites]: 'storage.copyRefusedPending',
  [CopyOutcome.Unknown]: 'storage.copyUnknown',
}

export function sayCopyReport(say: Say, report: CopyReport): void {
  switch (report.outcome) {
    case CopyOutcome.Done:
      return say('storage.copyDone', { count: report.count })
    case CopyOutcome.RefusedTooLong:
      return say('storage.copyRefusedTooLong', { identifier: report.identifier })
    case CopyOutcome.Failed:
      return say('storage.copyFailed', { error: report.error })
    default:
      return say(PLAIN_OUTCOME_KEYS[report.outcome])
  }
}

function sayUnknownKind(say: Say): void {
  say('storage.unknownKindRefused', { allowed: ALLOWED_STORAGE_KINDS })
}

export function runStorageCopy(storage: StorageCommand, actor: Actor, say: Say): void {
  if (storage.kind === StorageKind.Unknown) return sayUnknownKind(say)
  void storage.copy(actor).then(
    (report) => { sayCopyReport(say, report) },
    (error: unknown) => { sayCopyReport(say, { outcome: CopyOutcome.Failed, error: errorText(error) }) },
  )
}

export function runStoragePending(storage: StorageCommand, actor: Actor, args: readonly string[], say: Say): void {
  void storage.pending.run(actor, args, say).catch((error: unknown) => { say('storage.pendingFailed', { error: errorText(error) }) })
}

function sayJournalStatus(storage: StorageCommand, say: Say): void {
  say('storage.statusJournal', { count: storage.pending.count() })
}

export function sayStorageStatus(storage: StorageCommand, status: StatusView, say: Say): void {
  if (storage.kind === StorageKind.Unknown) {
    sayUnknownKind(say)
    return sayJournalStatus(storage, say)
  }
  if (storage.kind !== StorageKind.Mysql) return
  if (status.storage === StorageStatus.Unavailable) return sayJournalStatus(storage, say)
  say('storage.status', { count: status.pendingWrites })
}
