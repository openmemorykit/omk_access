import { installNatives, type NativeRecorder } from '@openmemorykit/core/testing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAccessService } from '../../../src/server/application/access-service'
import { ActorKind, type Actor } from '../../../src/server/application/ports'
import { succeed } from '../../../src/server/domain/results'
import type { PlayerRecord } from '../../../src/server/domain/player-record'
import { registerAccessCommand } from '../../../src/server/infrastructure/console-command'
import { LEVELS, LICENSE_IDENTIFIER, OTHER_LICENSE, THIRD_LICENSE, fakePorts, recordOf, recordsOf, type FakePorts } from '../../support/fake-ports'
import { createQueueHarness, joinAs, serverFull, type QueueHarness } from '../../support/fake-queue-ports'
import { translateEnglish } from '../../support/translate'
import { createTranslate } from '../../../src/server/infrastructure/translate'
import { Locale } from '../../../src/server/infrastructure/locale'
import { kvpStorage } from '../../support/storage-command'
import type { StorageCommand } from '../../../src/server/infrastructure/storage-command'
import { CopyOutcome, type CopyReport } from '../../../src/server/infrastructure/storage-copy'
import { StorageKind } from '../../../src/server/infrastructure/storage-kind'

type Handler = (source: number, args: string[]) => void

const PLAYER = 5
const ADMIN_PERMISSION = 'omk_access.admin'
let recorder: NativeRecorder
let handler: Handler
let allowed: boolean
let lines: string[]
let ports: FakePorts
let queue: QueueHarness
let mappedRoles: number | null
const discordStatus = { mappedRoleCount: (): number | null => mappedRoles }
const logSpy = vi.spyOn(console, 'log')

function setup(records: readonly PlayerRecord[] = [], settings = { whitelistEnabled: false, queueEnabled: false }, translate = translateEnglish, storage: StorageCommand = kvpStorage): void {
  ports = fakePorts({ records, settings })
  queue = createQueueHarness()
  queue.service.setEnabled(true)
  recorder = installNatives({
    RegisterCommand: (_name: string, registered: Handler) => { handler = registered },
    IsPlayerAceAllowed: () => allowed,
    TriggerClientEvent: () => undefined,
  })
  registerAccessCommand({ access: createAccessService(ports), queue: queue.service, identity: ports.identity, translate, storage, discord: discordStatus })
}

function run(line: string, source = 0): string[] {
  lines.length = 0
  handler(source, line.split(' ').filter((word) => word.length > 0))
  return [...lines]
}

beforeEach(() => {
  allowed = true
  mappedRoles = null
  lines = []
  logSpy.mockImplementation((line: string) => { lines.push(line) })
  setup()
})

afterEach(() => {
  recorder.restore()
  logSpy.mockReset()
})

describe('registration', () => {
  it('registers omk_access as a non restricted command, the right being checked by core', () => {
    expect(recorder.callsOf('RegisterCommand')[0]?.[0]).toBe('omk_access')
    expect(recorder.callsOf('RegisterCommand')[0]?.[2]).toBe(false)
  })

  it('lets the console in without asking the ACE', () => {
    allowed = false
    expect(run('status')).toHaveLength(4)
    expect(recorder.callsOf('IsPlayerAceAllowed')).toEqual([])
  })

  it('asks omk_access.admin for a player and refuses without it, changing nothing', () => {
    allowed = false
    expect(run(`whitelist add ${LICENSE_IDENTIFIER}`, PLAYER)).toEqual(['Missing permission omk_access.admin.'])
    expect(recorder.callsOf('IsPlayerAceAllowed')).toEqual([[String(PLAYER), ADMIN_PERMISSION]])
    expect(ports.repository.calls).toEqual([])
  })

  it('lets an administrator in and names them in the journal', () => {
    run(`whitelist add ${LICENSE_IDENTIFIER}`, PLAYER)
    expect(ports.log.changes()).toEqual([{ actor: { kind: ActorKind.Player, source: PLAYER, name: `Player ${PLAYER}` }, change: { kind: 'added', identifier: LICENSE_IDENTIFIER } }])
  })

  it('names the console in the journal', () => {
    run(`whitelist add ${LICENSE_IDENTIFIER}`)
    expect(ports.log.changes()[0]?.actor).toEqual({ kind: ActorKind.Console })
  })

  it('answers the French texts with the French translation', () => {
    setup([], { whitelistEnabled: false, queueEnabled: false }, createTranslate(Locale.French))
    expect(run('whitelist on', PLAYER)).toEqual(['Erreur : La liste blanche est vide.'])
  })
})

describe('usage', () => {
  it.each([
    [''], ['nope'], ['whitelist'], ['whitelist nope'], ['whitelist add'], ['whitelist remove'], ['whitelist list abc'], ['whitelist list 0'],
    ['queue'], ['queue nope'], ['queue list abc'], ['priority'], ['priority list abc'], [`priority ${LICENSE_IDENTIFIER}`],
  ])('prints the help for "%s"', (line) => {
    const out = run(line)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatch(/^Usage: omk_access status/)
  })
})

describe('status', () => {
  it('prints the whitelist, the queue and the levels', () => {
    ports.config.levels = LEVELS
    expect(run('status')).toEqual([
      'Whitelist: disabled, 0 records, accepted kinds: license.',
      'Queue: enabled, 0 waiting, 0/48 places.',
      'Priority levels: staff:100 vip:50.',
      'Discord: off.',
    ])
  })

  it('says none when no level is configured', () => {
    ports.config.levels = []
    expect(run('status')[2]).toBe('Priority levels: none.')
  })

  it('adds the storage line when the storage is unavailable', () => {
    ports = fakePorts()
    ports.repository.loadFailure = new Error('unreadable')
    registerAccessCommand({ access: createAccessService(ports), queue: queue.service, identity: ports.identity, translate: translateEnglish, storage: kvpStorage, discord: discordStatus })
    expect(run('status')).toContain('Storage unavailable: fix it, then restart the resource.')
  })
})

describe('whitelist', () => {
  it('status prints the whitelist line only', () => {
    setup([recordOf(LICENSE_IDENTIFIER)], { whitelistEnabled: true, queueEnabled: false })
    expect(run('whitelist status')).toEqual(['Whitelist: enabled, 1 records, accepted kinds: license.'])
  })

  it('adds an identifier with a label of three words joined by a space', () => {
    expect(run(`whitelist add ${LICENSE_IDENTIFIER} Alex the Great`)).toEqual([`Added: ${LICENSE_IDENTIFIER}`])
    expect(ports.repository.calls[0]).toMatchObject({ record: { identifier: LICENSE_IDENTIFIER, label: 'Alex the Great', allowed: true } })
  })

  it('adds without a label', () => {
    run(`whitelist add ${LICENSE_IDENTIFIER}`)
    expect(ports.repository.calls[0]).toMatchObject({ record: { label: '' } })
  })

  it('neutralises the label before the service, and keeps it past 32 characters so the service can refuse it', () => {
    run(`whitelist add ${LICENSE_IDENTIFIER} ^1Evil‮name`)
    expect(ports.repository.calls[0]).toMatchObject({ record: { label: '^ 1Evil name' } })
    const long = 'x'.repeat(40)
    expect(run(`whitelist add ${OTHER_LICENSE} ${long}`)).toEqual(['Error: Label too long.'])
  })

  it('translates an invalid identifier, a kind not accepted and a duplicate', () => {
    expect(run('whitelist add not-an-id')).toEqual(['Error: Invalid identifier format.'])
    expect(run('whitelist add discord:123456789012345678')).toEqual(['Error: This kind of identifier is not accepted.'])
    run(`whitelist add ${LICENSE_IDENTIFIER}`)
    expect(run(`whitelist add ${LICENSE_IDENTIFIER}`)).toEqual(['Error: Already in the whitelist.'])
  })

  it('removes an identifier, and says when it is not found', () => {
    run(`whitelist add ${LICENSE_IDENTIFIER}`)
    expect(run(`whitelist remove ${LICENSE_IDENTIFIER.toUpperCase()}`)).toEqual([`Removed: ${LICENSE_IDENTIFIER}`])
    expect(run(`whitelist remove ${LICENSE_IDENTIFIER}`)).toEqual(['Error: Record not found.'])
  })

  it('prints the identifier the access service normalized, without normalizing it again', () => {
    const normalized = `license:${'b'.repeat(40)}`
    const removals: string[] = []
    const counting = {
      ...createAccessService(ports),
      removeEntry: (_actor: Actor, identifier: string) => {
        removals.push(identifier)
        return succeed({ identifier: normalized, record: null })
      },
    }
    registerAccessCommand({ access: counting, queue: queue.service, identity: ports.identity, translate: translateEnglish, storage: kvpStorage, discord: discordStatus })
    expect(run(`whitelist remove ${LICENSE_IDENTIFIER.toUpperCase()}`)).toEqual([`Removed: ${normalized}`])
    expect(removals).toEqual([LICENSE_IDENTIFIER.toUpperCase()])
  })

  it('turns the whitelist on and off, the console being allowed on an empty list', () => {
    expect(run('whitelist on')).toEqual(['Whitelist enabled.'])
    expect(run('whitelist off')).toEqual(['Whitelist disabled.'])
  })

  it('refuses to turn an empty whitelist on for a player', () => {
    expect(run('whitelist on', PLAYER)).toEqual(['Error: The whitelist is empty.'])
  })

  it('says when the storage is unavailable', () => {
    ports = fakePorts()
    ports.repository.loadFailure = new Error('unreadable')
    registerAccessCommand({ access: createAccessService(ports), queue: queue.service, identity: ports.identity, translate: translateEnglish, storage: kvpStorage, discord: discordStatus })
    expect(run('whitelist on')).toEqual(['Error: Storage unavailable.'])
    expect(run('whitelist list')).toEqual(['Error: Storage unavailable.'])
  })

  it('lists a page with the full identifiers, then the page line', () => {
    setup([recordOf(LICENSE_IDENTIFIER, { label: 'Alex', addedAt: 1 }), recordOf(OTHER_LICENSE, { label: '', addedAt: 2 })])
    expect(run('whitelist list')).toEqual([`${LICENSE_IDENTIFIER} Alex`, OTHER_LICENSE, 'Page 1 of 1, 2 records.'])
  })

  it('lists the second page', () => {
    setup(recordsOf(51))
    const out = run('whitelist list 2')
    expect(out).toHaveLength(2)
    expect(out.at(-1)).toBe('Page 2 of 2, 51 records.')
  })

  it('says when the whitelist is empty', () => {
    expect(run('whitelist list')).toEqual(['The whitelist is empty.'])
  })

  it('neutralises the labels it prints', () => {
    setup([recordOf(LICENSE_IDENTIFIER, { label: '^1Evil\nlabel' })])
    expect(run('whitelist list')[0]).toBe(`${LICENSE_IDENTIFIER} ^ 1Evil label`)
  })

  it('lists the refused attempts, neutralised, or says there is none', () => {
    expect(run('whitelist refused')).toEqual(['No refused attempt.'])
    setup([], { whitelistEnabled: true, queueEnabled: false })
    ports.identity.identifiers.set(PLAYER, [LICENSE_IDENTIFIER])
    const service = createAccessService(ports)
    service.checkConnection(PLAYER, '^1Evil\nname')
    registerAccessCommand({ access: service, queue: queue.service, identity: ports.identity, translate: translateEnglish, storage: kvpStorage, discord: discordStatus })
    expect(run('whitelist refused')).toEqual([`${LICENSE_IDENTIFIER} ^ 1Evil name`])
  })
})

describe('priority', () => {
  it('gives a level with a label of three words', () => {
    expect(run(`priority ${LICENSE_IDENTIFIER} vip Alex the Great`)).toEqual([`Priority of ${LICENSE_IDENTIFIER}: vip`])
    expect(ports.repository.calls[0]).toMatchObject({ record: { identifier: LICENSE_IDENTIFIER, priority: 'vip', label: 'Alex the Great', allowed: false } })
  })

  it('removes a level with none, keeping the label when none is given', () => {
    run(`whitelist add ${LICENSE_IDENTIFIER} Alex`)
    run(`priority ${LICENSE_IDENTIFIER} vip`)
    expect(run(`priority ${LICENSE_IDENTIFIER} none`)).toEqual([`Priority of ${LICENSE_IDENTIFIER} removed.`])
    expect(ports.repository.calls.at(-1)).toMatchObject({ record: { priority: null, label: 'Alex', allowed: true } })
  })

  it('prints a removed level of a record that was only prioritised', () => {
    run(`priority ${LICENSE_IDENTIFIER} vip`)
    expect(run(`priority ${LICENSE_IDENTIFIER} none`)).toEqual([`Priority of ${LICENSE_IDENTIFIER} removed.`])
  })

  it('translates an unknown level, an invalid identifier and an absent record', () => {
    expect(run(`priority ${LICENSE_IDENTIFIER} gold`)).toEqual(['Error: Unknown priority level.'])
    expect(run('priority nope vip')).toEqual(['Error: Invalid identifier format.'])
    expect(run(`priority ${THIRD_LICENSE} none`)).toEqual(['Error: Record not found.'])
  })

  it('neutralises the label before the service', () => {
    run(`priority ${LICENSE_IDENTIFIER} vip ^1Evil`)
    expect(ports.repository.calls[0]).toMatchObject({ record: { label: '^ 1Evil' } })
  })

  it('lists the records with a level, with the page line', () => {
    run(`priority ${LICENSE_IDENTIFIER} vip Alex`)
    expect(run('priority list')).toEqual([`${LICENSE_IDENTIFIER} Alex vip`, 'Page 1 of 1, 1 records with a level.'])
  })

  it('lists page 2 and says when nobody has a level', () => {
    expect(run('priority list')).toEqual(['Nobody has a priority level.'])
    setup(recordsOf(51, { allowed: false, priority: 'vip' }))
    expect(run('priority list 2').at(-1)).toBe('Page 2 of 2, 51 records with a level.')
  })
})

describe('queue', () => {
  it('prints the queue status', () => {
    expect(run('queue status')).toEqual(['Queue: enabled, 0 waiting, 0/48 places.'])
  })

  it('turns the queue on and off through the access service', () => {
    expect(run('queue on')).toEqual(['Queue enabled.'])
    expect(ports.log.changes().at(-1)?.change).toEqual({ kind: 'queueEnabled', enabled: true })
    expect(run('queue off')).toEqual(['Queue disabled.'])
    expect(ports.queueSwitch.applied).toEqual([false, true, false])
  })

  it('says when the storage is unavailable', () => {
    ports = fakePorts()
    ports.repository.loadFailure = new Error('unreadable')
    registerAccessCommand({ access: createAccessService(ports), queue: queue.service, identity: ports.identity, translate: translateEnglish, storage: kvpStorage, discord: discordStatus })
    expect(run('queue on')).toEqual(['Error: Storage unavailable.'])
  })

  it('says when nobody waits', () => {
    expect(run('queue list')).toEqual(['Nobody is waiting.'])
  })

  it('lists who waits with the level and the wait, neutralised', () => {
    serverFull(queue)
    joinAs(queue, 1, { playerName: 'Alex', priorities: ['vip'] })
    joinAs(queue, 2, { playerName: '^1Evil\nname' })
    queue.clock.advance(260_000)
    expect(run('queue list')).toEqual(['1. Alex (vip) 4 min 20 s', '2. ^ 1Evil name (none) 4 min 20 s', 'Page 1 of 1, 2 waiting.'])
  })

  it('lists a second page', () => {
    serverFull(queue)
    for (let source = 1; source <= 51; source += 1) joinAs(queue, source)
    const out = run('queue list 2')
    expect(out).toHaveLength(2)
    expect(out.at(-1)).toBe('Page 2 of 2, 51 waiting.')
  })
})

describe('storage', () => {
  function storageAnswering(report: CopyReport, kind: StorageKind = StorageKind.Kvp): StorageCommand & { actors: unknown[] } {
    const actors: unknown[] = []
    return { kind, actors, copy: (actor) => { actors.push(actor); return Promise.resolve(report) }, pending: kvpStorage.pending }
  }

  const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

  it('runs the copy from the console and says how many records it copied', async () => {
    const storage = storageAnswering({ outcome: CopyOutcome.Done, count: 3 })
    recorder.restore()
    setup([], undefined, translateEnglish, storage)
    run('storage copy')
    await settle()
    expect(storage.actors).toEqual([{ kind: ActorKind.Console }])
    expect(lines).toEqual(['Copy done: 3 records and the settings. Set omk_access_storage to mysql and restart omk_access.'])
  })

  it('hands the player who has the right to the copy, which refuses him', async () => {
    const storage = storageAnswering({ outcome: CopyOutcome.RefusedPlayer })
    recorder.restore()
    setup([], undefined, translateEnglish, storage)
    run('storage copy', PLAYER)
    await settle()
    expect(storage.actors).toEqual([{ kind: ActorKind.Player, source: PLAYER, name: `Player ${PLAYER}` }])
  })

  it('hands the player and the words after pending to the journal command, which answers him', async () => {
    const calls: unknown[] = []
    const pending: StorageCommand['pending'] = {
      count: () => 0,
      run: (actor, args, say) => { calls.push({ actor, args }); say('storage.pendingRefusedPlayer'); return Promise.resolve() },
    }
    recorder.restore()
    setup([], undefined, translateEnglish, { ...kvpStorage, pending })
    run('storage pending drop 1', PLAYER)
    await settle()
    expect(calls).toEqual([{ actor: { kind: ActorKind.Player, source: PLAYER, name: `Player ${PLAYER}` }, args: ['drop', '1'] }])
    expect(lines).toEqual(['The journal commands run from the server console only.'])
  })

  it.each<[CopyReport, string]>([
    [{ outcome: CopyOutcome.RefusedPlayer }, 'The copy runs from the server console only.'],
    [{ outcome: CopyOutcome.RefusedAlreadyMysql }, 'Copy refused: the storage is already mysql. Run the copy with omk_access_storage set to kvp.'],
    [{ outcome: CopyOutcome.RefusedNoDatabase }, 'Copy refused: oxmysql is not started.'],
    [{ outcome: CopyOutcome.RefusedFrozen }, 'Copy refused: an earlier copy froze the storage until omk_access restarts.'],
    [{ outcome: CopyOutcome.RefusedNotEmpty }, 'Copy refused: omk_access_records already holds a row.'],
    [{ outcome: CopyOutcome.RefusedTooLong, identifier: LICENSE_IDENTIFIER }, `Copy refused, nothing written: the record ${LICENSE_IDENTIFIER} does not fit the table columns.`],
    [{ outcome: CopyOutcome.Failed, error: 'the transaction was rolled back' }, 'Copy failed, nothing written: the transaction was rolled back. Writes are open again.'],
    [{ outcome: CopyOutcome.Unknown }, 'Copy outcome unknown: check omk_access_records. Writes stay frozen until omk_access restarts.'],
  ])('says the outcome %o in one line', async (report, line) => {
    recorder.restore()
    setup([], undefined, translateEnglish, storageAnswering(report))
    run('storage copy')
    await settle()
    expect(lines).toEqual([line])
  })

  it('says a copy that throws as a failed copy', async () => {
    recorder.restore()
    setup([], undefined, translateEnglish, { kind: StorageKind.Kvp, copy: () => Promise.reject(new Error('GetResourceState failed')), pending: kvpStorage.pending })
    run('storage copy')
    await settle()
    expect(lines).toEqual(['Copy failed, nothing written: Error: GetResourceState failed. Writes are open again.'])
  })

  it('shows the writes waiting for the database in the status, in mysql only', () => {
    recorder.restore()
    setup([], undefined, translateEnglish, storageAnswering({ outcome: CopyOutcome.Unknown }, StorageKind.Mysql))
    ports.writeBacklog.count = 2
    expect(run('status')).toContain('Storage: mysql, 2 database writes waiting.')
    recorder.restore()
    setup()
    ports.writeBacklog.count = 2
    expect(run('status').some((line) => line.startsWith('Storage: mysql'))).toBe(false)
  })

  it('answers the usage for an unknown storage action', () => {
    expect(run('storage wipe')).toHaveLength(1)
  })
})

describe('Discord status (task 12)', () => {
  it('says on, with the number of mapped roles, while the Discord settings are valid and the queue is on', () => {
    mappedRoles = 2
    expect(run('status')).toContain('Discord: on (2 roles mapped).')
  })

  it('says off while the queue is off, even with valid Discord settings', () => {
    mappedRoles = 2
    queue.service.setEnabled(false)
    expect(run('status')).toContain('Discord: off.')
  })
})
