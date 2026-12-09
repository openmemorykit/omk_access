import { describe, expect, it } from 'vitest'
import english from '../../../locales/en.json'
import french from '../../../locales/fr.json'
import { RIGHT_CONVARS } from '../../../src/server/infrastructure/admin-status-signal'

const CONVAR_NAME = /omk_access_[a-z_]+/g
const TEXTS = { english: english['log.convarWatchUnavailable'], french: french['log.convarWatchUnavailable'] }

describe('convar watch unavailable text', () => {
  it.each(Object.entries(TEXTS))('names only the convars that are watched, in %s', (_language, text) => {
    expect([...new Set(text.match(CONVAR_NAME))]).toEqual([...RIGHT_CONVARS])
  })
})
