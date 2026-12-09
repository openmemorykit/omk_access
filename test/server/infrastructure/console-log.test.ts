import { describe, expect, it } from 'vitest'
import { UNREADABLE_ERROR } from '../../../src/server/infrastructure/error-text'
import { ActorKind, ChangeKind, type Actor } from '../../../src/server/application/ports'
import { AdmissionKind } from '../../../src/server/domain/admission-decision'
import { Locale } from '../../../src/server/infrastructure/locale'
import { createAccessLog, createConfigWarnings, createQueueLog } from '../../../src/server/infrastructure/console-log'
import { StorageFrozenError } from '../../../src/server/infrastructure/storage-freeze'
import { createTranslate } from '../../../src/server/infrastructure/translate'
import { LICENSE_IDENTIFIER, ManualClock, OTHER_LICENSE } from '../../support/fake-ports'

const HOSTILE = '^1Evil\nname‮x'
const NEUTRAL = '^ 1Evil name x'
const PLAYER_ACTOR: Actor = { kind: ActorKind.Player, source: 7, name: 'Sam' }
const CONSOLE_ACTOR: Actor = { kind: ActorKind.Console }

function accessLogging(locale: typeof Locale[keyof typeof Locale] = Locale.English, clock = new ManualClock()): { lines: string[], log: ReturnType<typeof createAccessLog> } {
  const lines: string[] = []
  return { lines, log: createAccessLog((line) => { lines.push(line) }, createTranslate(locale), clock) }
}

function queueLogging(): { lines: string[], log: ReturnType<typeof createQueueLog> } {
  const lines: string[] = []
  return { lines, log: createQueueLog((line) => { lines.push(line) }, createTranslate(Locale.English)) }
}

describe('access log: decisions (I6)', () => {
  it('writes one line per kind of decision', () => {
    const { log, lines } = accessLogging()
    log.decision({ kind: AdmissionKind.Open }, 'Alex')
    log.decision({ kind: AdmissionKind.Admitted, matched: LICENSE_IDENTIFIER }, 'Alex')
    log.decision({ kind: AdmissionKind.Bypassed }, 'Alex')
    log.decision({ kind: AdmissionKind.Refused, shownIdentifier: OTHER_LICENSE }, 'Alex')
    log.decision({ kind: AdmissionKind.Refused, shownIdentifier: null }, 'Alex')
    log.decision({ kind: AdmissionKind.Unavailable }, 'Alex')
    expect(lines).toEqual([
      'Alex connects (whitelist disabled).',
      `Alex admitted (${LICENSE_IDENTIFIER}).`,
      'Alex admitted by the bypass right.',
      `Alex refused (${OTHER_LICENSE}).`,
      'Alex refused (no accepted identifier).',
      'Alex refused: access control unavailable.',
    ])
  })

  it('neutralises a hostile player name', () => {
    const { log, lines } = accessLogging()
    log.decision({ kind: AdmissionKind.Open }, HOSTILE)
    expect(lines).toEqual([`${NEUTRAL} connects (whitelist disabled).`])
  })

  it('counts repeated refusals with the times sign, with or without an identifier', () => {
    const { log, lines } = accessLogging()
    log.repeatedRefusals(LICENSE_IDENTIFIER, 5)
    log.repeatedRefusals(null, 2)
    expect(lines).toEqual([
      `${LICENSE_IDENTIFIER} refused again ×5 in the last minute.`,
      'no accepted identifier refused again ×2 in the last minute.',
    ])
  })

  it('counts repeated unavailable refusals with the times sign', () => {
    const { log, lines } = accessLogging()
    log.repeatedUnavailable(49)
    expect(lines).toEqual(['Refused again ×49 in the last minute: access control unavailable.'])
  })
})

describe('access log: changes (I6)', () => {
  it.each([
    [{ kind: ChangeKind.Added, identifier: LICENSE_IDENTIFIER }, `added ${LICENSE_IDENTIFIER} to the whitelist.`],
    [{ kind: ChangeKind.Removed, identifier: LICENSE_IDENTIFIER }, `removed ${LICENSE_IDENTIFIER} from the whitelist.`],
    [{ kind: ChangeKind.Priority, identifier: LICENSE_IDENTIFIER, priority: 'vip' }, `set the priority of ${LICENSE_IDENTIFIER} to vip.`],
    [{ kind: ChangeKind.Priority, identifier: LICENSE_IDENTIFIER, priority: null }, `removed the priority of ${LICENSE_IDENTIFIER}.`],
    [{ kind: ChangeKind.RecordRemoved, identifier: LICENSE_IDENTIFIER }, `removed the record of ${LICENSE_IDENTIFIER}.`],
    [{ kind: ChangeKind.WhitelistEnabled, enabled: true }, 'enabled the whitelist.'],
    [{ kind: ChangeKind.WhitelistEnabled, enabled: false }, 'disabled the whitelist.'],
    [{ kind: ChangeKind.QueueEnabled, enabled: true }, 'enabled the queue.'],
    [{ kind: ChangeKind.QueueEnabled, enabled: false }, 'disabled the queue.'],
  ] as const)('names the console as the actor of %j', (change, text) => {
    const { log, lines } = accessLogging()
    log.change(CONSOLE_ACTOR, change)
    expect(lines).toEqual([`console ${text}`])
  })

  it('names a player with the source, in French too', () => {
    const { log, lines } = accessLogging(Locale.French)
    log.change(PLAYER_ACTOR, { kind: ChangeKind.Added, identifier: LICENSE_IDENTIFIER })
    expect(lines).toEqual([`Sam (#7) a ajouté ${LICENSE_IDENTIFIER} à la liste blanche.`])
  })

  it('neutralises a hostile actor name', () => {
    const { log, lines } = accessLogging()
    log.change({ kind: ActorKind.Player, source: 3, name: HOSTILE }, { kind: ChangeKind.QueueEnabled, enabled: true })
    expect(lines).toEqual([`${NEUTRAL} (#3) enabled the queue.`])
  })

  it('writes a storage failure with the message, an Error or not, neutralised', () => {
    const { log, lines } = accessLogging()
    log.storageFailure(new Error('Unreadable value in the KVP, key settings'))
    log.storageFailure('boom^1\n')
    expect(lines).toEqual(['Storage failure: Unreadable value in the KVP, key settings', 'Storage failure: boom^ 1'])
  })

  it('writes a frozen storage in the language of the log, naming the resource (t5 M1)', () => {
    const french = accessLogging(Locale.French)
    french.log.storageFailure(new StorageFrozenError())
    expect(french.lines).toEqual(["Écriture refusée : le stockage est gelé par la copie vers MySQL jusqu'au redémarrage d'omk_access."])
    const english = accessLogging()
    english.log.storageFailure(new StorageFrozenError())
    expect(english.lines).toEqual(['Write refused: the storage is frozen by the copy to MySQL until omk_access restarts.'])
  })

  it('keeps the whole key of a storage failure, even for an identifier of the longest kind', () => {
    const { log, lines } = accessLogging()
    const key = `player:discord:${'1'.repeat(66)}`
    log.storageFailure(new Error(`Unreadable value in the KVP, key ${key}`))
    log.storageFailure(Object.create(null))
    expect(lines).toEqual([`Storage failure: Unreadable value in the KVP, key ${key}`, `Storage failure: ${UNREADABLE_ERROR}`])
  })
})

describe('queue log (I6)', () => {
  it('writes one line per method', () => {
    const { log, lines } = queueLogging()
    log.waiting('Alex', 3, 12, false)
    log.admitted('Alex', 260_000)
    log.full('Alex')
    log.repeatedFull(7)
    log.restarted(4)
    log.replaced('Alex')
    log.refusedAtAdmission('Alex')
    expect(lines).toEqual([
      'Alex waits in the queue: 3 of 12.',
      'Alex admitted from the queue after 4 min 20 s.',
      'Alex refused: the queue is full.',
      'Queue full again ×7 in the last minute.',
      'Queue stopped: 4 waiting players sent back.',
      'Alex replaced an older connection of the same player.',
      'Alex refused at admission by the whitelist.',
    ])
  })

  it('makes a waiting line recognisable when the player returns to the front', () => {
    const { log, lines } = queueLogging()
    log.waiting('Alex', 1, 5, true)
    expect(lines).toEqual(['Alex waits in the queue, back at the front after a connection loss: 1 of 5.'])
    expect(lines[0]).not.toBe('Alex waits in the queue: 1 of 5.')
  })

  it('neutralises hostile names in every line', () => {
    const { log, lines } = queueLogging()
    log.waiting(HOSTILE, 1, 1, false)
    log.admitted(HOSTILE, 1000)
    log.full(HOSTILE)
    log.replaced(HOSTILE)
    log.refusedAtAdmission(HOSTILE)
    expect(lines).toHaveLength(5)
    lines.forEach((line) => {
      expect(line).toContain(NEUTRAL)
      expect(line).not.toMatch(/[\n‮]|\^\d/)
    })
  })

  it('cuts a very long name and never keeps half a surrogate pair', () => {
    const { log, lines } = queueLogging()
    log.full(`${'a'.repeat(99)}\u{1F600}${'b'.repeat(50)}`)
    expect(lines[0]).toBe(`${'a'.repeat(99)} refused: the queue is full.`)
  })
})

describe('config warnings', () => {
  it('writes a line for each kind of warning, neutralised', () => {
    const lines: string[] = []
    const warnings = createConfigWarnings((line) => { lines.push(line) }, createTranslate(Locale.English))
    warnings.invalidValue('omk_access_queue_slots', 'abc^1\n')
    warnings.priorityRejected('x:0')
    warnings.kindRejected('ip')
    warnings.unknownStorageKind('MySQL^2')
    warnings.invalidLink('http://example.invalid^3')
    expect(lines).toEqual([
      'Convar omk_access_queue_slots has an invalid value, default used: abc^ 1',
      'Priority pair rejected: x:0',
      'Identifier kind rejected: ip',
      'Convar omk_access_storage has an unknown value: MySQL^ 2. Allowed values: kvp, mysql. Connections are refused until it is fixed and omk_access restarts.',
      'Convar omk_access_queue_link must be an https:// address of at most 200 characters, ignored: http://example.invalid^ 3',
    ])
  })
})

describe('storage lines', () => {
  it('writes one line per storage event', () => {
    const { log, lines } = accessLogging()
    log.storageWait(45_000)
    log.storageSlow(20_000)
    log.storageCopyNeeded()
    log.storagePendingAtStop(2)
    log.storageKeysMaybeCut('pending:')
    expect(lines).toEqual([
      'Waiting for oxmysql to start, at most 45 s.',
      'A database write has not answered within 20 s; the next writes wait for it.',
      'The MySQL tables are empty but the KVP holds data: connections are refused. Set omk_access_storage to kvp, restart omk_access, run omk_access storage copy, set omk_access_storage to mysql, restart omk_access.',
      'Stopped with 2 database writes waiting: they stay in the KVP journal and are sent at the next start.',
      'The KVP search for pending: returned 10000 keys, its maximum: the list may be cut and some entries missing.',
    ])
  })

  it('writes a failed database write with its delay and its neutralised error, once a minute at most', () => {
    const clock = new ManualClock()
    const { log, lines } = accessLogging(Locale.English, clock)
    log.storageRetry(new Error('Deadlock^1\nfound'), 1000)
    log.storageRetry(new Error('Deadlock found'), 2000)
    clock.advance(60_000)
    log.storageRetry('server has gone away', 4000)
    expect(lines).toEqual([
      'Database write failed, next try in 1 s: Deadlock^ 1 found',
      'Database write failed, next try in 4 s: server has gone away',
    ])
  })

  it('writes the admin status signal failure with its error, once a minute at most', () => {
    const clock = new ManualClock()
    const { log, lines } = accessLogging(Locale.English, clock)
    log.adminStatusSignalFailed(new Error('emitToClient is unavailable'))
    log.adminStatusSignalFailed(new Error('again'))
    clock.advance(60_000)
    log.adminStatusSignalFailed('later')
    expect(lines).toEqual([
      'The admin status signal could not be sent: emitToClient is unavailable. Players already connected are not asked to refresh their Access entry; later group changes still are.',
      'The admin status signal could not be sent: later. Players already connected are not asked to refresh their Access entry; later group changes still are.',
    ])
  })

  it('writes the storage lines in French', () => {
    const { log, lines } = accessLogging(Locale.French)
    log.storagePendingAtStop(3)
    expect(lines).toEqual(['Arrêt avec 3 écritures en base en attente : elles restent dans le journal du KVP et partent au prochain démarrage.'])
  })
})
