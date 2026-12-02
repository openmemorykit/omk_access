import { describe, expect, it } from 'vitest'
import english from '../../../locales/en.json'
import french from '../../../locales/fr.json'
import { AdmissionKind } from '../../../src/server/domain/admission-decision'
import { Locale } from '../../../src/server/infrastructure/locale'
import { UNAVAILABLE_FALLBACK, createRefusalText, createTranslate, formatDuration, ordinal } from '../../../src/server/infrastructure/translate'
import { LICENSE_IDENTIFIER } from '../../support/fake-ports'
import type { MessageKey } from '../../../src/shared'

const translateFrench = createTranslate(Locale.French)
const translateEnglish = createTranslate(Locale.English)

describe('ordinal', () => {
  it.each([[1, '1er'], [2, '2e'], [3, '3e'], [11, '11e'], [21, '21e']])('writes %i in French as %s', (rank, text) => {
    expect(ordinal(rank, Locale.French)).toBe(text)
  })

  it.each([
    [1, '1st'], [2, '2nd'], [3, '3rd'], [4, '4th'], [11, '11th'], [12, '12th'], [13, '13th'],
    [21, '21st'], [22, '22nd'], [23, '23rd'], [101, '101st'], [111, '111th'], [112, '112th'],
  ])('writes %i in English as %s', (rank, text) => {
    expect(ordinal(rank, Locale.English)).toBe(text)
  })
})

describe('createTranslate', () => {
  it('fills the placeholders in the chosen language and leaves an unknown one as written', () => {
    expect(translateFrench('console.whitelist.added', { identifier: LICENSE_IDENTIFIER })).toBe(`Ajouté : ${LICENSE_IDENTIFIER}`)
    expect(translateEnglish('console.whitelist.added', { identifier: LICENSE_IDENTIFIER })).toBe(`Added: ${LICENSE_IDENTIFIER}`)
    expect(translateEnglish('console.whitelist.added')).toBe('Added: {identifier}')
  })

  it('answers every key of both languages', () => {
    for (const key of Object.keys(english) as MessageKey[]) {
      expect(translateEnglish(key).length).toBeGreaterThan(0)
      expect(translateFrench(key).length).toBeGreaterThan(0)
    }
    expect(Object.keys(french)).toHaveLength(Object.keys(english).length)
  })
})

describe('queue.position (I5, I9)', () => {
  const position = { position: 3, total: 12, level: 'vip', waitedMs: 260_000, extra: '' }

  it('renders the French sentence with the ordinal, the level and the wait', () => {
    expect(translateFrench('queue.position', position)).toBe("File d'attente : tu es 3e sur 12. Priorité : vip. Attente : 4 min 20 s.")
  })

  it('renders the English sentence', () => {
    expect(translateEnglish('queue.position', position)).toBe('Queue: you are 3rd of 12. Priority: vip. Wait: 4 min 20 s.')
  })

  it('writes 1er sur 1 and 1st of 1', () => {
    expect(translateFrench('queue.position', { ...position, position: 1, total: 1 })).toContain('tu es 1er sur 1.')
    expect(translateEnglish('queue.position', { ...position, position: 1, total: 1 })).toContain('you are 1st of 1.')
  })

  it('says aucune and none for an empty level', () => {
    expect(translateFrench('queue.position', { ...position, level: '' })).toContain('Priorité : aucune.')
    expect(translateEnglish('queue.position', { ...position, level: '' })).toContain('Priority: none.')
  })

  it('writes 45000 ms as 45 s', () => {
    expect(translateFrench('queue.position', { ...position, waitedMs: 45_000 })).toContain('Attente : 45 s.')
  })

  it('adds nothing for an empty extra phrase and adds a non empty one after a space', () => {
    expect(translateFrench('queue.position', position).endsWith('4 min 20 s.')).toBe(true)
    expect(translateFrench('queue.position', { ...position, extra: 'Rejoins le Discord.' }).endsWith('4 min 20 s. Rejoins le Discord.')).toBe(true)
    expect(translateEnglish('queue.position', { ...position, extra: 'Join our chat.' }).endsWith('Wait: 4 min 20 s. Join our chat.')).toBe(true)
  })

  it('renders missing numbers of queue.position as 0, never as NaN', () => {
    const text = translateEnglish('queue.position')
    expect(text).not.toContain('NaN')
    expect(text).toContain('0 s')
  })
})

describe('queue texts', () => {
  it.each([['queue.replaced'], ['queue.full'], ['queue.restarted']] as const)('renders %s in both languages', (key) => {
    expect(translateFrench(key)).toBe(french[key])
    expect(translateEnglish(key)).toBe(english[key])
  })

  it('renders queue.replaced', () => {
    expect(translateFrench('queue.replaced')).toBe('Ta place a été reprise par une nouvelle connexion avec le même identifiant.')
    expect(translateEnglish('queue.replaced')).toBe('Your place was taken by a new connection with the same identifier.')
  })
})

describe('queue card texts (task 11)', () => {
  it('writes the rank as an ordinal, like queue.position', () => {
    expect(translateFrench('queue.cardRank', { position: 3 })).toBe('3e')
    expect(translateFrench('queue.cardRank', { position: 1 })).toBe('1er')
    expect(translateEnglish('queue.cardRank', { position: 3 })).toBe('3rd')
    expect(translateEnglish('queue.cardRank', { position: 11 })).toBe('11th')
  })

  it('writes the wait as a duration, like queue.position', () => {
    expect(translateFrench('queue.cardWaited', { waitedMs: 260_000 })).toBe('4 min 20 s')
    expect(translateEnglish('queue.cardWaited', { waitedMs: 45_000 })).toBe('45 s')
  })

  it('renders missing numbers of the card as 0, never as NaN', () => {
    expect(translateEnglish('queue.cardRank')).toBe('0th')
    expect(translateEnglish('queue.cardWaited')).toBe('0 s')
  })

  it('writes the total after its word', () => {
    expect(translateFrench('queue.cardOfTotal', { total: 12 })).toBe('sur 12')
    expect(translateEnglish('queue.cardOfTotal', { total: 12 })).toBe('of 12')
  })

  it.each([
    ['queue.cardTitle', "File d'attente", 'Queue'],
    ['queue.cardLevelLabel', 'Priorité', 'Priority'],
    ['queue.cardWaitedLabel', 'Attente', 'Waited'],
    ['queue.cardLinkDefault', 'Ouvrir le lien', 'Open the link'],
  ] as const)('translates the label %s in French and in English', (key, frenchText, englishText) => {
    expect(translateFrench(key)).toBe(frenchText)
    expect(translateEnglish(key)).toBe(englishText)
  })
})

describe('formatDuration', () => {
  it.each([[0, '0 s'], [999, '0 s'], [45_000, '45 s'], [59_999, '59 s'], [60_000, '1 min 0 s'], [260_000, '4 min 20 s'], [3_725_000, '62 min 5 s'], [-5000, '0 s']])('writes %i ms as %s', (milliseconds, text) => {
    expect(formatDuration(translateEnglish, milliseconds)).toBe(text)
  })
})

describe('refusalText (B4)', () => {
  const refused = { kind: AdmissionKind.Refused, shownIdentifier: LICENSE_IDENTIFIER } as const

  it('shows the identifier and the free phrase of omk_access_contact', () => {
    const refusalText = createRefusalText(translateFrench, () => 'Discord : example.')
    expect(refusalText(refused)).toBe(`Ce serveur est sur liste blanche. Ton identifiant : ${LICENSE_IDENTIFIER}. Donne-le à un administrateur. Discord : example.`)
  })

  it('adds nothing without a contact phrase', () => {
    const refusalText = createRefusalText(translateEnglish, () => '')
    expect(refusalText(refused)).toBe(`This server is on a whitelist. Your identifier: ${LICENSE_IDENTIFIER}. Give it to an administrator.`)
  })

  it('refuses without an identifier, with the phrase', () => {
    const refusalText = createRefusalText(translateEnglish, () => 'Ask us.')
    expect(refusalText({ kind: AdmissionKind.Refused, shownIdentifier: null })).toBe(english['refusal.noIdentifier'] + ' Ask us.')
  })

  it('neutralises an identifier that carries a colour code', () => {
    const refusalText = createRefusalText(translateEnglish, () => '')
    expect(refusalText({ kind: AdmissionKind.Refused, shownIdentifier: 'license:^1\nx' })).toContain('license:^ 1 x')
  })

  it.each([
    [{ kind: AdmissionKind.Unavailable }],
    [{ kind: AdmissionKind.Open }],
    [{ kind: AdmissionKind.Bypassed }],
    [{ kind: AdmissionKind.Admitted, matched: LICENSE_IDENTIFIER }],
  ] as const)('gives the unavailable text for %j, without the contact phrase', (decision) => {
    const refusalText = createRefusalText(translateFrench, () => 'Discord : example.')
    expect(refusalText(decision)).toBe(french['refusal.unavailable'])
  })

  it('never throws: a translation that fails gives the fixed English text', () => {
    const broken = createRefusalText(() => { throw new Error('translation missing') }, () => '')
    expect(broken(refused)).toBe(UNAVAILABLE_FALLBACK)
    expect(broken({ kind: AdmissionKind.Unavailable })).toBe('Access control is unavailable. Try again later.')
  })

  it('never throws: a contact line that fails gives the fixed English text', () => {
    const broken = createRefusalText(translateEnglish, () => { throw new Error('convar failed') })
    expect(broken(refused)).toBe(UNAVAILABLE_FALLBACK)
  })
})
