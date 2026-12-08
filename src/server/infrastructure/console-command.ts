import { CONSOLE_SOURCE, parseCommandLine, printable, type ValueOf } from '@openmemorykit/core/shared'
import { registerAdminCommand, type CommandInvocation } from '@openmemorykit/core/server'
import type { EntryError } from '../../shared/access-events'
import type { RecordView } from '../../shared/access-types'
import { PLAYER_NAME_MAX_LENGTH } from '../../shared/limits'
import type { MessageKey } from '../../shared/message-key'
import type { AccessService } from '../application/access-service'
import { ActorKind, StorageStatus, type Actor, type PlayerIdentity, type Translate } from '../application/ports'
import type { QueueService } from '../application/queue/ports'
import { NO_LEVEL_NAME } from '../domain/priority-levels'
import { createLineWriter, type Values } from './line-writer'
import { formatDuration } from './translate'
import { runStorageCopy, runStoragePending, sayStorageStatus, type StorageCommand } from './storage-command'
import { sayDiscordStatus, type DiscordStatusSource } from './discord-status'

export const COMMAND_NAME = 'omk_access'
export const ADMIN_PERMISSION = 'omk_access.admin'

export interface CommandDependencies {
  readonly access: AccessService
  readonly queue: QueueService
  readonly identity: Pick<PlayerIdentity, 'nameOf'>
  readonly translate: Translate
  readonly storage: StorageCommand
  readonly discord: DiscordStatusSource
}

interface Session extends CommandDependencies {
  readonly actor: Actor
  readonly args: readonly string[]
  say(key: MessageKey, values?: Values): void
  sayError(error: EntryError): void
  sayUsage(): void
}

type Action = (session: Session) => void

const Subcommand = { Status: 'status', Whitelist: 'whitelist', Queue: 'queue', Priority: 'priority', Storage: 'storage' } as const
type Subcommand = ValueOf<typeof Subcommand>

const WhitelistAction = { Status: 'status', On: 'on', Off: 'off', Add: 'add', Remove: 'remove', List: 'list', Refused: 'refused' } as const
const QueueAction = { Status: 'status', On: 'on', Off: 'off', List: 'list' } as const
const PriorityAction = { List: 'list' } as const
const StorageAction = { Copy: 'copy', Pending: 'pending' } as const

const FIRST_PAGE = 1
const LABEL_SEPARATOR = ' '
const LEVEL_SEPARATOR = ' '

function actorOf(dependencies: CommandDependencies, source: number): Actor {
  if (source === CONSOLE_SOURCE) return { kind: ActorKind.Console }
  return { kind: ActorKind.Player, source, name: printable(dependencies.identity.nameOf(source), PLAYER_NAME_MAX_LENGTH) }
}

function sessionOf(dependencies: CommandDependencies, invocation: CommandInvocation): Session {
  const say = createLineWriter((line) => { invocation.reply(line) }, dependencies.translate)
  return {
    ...dependencies,
    actor: actorOf(dependencies, invocation.source),
    args: invocation.args,
    say,
    sayError: (error) => { say('console.error.line', { error: dependencies.translate(`entry.error.${error}`) }) },
    sayUsage: () => { say('console.usage') },
  }
}

function stateText({ translate }: Session, enabled: boolean): string {
  return translate(enabled ? 'console.state.on' : 'console.state.off')
}

function levelText({ translate }: Session, levelName: string | null): string {
  return levelName ?? translate('queue.level.none')
}

function labelFrom(words: readonly string[]): string {
  return printable(words.join(LABEL_SEPARATOR))
}

function pageFrom(session: Session): number | null {
  const [word] = session.args
  if (word === undefined) return FIRST_PAGE
  const page = Number(word)
  return Number.isSafeInteger(page) && page >= FIRST_PAGE ? page : null
}

function dispatch<Name extends string>(session: Session, actions: Readonly<Record<Name, Action>>): void {
  const parsed = parseCommandLine(session.args, Object.keys(actions) as Name[])
  if (parsed === null) return session.sayUsage()
  actions[parsed.subcommand]({ ...session, args: parsed.args })
}

function sayWhitelistStatus(session: Session): void {
  const status = session.access.status()
  session.say('console.status.whitelist', { state: stateText(session, status.whitelistEnabled), total: status.total, kinds: status.acceptedKinds.join(', ') })
  if (status.storage === StorageStatus.Unavailable) session.say('console.status.storage')
  sayStorageStatus(session.storage, status, (key, values) => { session.say(key, values) })
}

function sayQueueStatus(session: Session): void {
  const status = session.queue.status()
  session.say('console.status.queue', { state: stateText(session, status.enabled), waiting: status.waiting, occupied: status.occupied, capacity: status.capacity })
}

function sayStatus(session: Session): void {
  const { levels } = session.access.status()
  const levelNames = levels.map((level) => `${level.name}:${level.weight}`).join(LEVEL_SEPARATOR)
  sayWhitelistStatus(session)
  sayQueueStatus(session)
  session.say('console.status.priorities', { levels: levels.length === 0 ? levelText(session, null) : levelNames })
  sayDiscordStatus(session.discord, session.queue.status().enabled, (key, values) => { session.say(key, values) })
}

function switchWhitelist(session: Session, enabled: boolean): void {
  const result = session.access.setWhitelistEnabled(session.actor, enabled)
  if (!result.ok) return session.sayError(result.error)
  session.say(enabled ? 'console.whitelist.enabled' : 'console.whitelist.disabled')
}

function addToWhitelist(session: Session): void {
  const [identifier, ...words] = session.args
  if (identifier === undefined) return session.sayUsage()
  const result = session.access.addEntry(session.actor, identifier, labelFrom(words))
  if (!result.ok) return session.sayError(result.error)
  session.say('console.whitelist.added', { identifier: result.value.identifier })
}

function removeFromWhitelist(session: Session): void {
  const [identifier] = session.args
  if (identifier === undefined) return session.sayUsage()
  const result = session.access.removeEntry(session.actor, identifier)
  if (!result.ok) return session.sayError(result.error)
  session.say('console.whitelist.removed', { identifier: result.value.identifier })
}

function listWhitelist(session: Session): void {
  const page = pageFrom(session)
  if (page === null) return session.sayUsage()
  const listed = session.access.listPage(page)
  if (!listed.ok) return session.sayError(listed.error)
  const view = listed.value
  if (view.total === 0) return session.say('console.whitelist.empty')
  view.entries.forEach(({ identifier, label }) => { session.say('console.whitelist.line', { identifier, label }) })
  session.say('console.whitelist.page', { page: view.page, pageCount: view.pageCount, total: view.total })
}

function listRefused(session: Session): void {
  const refusals = session.access.recentRefusals()
  if (refusals.length === 0) return session.say('console.refused.empty')
  refusals.forEach(({ identifier, playerName }) => { session.say('console.refused.line', { identifier, playerName }) })
}

function switchQueue(session: Session, enabled: boolean): void {
  const result = session.access.setQueueEnabled(session.actor, enabled)
  if (!result.ok) return session.sayError(result.error)
  session.say(enabled ? 'console.queue.enabled' : 'console.queue.disabled')
}

function listQueue(session: Session): void {
  const page = pageFrom(session)
  if (page === null) return session.sayUsage()
  const view = session.queue.view(page)
  if (view.total === 0) return session.say('console.queue.empty')
  view.waiting.forEach((entry) => {
    session.say('console.queue.line', {
      position: entry.position,
      playerName: entry.playerName,
      level: levelText(session, entry.levelName),
      wait: formatDuration(session.translate, entry.waitedMs),
    })
  })
  session.say('console.queue.page', { page: view.page, pageCount: view.pageCount, total: view.total })
}

function listPriorities(session: Session): void {
  const page = pageFrom(session)
  if (page === null) return session.sayUsage()
  const view = session.access.priorityPage(page)
  if (view.total === 0) return session.say('console.priority.empty')
  view.entries.forEach(({ identifier, label, priority }) => {
    session.say('console.priority.line', { identifier, label, level: levelText(session, priority) })
  })
  session.say('console.priority.page', { page: view.page, pageCount: view.pageCount, total: view.total })
}

function definePriority(session: Session): void {
  const [identifier, level, ...words] = session.args
  if (identifier === undefined || level === undefined) return session.sayUsage()
  const label = words.length === 0 ? undefined : labelFrom(words)
  const result = session.access.setPriority(session.actor, identifier, level === NO_LEVEL_NAME ? null : level, label)
  if (!result.ok) return session.sayError(result.error)
  sayPriorityOutcome(session, identifier, result.value)
}

function sayPriorityOutcome(session: Session, typedIdentifier: string, entry: RecordView | null): void {
  const recordRemovedWithItsLevel = entry === null
  if (recordRemovedWithItsLevel) return session.say('console.priority.cleared', { identifier: typedIdentifier })
  if (entry.priority === null) return session.say('console.priority.cleared', { identifier: entry.identifier })
  session.say('console.priority.set', { identifier: entry.identifier, level: entry.priority })
}

function handlePriority(session: Session): void {
  const [word, ...rest] = session.args
  if (word === PriorityAction.List) listPriorities({ ...session, args: rest })
  else definePriority(session)
}

const whitelistActions: Readonly<Record<ValueOf<typeof WhitelistAction>, Action>> = {
  [WhitelistAction.Status]: sayWhitelistStatus,
  [WhitelistAction.On]: (session) => { switchWhitelist(session, true) },
  [WhitelistAction.Off]: (session) => { switchWhitelist(session, false) },
  [WhitelistAction.Add]: addToWhitelist,
  [WhitelistAction.Remove]: removeFromWhitelist,
  [WhitelistAction.List]: listWhitelist,
  [WhitelistAction.Refused]: listRefused,
}

const queueActions: Readonly<Record<ValueOf<typeof QueueAction>, Action>> = {
  [QueueAction.Status]: sayQueueStatus,
  [QueueAction.On]: (session) => { switchQueue(session, true) },
  [QueueAction.Off]: (session) => { switchQueue(session, false) },
  [QueueAction.List]: listQueue,
}

const storageActions: Readonly<Record<ValueOf<typeof StorageAction>, Action>> = {
  [StorageAction.Copy]: (session) => { runStorageCopy(session.storage, session.actor, (key, values) => { session.say(key, values) }) },
  [StorageAction.Pending]: (session) => { runStoragePending(session.storage, session.actor, session.args, (key, values) => { session.say(key, values) }) },
}

const subcommandActions: Readonly<Record<Subcommand, Action>> = {
  [Subcommand.Status]: sayStatus,
  [Subcommand.Whitelist]: (session) => { dispatch(session, whitelistActions) },
  [Subcommand.Queue]: (session) => { dispatch(session, queueActions) },
  [Subcommand.Priority]: handlePriority,
  [Subcommand.Storage]: (session) => { dispatch(session, storageActions) },
}

export const CONSOLE_SUBCOMMANDS: Readonly<Record<Subcommand, readonly string[]>> = {
  [Subcommand.Status]: [],
  [Subcommand.Whitelist]: Object.keys(whitelistActions),
  [Subcommand.Queue]: Object.keys(queueActions),
  [Subcommand.Priority]: Object.values(PriorityAction),
  [Subcommand.Storage]: Object.keys(storageActions),
}

export function registerAccessCommand(dependencies: CommandDependencies): void {
  const run = (action: Action) => (invocation: CommandInvocation): void => { action(sessionOf(dependencies, invocation)) }
  registerAdminCommand<Subcommand>({
    name: COMMAND_NAME,
    permission: ADMIN_PERMISSION,
    subcommands: {
      [Subcommand.Status]: run(subcommandActions[Subcommand.Status]),
      [Subcommand.Whitelist]: run(subcommandActions[Subcommand.Whitelist]),
      [Subcommand.Queue]: run(subcommandActions[Subcommand.Queue]),
      [Subcommand.Priority]: run(subcommandActions[Subcommand.Priority]),
      [Subcommand.Storage]: run(subcommandActions[Subcommand.Storage]),
    },
    onUsage: run((session) => { session.sayUsage() }),
    onDenied: run((session) => { session.say('console.forbidden') }),
  })
}
