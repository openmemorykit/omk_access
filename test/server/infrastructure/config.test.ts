import { convarChoice, convarInteger } from '@openmemorykit/core/shared'
import { describe, expect, it } from 'vitest'
import { Convar, createConfig, createPolledWarningMemory, readLocale, readPolled, readPolledReporting, type Config } from '../../../src/server/infrastructure/config'
import { Locale } from '../../../src/server/infrastructure/locale'
import { StorageKind } from '../../../src/server/infrastructure/storage-kind'
import { RECONNECT_GRACE_DEFAULT_MS } from '../../../src/shared'
import { RecordingWarnings, createFakeConvars, type FakeConvars } from '../../support/fake-fivem-config'

interface ConfigFixture {
  readonly convars: FakeConvars
  readonly warnings: RecordingWarnings
  readonly config: Config
}

function configOf(initial: Record<string, string> = {}): ConfigFixture {
  const convars = createFakeConvars(initial)
  const warnings = new RecordingWarnings()
  return { convars, warnings, config: createConfig(convars.source, warnings) }
}

describe('config: identifiers and contact', () => {
  it('accepts license alone when the convar is absent', () => {
    const { config, warnings } = configOf()
    expect(config.acceptedKinds()).toEqual(['license'])
    expect(warnings.lines).toEqual([])
  })

  it('reads kinds separated by spaces or commas, lowercased, without duplicates', () => {
    const { config } = configOf({ [Convar.Identifiers]: 'License, discord  steam,discord' })
    expect(config.acceptedKinds()).toEqual(['license', 'discord', 'steam'])
  })

  it('rejects an unknown kind with one line, and falls back to license when none is left', () => {
    const { config, warnings } = configOf({ [Convar.Identifiers]: 'ip xbl' })
    expect(config.acceptedKinds()).toEqual(['license'])
    expect(config.acceptedKinds()).toEqual(['license'])
    expect(warnings.lines).toEqual(['kind ip', 'kind xbl'])
  })

  it('keeps the valid kinds around a rejected one', () => {
    const { config, warnings } = configOf({ [Convar.Identifiers]: 'discord ip' })
    expect(config.acceptedKinds()).toEqual(['discord'])
    expect(warnings.lines).toEqual(['kind ip'])
  })

  it('reads the contact phrase neutralised, empty when absent', () => {
    expect(configOf().config.contactLine()).toBe('')
    expect(configOf({ [Convar.Contact]: '  Ask ^1us\non chat  ' }).config.contactLine()).toBe('Ask ^ 1us on chat')
  })
})

describe('config: priority levels', () => {
  it('is empty without the convar', () => {
    expect(configOf().config.priorityLevels()).toEqual([])
  })

  it('parses the pairs, strongest first, and reads both ports from the same convar', () => {
    const { config } = configOf({ [Convar.Priorities]: 'vip:50 staff:100' })
    expect(config.priorityLevels()).toEqual([{ name: 'staff', weight: 100 }, { name: 'vip', weight: 50 }])
    expect(config.levels()).toEqual(config.priorityLevels())
  })

  it('writes one line per rejected pair, once for as long as the value stays the same', () => {
    const { config, warnings, convars } = configOf({ [Convar.Priorities]: 'vip:50 bad vip:60 none:5 x:0' })
    expect(config.levels()).toEqual([{ name: 'vip', weight: 50 }])
    config.levels()
    expect(warnings.lines).toEqual(['priority bad', 'priority vip:60', 'priority none:5', 'priority x:0'])
    convars.set(Convar.Priorities, 'vip:50 oops')
    config.levels()
    expect(warnings.lines.at(-1)).toBe('priority oops')
    expect(warnings.lines).toHaveLength(5)
  })

  it('reads a changed convar at the next call, without restart', () => {
    const { config, convars } = configOf({ [Convar.Priorities]: 'vip:50' })
    expect(config.levels()).toHaveLength(1)
    convars.set(Convar.Priorities, 'vip:50 staff:100')
    expect(config.levels()).toHaveLength(2)
    convars.unset(Convar.Priorities)
    expect(config.levels()).toEqual([])
  })
})

describe('config: queue slots', () => {
  it.each([['1', 1], ['48', 48], ['2048', 2048]])('reads %s', (raw, expected) => {
    expect(configOf({ [Convar.QueueSlots]: raw }).config.slots()).toBe(expected)
  })

  it.each(['0', '2049', 'abc', '-3', '1.5'])('turns %s into null with one line', (raw) => {
    const { config, warnings } = configOf({ [Convar.QueueSlots]: raw })
    expect(config.slots()).toBeNull()
    expect(config.slots()).toBeNull()
    expect(warnings.lines).toEqual([`invalid ${Convar.QueueSlots} ${raw}`])
  })

  it('is null without the convar and reads a changed one at the next call', () => {
    const { config, convars, warnings } = configOf()
    expect(config.slots()).toBeNull()
    convars.set(Convar.QueueSlots, '4')
    expect(config.slots()).toBe(4)
    convars.set(Convar.QueueSlots, 'abc')
    expect(config.slots()).toBeNull()
    convars.set(Convar.QueueSlots, '4')
    expect(config.slots()).toBe(4)
    convars.set(Convar.QueueSlots, 'abc')
    expect(config.slots()).toBeNull()
    expect(warnings.lines).toHaveLength(2)
  })
})

describe('config: queue message', () => {
  it('is empty without the convar', () => {
    expect(configOf().config.extraMessage()).toBe('')
  })

  it('neutralises colour codes and line breaks', () => {
    const { config } = configOf({ [Convar.QueueMessage]: 'Join ^1us\nnow' })
    expect(config.extraMessage()).toBe('Join ^ 1us now')
  })

  it('never keeps half a surrogate pair at the cut', () => {
    const { config } = configOf({ [Convar.QueueMessage]: `${'a'.repeat(199)}\u{1F600}` })
    expect(config.extraMessage()).toBe('a'.repeat(199))
  })

  it('reads a changed message at the next call', () => {
    const { config, convars } = configOf({ [Convar.QueueMessage]: 'one' })
    expect(config.extraMessage()).toBe('one')
    convars.set(Convar.QueueMessage, 'two')
    expect(config.extraMessage()).toBe('two')
  })
})

describe('config: reconnect grace', () => {
  it('defaults to 180 seconds', () => {
    expect(configOf().config.reconnectGraceMs()).toBe(RECONNECT_GRACE_DEFAULT_MS)
  })

  it.each([['0', 0], ['60', 60_000], ['900', 900_000]])('reads %s seconds', (raw, expected) => {
    const { config, warnings } = configOf({ [Convar.ReconnectGrace]: raw })
    expect(config.reconnectGraceMs()).toBe(expected)
    expect(warnings.lines).toEqual([])
  })

  it.each(['-1', '901', 'abc'])('turns %s into the default with one line', (raw) => {
    const { config, warnings } = configOf({ [Convar.ReconnectGrace]: raw })
    expect(config.reconnectGraceMs()).toBe(RECONNECT_GRACE_DEFAULT_MS)
    expect(warnings.lines).toEqual([`invalid ${Convar.ReconnectGrace} ${raw}`])
  })

  it('reads a changed convar at the next call', () => {
    const { config, convars } = configOf({ [Convar.ReconnectGrace]: '10' })
    expect(config.reconnectGraceMs()).toBe(10_000)
    convars.set(Convar.ReconnectGrace, '0')
    expect(config.reconnectGraceMs()).toBe(0)
  })
})

describe('readLocale', () => {
  it('reads fr and en', () => {
    expect(readLocale(createFakeConvars({ [Convar.Locale]: 'fr' }).source, new RecordingWarnings())).toBe(Locale.French)
    expect(readLocale(createFakeConvars({ [Convar.Locale]: 'en' }).source, new RecordingWarnings())).toBe(Locale.English)
  })

  it('falls back to en when absent, without a line', () => {
    const warnings = new RecordingWarnings()
    expect(readLocale(createFakeConvars().source, warnings)).toBe(Locale.English)
    expect(warnings.lines).toEqual([])
  })

  it('falls back to en with one line when invalid', () => {
    const warnings = new RecordingWarnings()
    expect(readLocale(createFakeConvars({ [Convar.Locale]: 'de' }).source, warnings)).toBe(Locale.English)
    expect(warnings.lines).toEqual([`invalid ${Convar.Locale} de`])
  })
})

describe('config: storage kind', () => {
  it.each([
    ['absent', {}],
    ['empty', { [Convar.Storage]: '' }],
    ['blank', { [Convar.Storage]: '  ' }],
    ['kvp', { [Convar.Storage]: 'kvp' }],
  ])('uses the KVP when the convar is %s, without a line', (_case, convars) => {
    const { config, warnings } = configOf(convars)
    expect(config.storageKind()).toBe(StorageKind.Kvp)
    expect(warnings.lines).toEqual([])
  })

  it.each(['mysql', 'MySQL', ' mysql '])('uses MySQL when the convar says %j, compared trimmed and without case', (value) => {
    const { config, warnings } = configOf({ [Convar.Storage]: value })
    expect(config.storageKind()).toBe(StorageKind.Mysql)
    expect(warnings.lines).toEqual([])
  })

  it('gives the unknown kind with one line for an unknown value, instead of the KVP (J7-D13)', () => {
    const { config, warnings } = configOf({ [Convar.Storage]: 'mysqll' })
    expect(config.storageKind()).toBe(StorageKind.Unknown)
    expect(warnings.lines).toEqual(['storage mysqll'])
  })
})

describe('config: connection card (task 11)', () => {
  const HTTPS_LINK = 'https://example.invalid/join'

  function linkOfLength(length: number): string {
    return `https://${'a'.repeat(length - 'https://'.length)}`
  }

  it('shows the card by default, without a line', () => {
    const { config, warnings } = configOf()
    expect(config.cardEnabled()).toBe(true)
    expect(warnings.lines).toEqual([])
  })

  it.each([['on', true], ['off', false]])('reads %s', (raw, expected) => {
    expect(configOf({ [Convar.QueueCard]: raw }).config.cardEnabled()).toBe(expected)
  })

  it('keeps the card on with one line for an unknown value, once per value', () => {
    const { config, warnings } = configOf({ [Convar.QueueCard]: 'yes' })
    expect(config.cardEnabled()).toBe(true)
    expect(config.cardEnabled()).toBe(true)
    expect(warnings.lines).toEqual([`invalid ${Convar.QueueCard} yes`])
  })

  it('reads a changed switch at the next call', () => {
    const { config, convars } = configOf()
    expect(config.cardEnabled()).toBe(true)
    convars.set(Convar.QueueCard, 'off')
    expect(config.cardEnabled()).toBe(false)
  })

  it('has no link without the convar', () => {
    const { config, warnings } = configOf()
    expect(config.cardLink()).toBeNull()
    expect(warnings.lines).toEqual([])
  })

  it('accepts an https:// address of 200 characters at most, trimmed', () => {
    expect(configOf({ [Convar.QueueLink]: ` ${HTTPS_LINK} ` }).config.cardLink()).toBe(HTTPS_LINK)
    expect(configOf({ [Convar.QueueLink]: linkOfLength(200) }).config.cardLink()).toBe(linkOfLength(200))
  })

  it.each([
    ['an http:// address', 'http://example.invalid/join'],
    ['an address of 201 characters', linkOfLength(201)],
    ['an address with a line break', 'https://example.invalid/\njoin'],
    ['a bare https://', 'https://'],
    ['another scheme', 'javascript:alert(1)'],
  ])('ignores %s with one line, once per value', (_case, raw) => {
    const { config, warnings } = configOf({ [Convar.QueueLink]: raw })
    expect(config.cardLink()).toBeNull()
    expect(config.cardLink()).toBeNull()
    expect(warnings.lines).toEqual([`link ${raw}`])
  })

  it('writes a new line when the ignored address changes, and none once it is valid', () => {
    const { config, convars, warnings } = configOf({ [Convar.QueueLink]: 'http://one.invalid' })
    config.cardLink()
    convars.set(Convar.QueueLink, HTTPS_LINK)
    expect(config.cardLink()).toBe(HTTPS_LINK)
    convars.set(Convar.QueueLink, 'http://two.invalid')
    config.cardLink()
    expect(warnings.lines).toEqual(['link http://one.invalid', 'link http://two.invalid'])
  })

  it('has no label without the convar, so the application uses its own', () => {
    expect(configOf().config.cardLinkLabel()).toBeNull()
    expect(configOf({ [Convar.QueueLinkLabel]: '  \n ' }).config.cardLinkLabel()).toBeNull()
  })

  it('reads the label neutralised, trimmed and cut at 32 characters', () => {
    expect(configOf({ [Convar.QueueLinkLabel]: ' Our ^1Discord\n ' }).config.cardLinkLabel()).toBe('Our ^ 1Discord')
    expect(configOf({ [Convar.QueueLinkLabel]: 'b'.repeat(40) }).config.cardLinkLabel()).toBe('b'.repeat(32))
  })

  it('names the three convars', () => {
    expect([Convar.QueueCard, Convar.QueueLink, Convar.QueueLinkLabel]).toEqual(['omk_access_queue_card', 'omk_access_queue_link', 'omk_access_queue_link_label'])
  })
})

describe('config: polled reading shared by the numbers and the switches (t11 M2)', () => {
  const NAME = 'omk_access_probe'
  const FALLBACK = 7

  function probe(initial: Record<string, string> = {}): { read: () => number, convars: FakeConvars, warnings: RecordingWarnings } {
    const convars = createFakeConvars(initial)
    const warnings = new RecordingWarnings()
    const reading = { source: convars.source, warnings, memory: createPolledWarningMemory() }
    return { read: () => readPolled(reading, NAME, convarInteger(1, 9), FALLBACK), convars, warnings }
  }

  it('gives the fallback and one line per invalid value, none for a valid or absent one', () => {
    const { read, convars, warnings } = probe()
    expect(read()).toBe(FALLBACK)
    convars.set(NAME, '3')
    expect(read()).toBe(3)
    convars.set(NAME, 'x')
    expect(read()).toBe(FALLBACK)
    expect(read()).toBe(FALLBACK)
    expect(warnings.lines).toEqual([`invalid ${NAME} x`])
  })

  it('writes the same line again once a valid value has been read in between', () => {
    const { read, convars, warnings } = probe({ [NAME]: 'x' })
    read()
    convars.set(NAME, '3')
    read()
    convars.set(NAME, 'x')
    read()
    expect(warnings.lines).toHaveLength(2)
  })

  it('reads a choice the same way', () => {
    const convars = createFakeConvars({ [NAME]: 'maybe' })
    const warnings = new RecordingWarnings()
    const reading = { source: convars.source, warnings, memory: createPolledWarningMemory() }
    expect(readPolled(reading, NAME, convarChoice({ Yes: 'yes', No: 'no' }), 'yes')).toBe('yes')
    expect(warnings.lines).toEqual([`invalid ${NAME} maybe`])
  })

  it('lets the caller word the line, still once per value (t13 M4)', () => {
    const convars = createFakeConvars({ [NAME]: 'x' })
    const reported: string[] = []
    const reading = { source: convars.source, memory: createPolledWarningMemory() }
    const read = (): number => readPolledReporting(reading, NAME, convarInteger(1, 9), FALLBACK, (raw) => { reported.push(raw) })
    expect(read()).toBe(FALLBACK)
    expect(read()).toBe(FALLBACK)
    convars.set(NAME, '3')
    expect(read()).toBe(3)
    convars.set(NAME, 'y')
    read()
    expect(reported).toEqual(['x', 'y'])
  })

  it.each([
    ['slots', Convar.QueueSlots, (config: Config) => config.slots()],
    ['card switch', Convar.QueueCard, (config: Config) => config.cardEnabled()],
  ])('keeps the %s on the same once-per-value rule', (_label, name, read) => {
    const { config, convars, warnings } = configOf({ [name]: 'zzz' })
    read(config)
    read(config)
    convars.set(name, 'yyy')
    read(config)
    expect(warnings.lines).toEqual([`invalid ${name} zzz`, `invalid ${name} yyy`])
  })
})
