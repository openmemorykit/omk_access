import { describe, expect, it } from 'vitest'
import english from '../../../locales/en.json'
import french from '../../../locales/fr.json'
import { createClientTranslate, LOCALE_CONVAR } from '../../../src/client/infrastructure/client-translate'

const sourceOf = (value: string | null): { read: (name: string) => string | null } => ({ read: (name: string) => (name === LOCALE_CONVAR ? value : null) })

describe('the client translation', () => {
  it('reads the locale from the convar omk_access_locale', () => {
    expect(LOCALE_CONVAR).toBe('omk_access_locale')
  })

  it('speaks English when the convar is absent, without a line', () => {
    const lines: string[] = []
    const translate = createClientTranslate(sourceOf(null), { warn: (line) => void lines.push(line) })
    expect(translate('ui.notify.failed')).toBe(english['ui.notify.failed'])
    expect(lines).toEqual([])
  })

  it('speaks French when the convar says fr', () => {
    const translate = createClientTranslate(sourceOf('fr'), { warn: () => undefined })
    expect(translate('ui.notify.failed')).toBe(french['ui.notify.failed'])
  })

  it('falls back to English and writes one line when the convar holds an unknown language', () => {
    const lines: string[] = []
    const translate = createClientTranslate(sourceOf('klingon'), { warn: (line) => void lines.push(line) })
    expect(translate('ui.notify.failed')).toBe(english['ui.notify.failed'])
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain(LOCALE_CONVAR)
  })

  it('fills the placeholders and keeps an unknown one visible', () => {
    const translate = createClientTranslate(sourceOf('en'), { warn: () => undefined })
    const withPlaceholder = (Object.keys(english) as (keyof typeof english)[]).find((key) => english[key].includes('{'))
    expect(withPlaceholder).toBeDefined()
    const text = translate(withPlaceholder!, {})
    expect(text).toMatch(/\{\w+\}/)
    const name = /\{(\w+)\}/.exec(english[withPlaceholder!])![1]!
    expect(translate(withPlaceholder!, { [name]: 'Zed' })).toContain('Zed')
  })
})
