import type { MessageKey } from '../../shared/message-key'
import { ActorKind, ChangeKind, type AccessLog, type Actor, type EntryChange, type Translate } from '../application/ports'
import type { QueueLog } from '../application/queue/ports'
import { AdmissionKind, type AdmissionDecision } from '../domain/admission-decision'
import type { ConfigWarnings } from './config'
import { errorText } from './error-text'
import { printableText } from './safe-printable'
import { formatDuration } from './translate'

export type Print = (line: string) => void

const LINE_MAX_LENGTH = 400
const SPACE_RUNS = / {2,}/g
const VALUE_MAX_LENGTH = 100
const STORAGE_FAILURE_MAX_LENGTH = 200

export type Values = Readonly<Record<string, string | number>>

function isText(value: string | number): value is string {
  return typeof value === 'string'
}

export function createLineWriter(print: Print, translate: Translate, valueMaxLength = VALUE_MAX_LENGTH): (key: MessageKey, values?: Values) => void {
  return (key, values = {}) => {
    const neutral = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, isText(value) ? printableText(value, valueMaxLength) : value]))
    print(printableText(translate(key, neutral), LINE_MAX_LENGTH).replace(SPACE_RUNS, ' ').trim())
  }
}

function actorText(translate: Translate, actor: Actor): string {
  if (actor.kind === ActorKind.Console) return translate('log.actor.console')
  return translate('log.actor.player', { name: printableText(actor.name, VALUE_MAX_LENGTH), source: actor.source })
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

export function createAccessLog(print: Print, translate: Translate): AccessLog {
  const write = createLineWriter(print, translate)
  const writeStorageFailure = createLineWriter(print, translate, STORAGE_FAILURE_MAX_LENGTH)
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
      writeStorageFailure('log.storageFailure', { error: describeFailure(error) })
    },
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
  }
}
