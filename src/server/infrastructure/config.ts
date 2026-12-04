import { convarChoice, convarInteger, printable, readConvar, type ConvarSource } from '@openmemorykit/core/shared'
import * as v from 'valibot'
import type { GenericSchema } from 'valibot'
import { AcceptedKind, DEFAULT_ACCEPTED_KINDS } from '../../shared/accepted-kinds'
import { QUEUE_SLOTS_MAX, RECONNECT_GRACE_DEFAULT_MS, RECONNECT_GRACE_MAX_MS } from '../../shared/limits'
import type { AccessConfig } from '../application/ports'
import type { QueueConfig } from '../application/queue/ports'
import { parsePriorityLevels } from '../domain/priority-levels'
import { Locale } from './locale'
import { ChoosableStorageKind, StorageKind } from './storage-kind'

export const Convar = {
  Identifiers: 'omk_access_identifiers',
  Contact: 'omk_access_contact',
  Locale: 'omk_access_locale',
  Priorities: 'omk_access_priorities',
  QueueSlots: 'omk_access_queue_slots',
  QueueMessage: 'omk_access_queue_message',
  ReconnectGrace: 'omk_access_reconnect_grace',
  Storage: 'omk_access_storage',
  QueueCard: 'omk_access_queue_card',
  QueueLink: 'omk_access_queue_link',
  QueueLinkLabel: 'omk_access_queue_link_label',
} as const

export interface ConfigWarnings {
  invalidValue(name: string, raw: string): void
  priorityRejected(pair: string): void
  kindRejected(kind: string): void
  unknownStorageKind(raw: string): void
  invalidLink(raw: string): void
}

export interface StorageConfig {
  storageKind(): StorageKind
}

export type Config = AccessConfig & QueueConfig & StorageConfig

const KIND_SEPARATOR = /[\s,]+/
const MILLISECONDS_PER_SECOND = 1000
const SECONDS_MAX = RECONNECT_GRACE_MAX_MS / MILLISECONDS_PER_SECOND
const SECONDS_DEFAULT = RECONNECT_GRACE_DEFAULT_MS / MILLISECONDS_PER_SECOND
const ACCEPTED_KINDS: readonly string[] = Object.values(AcceptedKind)

export interface PolledWarningMemory {
  reportOncePerValue(name: string, raw: string, report: () => void): void
  forget(name: string): void
}

export function createPolledWarningMemory(): PolledWarningMemory {
  const reported = new Map<string, string>()
  return {
    reportOncePerValue(name, raw, report) {
      if (reported.get(name) === raw) return
      reported.set(name, raw)
      report()
    },
    forget: (name) => { reported.delete(name) },
  }
}

function isAcceptedKind(kind: string): kind is AcceptedKind {
  return ACCEPTED_KINDS.includes(kind)
}

export function readLocale(source: ConvarSource, warnings: ConfigWarnings): Locale {
  const { value, warning } = readConvar<Locale>(source, Convar.Locale, convarChoice(Locale), Locale.English)
  if (warning !== null) warnings.invalidValue(warning.name, warning.raw)
  return value
}

const BLANK = ''

const STORAGE_KIND_SCHEMA: GenericSchema<string, StorageKind> = v.pipe(
  v.string(), v.trim(), v.toLowerCase(),
  v.transform((value) => (value === BLANK ? StorageKind.Kvp : value)),
  v.picklist(Object.values(ChoosableStorageKind)),
)

function readStorageKind(source: ConvarSource, warnings: ConfigWarnings): StorageKind {
  const { value, warning } = readConvar<StorageKind>(source, Convar.Storage, STORAGE_KIND_SCHEMA, StorageKind.Kvp)
  if (warning === null) return value
  warnings.unknownStorageKind(warning.raw)
  return StorageKind.Unknown
}

interface PolledReading {
  readonly source: ConvarSource
  readonly warnings: Pick<ConfigWarnings, 'invalidValue'>
  readonly memory: PolledWarningMemory
}

export function readPolledReporting<Value>(
  { source, memory }: Pick<PolledReading, 'source' | 'memory'>,
  name: string,
  schema: GenericSchema<string, Value>,
  fallback: Value,
  report: (raw: string) => void,
): Value {
  const { value, warning } = readConvar(source, name, schema, fallback)
  if (warning === null) memory.forget(name)
  else memory.reportOncePerValue(name, warning.raw, () => { report(warning.raw) })
  return value
}

export function readPolled<Value>(reading: PolledReading, name: string, schema: GenericSchema<string, Value>, fallback: Value): Value {
  return readPolledReporting(reading, name, schema, fallback, (raw) => { reading.warnings.invalidValue(name, raw) })
}

const CardSwitch = { On: 'on', Off: 'off' } as const
export const LINK_PREFIX = 'https://'
const QUEUE_LINK_MAX_LENGTH = 200
const QUEUE_LINK_LABEL_MAX_LENGTH = 32

type CardConfig = Pick<QueueConfig, 'cardEnabled' | 'cardLink' | 'cardLinkLabel'>

function isShowableLink(link: string): boolean {
  const withinBounds = link.length > LINK_PREFIX.length && link.length <= QUEUE_LINK_MAX_LENGTH
  return link.startsWith(LINK_PREFIX) && withinBounds && printable(link, QUEUE_LINK_MAX_LENGTH) === link
}

function createCardConfig(source: ConvarSource, warnings: ConfigWarnings, memory: PolledWarningMemory): CardConfig {
  return {
    cardEnabled() {
      return readPolled({ source, warnings, memory }, Convar.QueueCard, convarChoice(CardSwitch), CardSwitch.On) === CardSwitch.On
    },
    cardLink() {
      const link = (source.read(Convar.QueueLink) ?? '').trim()
      const showable = isShowableLink(link)
      if (link.length === 0 || showable) memory.forget(Convar.QueueLink)
      else memory.reportOncePerValue(Convar.QueueLink, link, () => { warnings.invalidLink(link) })
      return showable ? link : null
    },
    cardLinkLabel() {
      const label = printable((source.read(Convar.QueueLinkLabel) ?? '').trim(), QUEUE_LINK_LABEL_MAX_LENGTH).trim()
      return label.length === 0 ? null : label
    },
  }
}

export function createConfig(source: ConvarSource, warnings: ConfigWarnings): Config {
  const memory = createPolledWarningMemory()

  const reading: PolledReading = { source, warnings, memory }

  function acceptedKinds(): readonly AcceptedKind[] {
    const raw = source.read(Convar.Identifiers) ?? ''
    const words = raw.toLowerCase().split(KIND_SEPARATOR).filter((word) => word.length > 0)
    const rejected = words.filter((word) => !isAcceptedKind(word))
    if (rejected.length === 0) memory.forget(Convar.Identifiers)
    else memory.reportOncePerValue(Convar.Identifiers, raw, () => { rejected.forEach((kind) => { warnings.kindRejected(kind) }) })
    const kept = [...new Set(words.filter(isAcceptedKind))]
    return kept.length === 0 ? DEFAULT_ACCEPTED_KINDS : kept
  }

  function priorityLevels(): ReturnType<AccessConfig['priorityLevels']> {
    const raw = source.read(Convar.Priorities) ?? ''
    const { levels, rejected } = parsePriorityLevels(raw)
    if (rejected.length === 0) memory.forget(Convar.Priorities)
    else memory.reportOncePerValue(Convar.Priorities, raw, () => { rejected.forEach((pair) => { warnings.priorityRejected(pair) }) })
    return levels
  }

  return {
    acceptedKinds,
    contactLine: () => printable(source.read(Convar.Contact) ?? '').trim(),
    priorityLevels,
    levels: priorityLevels,
    slots: () => readPolled<number | null>(reading, Convar.QueueSlots, convarInteger(1, QUEUE_SLOTS_MAX), null),
    extraMessage: () => printable(source.read(Convar.QueueMessage) ?? '').trim(),
    reconnectGraceMs: () => readPolled(reading, Convar.ReconnectGrace, convarInteger(0, SECONDS_MAX), SECONDS_DEFAULT) * MILLISECONDS_PER_SECOND,
    storageKind: () => readStorageKind(source, warnings),
    ...createCardConfig(source, warnings, memory),
  }
}
