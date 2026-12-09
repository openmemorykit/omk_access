import type { MessageKey } from '../../shared/message-key'
import { ActorKind, ChangeKind, type AccessLog, type Actor, type EntryChange, type Translate } from '../application/ports'
import { KVP_KEYS_MAX, createOperationLimiter, printable } from '@openmemorykit/core/shared'
import type { Clock } from '../application/ports'
import type { QueueLog } from '../application/queue/ports'
import { AdmissionKind, type AdmissionDecision } from '../domain/admission-decision'
import type { ConfigWarnings } from './config'
import { errorText } from './error-text'
import { createLineWriter, VALUE_MAX_LENGTH, type Print, type Values } from './line-writer'
import { formatDuration } from './translate'
import { StorageFrozenError } from './storage-freeze'
import type { FrameworkLookupLog } from './esx-bridge'
import type { FrameworkWarnings } from './framework-config'
import { ALLOWED_STORAGE_KINDS } from './storage-kind'
import { createPendingJournalLines } from './pending-journal-lines'
import type { DiscordWarnings } from './discord-config'
import type { DiscordRolesLog } from './discord-roles'

const STORAGE_FAILURE_MAX_LENGTH = 200
const ADMIN_STATUS_SIGNAL_OPERATION = 'adminStatusSignal'

function actorText(translate: Translate, actor: Actor): string {
  if (actor.kind === ActorKind.Console) return translate('log.actor.console')
  return translate('log.actor.player', { name: printable(actor.name, VALUE_MAX_LENGTH), source: actor.source })
}

function switchKey(enabled: boolean, on: MessageKey, off: MessageKey): MessageKey {
  return enabled ? on : off
}

function changeLine(change: EntryChange, actor: string): readonly [MessageKey, Values] {
  switch (change.kind) {
    case ChangeKind.Added:
      return ['log.change.added', { actor, identifier: change.identifier }]
    case ChangeKind.Removed:
      return ['log.change.removed', { actor, identifier: change.identifier }]
    case ChangeKind.Priority:
      return change.priority === null
        ? ['log.change.priorityCleared', { actor, identifier: change.identifier }]
        : ['log.change.priority', { actor, identifier: change.identifier, level: change.priority }]
    case ChangeKind.RecordRemoved:
      return ['log.change.recordRemoved', { actor, identifier: change.identifier }]
    case ChangeKind.WhitelistEnabled:
      return [switchKey(change.enabled, 'log.change.whitelistOn', 'log.change.whitelistOff'), { actor }]
    case ChangeKind.QueueEnabled:
      return [switchKey(change.enabled, 'log.change.queueOn', 'log.change.queueOff'), { actor }]
  }
}

function decisionLine(decision: AdmissionDecision, player: string, noIdentifier: string): readonly [MessageKey, Values] {
  switch (decision.kind) {
    case AdmissionKind.Open:
      return ['log.decision.open', { player }]
    case AdmissionKind.Admitted:
      return ['log.decision.admitted', { player, identifier: decision.matched }]
    case AdmissionKind.Bypassed:
      return ['log.decision.bypassed', { player }]
    case AdmissionKind.Refused:
      return ['log.decision.refused', { player, identifier: decision.shownIdentifier ?? noIdentifier }]
    case AdmissionKind.Unavailable:
      return ['log.decision.unavailable', { player }]
  }
}

function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message : errorText(error)
}

export function createAccessLog(print: Print, translate: Translate, clock: Clock): AccessLog {
  const write = createLineWriter(print, translate)
  const writeStorageFailure = createLineWriter(print, translate, STORAGE_FAILURE_MAX_LENGTH)
  const allowsSignalLine = createOperationLimiter(clock)
  return {
    decision(decision, playerName) {
      const [key, values] = decisionLine(decision, playerName, translate('log.identifier.none'))
      write(key, values)
    },
    repeatedRefusals(shownIdentifier, count) {
      write('log.repeatedRefusals', { identifier: shownIdentifier ?? translate('log.identifier.none'), count })
    },
    repeatedUnavailable(count) {
      write('log.repeatedUnavailable', { count })
    },
    change(actor, change) {
      const [key, values] = changeLine(change, actorText(translate, actor))
      write(key, values)
    },
    storageFailure(error) {
      if (error instanceof StorageFrozenError) write('log.storageFrozen')
      else writeStorageFailure('log.storageFailure', { error: describeFailure(error) })
    },
    adminStatusSignalFailed(error) {
      if (allowsSignalLine(ADMIN_STATUS_SIGNAL_OPERATION)) write('log.adminStatusSignalFailed', { error: describeFailure(error) })
    },
    convarWatchUnavailable(error) {
      write('log.convarWatchUnavailable', { error: describeFailure(error) })
    },
    ...createStorageLines(print, translate, clock),
    ...createPendingJournalLines(print, translate),
  }
}

export function createQueueLog(print: Print, translate: Translate): QueueLog {
  const write = createLineWriter(print, translate)
  return {
    waiting(playerName, position, total, returning) {
      write(returning ? 'log.queue.waitingReturning' : 'log.queue.waiting', { player: playerName, position, total })
    },
    admitted(playerName, waitedMs) {
      write('log.queue.admitted', { player: playerName, wait: formatDuration(translate, waitedMs) })
    },
    full: (playerName) => { write('log.queue.full', { player: playerName }) },
    repeatedFull: (count) => { write('log.queue.fullRepeated', { count }) },
    restarted: (count) => { write('log.queue.restarted', { count }) },
    replaced: (playerName) => { write('log.queue.replaced', { player: playerName }) },
    refusedAtAdmission: (playerName) => { write('log.queue.refusedAtAdmission', { player: playerName }) },
  }
}

export function createConfigWarnings(print: Print, translate: Translate): ConfigWarnings {
  const write = createLineWriter(print, translate)
  return {
    invalidValue: (name, raw) => { write('log.config.invalid', { name, value: raw }) },
    priorityRejected: (pair) => { write('log.config.priorityRejected', { pair }) },
    kindRejected: (kind) => { write('log.config.kindRejected', { kind }) },
    unknownStorageKind: (raw) => { write('storage.unknownKind', { value: raw, allowed: ALLOWED_STORAGE_KINDS }) },
    invalidLink: (raw) => { write('queue.invalidLink', { value: raw }) },
  }
}

type StorageLines = Pick<AccessLog, 'storageWait' | 'storageRetry' | 'storageSlow' | 'storageCopyNeeded' | 'storagePendingAtStop' | 'storageKeysMaybeCut'>

const MILLISECONDS_PER_SECOND = 1000
const WRITE_RETRY_OPERATION = 'storage.writeRetry'

function seconds(milliseconds: number): number {
  return Math.ceil(milliseconds / MILLISECONDS_PER_SECOND)
}

function createStorageLines(print: Print, translate: Translate, clock: Clock): StorageLines {
  const write = createLineWriter(print, translate)
  const shouldPrint = createOperationLimiter(clock)
  return {
    storageWait: (waitMs) => { write('storage.waitingDatabase', { seconds: seconds(waitMs) }) },
    storageRetry(error, delayMs) {
      if (shouldPrint(WRITE_RETRY_OPERATION)) write('storage.writeRetry', { seconds: seconds(delayMs), error: describeFailure(error) })
    },
    storageSlow: (timeoutMs) => { write('storage.writeSlow', { seconds: seconds(timeoutMs) }) },
    storageCopyNeeded: () => { write('storage.copyNeeded') },
    storagePendingAtStop: (count) => { write('storage.pendingAtStop', { count }) },
    storageKeysMaybeCut: (prefix) => { write('storage.keysMaybeCut', { prefix, max: KVP_KEYS_MAX }) },
  }
}

const FRAMEWORK_LOOKUP_OPERATION = 'frameworkLookup'
const FRAMEWORK_GROUP_READ_OPERATION = 'frameworkGroupRead'

export function createFrameworkLog(print: Print, translate: Translate, clock: Clock): FrameworkWarnings & FrameworkLookupLog {
  const write = createLineWriter(print, translate)
  const allowsLookupLine = createOperationLimiter(clock)
  return {
    unknownFramework: (raw) => { write('framework.unknown', { value: raw }) },
    invalidGroup: (convar, entry) => { write('framework.invalidGroup', { convar, entry }) },
    unknownLevel: (pair) => { write('framework.unknownLevel', { pair }) },
    invalidIdentifierForm: (raw) => { write('framework.invalidIdentifierForm', { value: raw }) },
    invalidValue: (name, raw) => { write('log.config.invalid', { name, value: raw }) },
    lookupFailed(error) {
      if (allowsLookupLine(FRAMEWORK_LOOKUP_OPERATION)) write('framework.lookupFailed', { error: describeFailure(error) })
    },
    groupReadFailed(error) {
      if (allowsLookupLine(FRAMEWORK_GROUP_READ_OPERATION)) write('framework.groupReadFailed', { error: describeFailure(error) })
    },
  }
}

const DISCORD_UNAUTHORIZED_OPERATION = 'discordUnauthorized'
const DISCORD_FAILED_OPERATION = 'discordFailed'

export function createDiscordLog(print: Print, translate: Translate, clock: Clock): DiscordWarnings & DiscordRolesLog {
  const write = createLineWriter(print, translate)
  const allowsReplyLine = createOperationLimiter(clock)
  return {
    invalidGuild: () => { write('discord.invalidGuild') },
    invalidToken: () => { write('discord.invalidToken') },
    invalidRole: (position) => { write('discord.invalidRole', { position }) },
    unknownLevel: (position) => { write('discord.unknownLevel', { position }) },
    invalidValue: (name, raw) => { write('log.config.invalid', { name, value: raw }) },
    unauthorized(status) {
      if (allowsReplyLine(DISCORD_UNAUTHORIZED_OPERATION)) write('discord.unauthorized', { status })
    },
    failed(status) {
      if (!allowsReplyLine(DISCORD_FAILED_OPERATION)) return
      write('discord.failed', { status: status === null ? translate('discord.noReply') : translate('discord.status', { status }) })
    },
  }
}
