import { RADIAL_MAX_CHILDREN, RadialEntrySchema } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { buildAccessRadial } from '../../../src/client/domain/access-radial'
import { AccessRadial } from '../../../src/shared'
import { refusalsOf } from '../../support/contract-check'
import { LOCALES, createTranslate } from '../../support/translate'

describe('buildAccessRadial', () => {
  const entry = buildAccessRadial(createTranslate(LOCALES.en))

  it('is the access entry with the whitelist, priorities and queue children, in this order', () => {
    expect(entry.id).toBe(AccessRadial.Main)
    expect(entry.children?.map((child) => child.id)).toEqual([AccessRadial.Whitelist, AccessRadial.Priorities, AccessRadial.Queue])
    expect(entry.children?.map((child) => child.label)).toEqual(['Whitelist', 'Priorities', 'Queue'])
  })

  it.each(Object.entries(LOCALES))('passes the contract schema in %s', (_language, texts) => {
    expect(refusalsOf(RadialEntrySchema, buildAccessRadial(createTranslate(texts)))).toBe('')
  })

  it('keeps its children under the contract limit', () => {
    expect(entry.children?.length).toBeLessThanOrEqual(RADIAL_MAX_CHILDREN)
  })
})
