import { describe, expect, it } from 'vitest'
import englishTexts from '../../locales/en.json'
import frenchTexts from '../../locales/fr.json'
import { readFileSync, readdirSync } from 'node:fs'

const PLACEHOLDER = /\{(\w+)\}/g
const NOTIFICATION_PREFIX = 'ui.notify.'

function placeholdersOf(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1] ?? '').sort()
}

describe('locales', () => {
  const english: Record<string, string> = englishTexts
  const french: Record<string, string> = frenchTexts

  it('has the same keys in en.json and fr.json', () => {
    expect(Object.keys(french).sort()).toEqual(Object.keys(english).sort())
  })

  it('has the same placeholders in both languages for each key', () => {
    for (const key of Object.keys(english)) {
      expect(placeholdersOf(french[key] ?? ''), key).toEqual(placeholdersOf(english[key] ?? ''))
    }
  })

  it('has no empty text', () => {
    for (const text of [...Object.values(english), ...Object.values(french)]) expect(text.trim()).not.toBe('')
  })

  it('carries the queue texts the queue service asks for', () => {
    expect(english['queue.position']).toBe('Queue: you are {position} of {total}. Priority: {level}. Wait: {wait}.')
    expect(french['queue.position']).toBe("File d'attente : tu es {position} sur {total}. Priorité : {level}. Attente : {wait}.")
    expect(english['queue.level.none']).toBe('none')
    expect(french['queue.level.none']).toBe('aucune')
    expect(french['queue.replaced']).toBe('Ta place a été reprise par une nouvelle connexion avec le même identifiant.')
    for (const key of ['queue.full', 'queue.restarted', 'queue.replaced']) {
      expect(english[key]).toBeTruthy()
      expect(french[key]).toBeTruthy()
    }
  })

  it('has one text per entry error', () => {
    for (const code of ['invalidFormat', 'kindNotAccepted', 'duplicate', 'full', 'labelTooLong', 'notFound', 'empty', 'unavailable', 'unknownLevel']) {
      expect(english[`entry.error.${code}`], code).toBeTruthy()
    }
  })

  it('has no notification text that the client never shows', () => {
    const clientSource = sourcesUnder('src/client').join('\n')
    const unread = Object.keys(english).filter((key) => key.startsWith(NOTIFICATION_PREFIX) && !clientSource.includes(`'${key}'`))
    expect(unread).toEqual([])
  })
})

function sourcesUnder(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
    .map((entry) => readFileSync(`${entry.parentPath}/${entry.name}`, 'utf8'))
}
