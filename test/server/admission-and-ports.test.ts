import { describe, expect, it } from 'vitest'
import { AdmissionKind } from '../../src/server/domain/admission-decision'

describe('admission decision', () => {
  it('names the five decision kinds', () => {
    expect(Object.values(AdmissionKind)).toEqual(['open', 'admitted', 'bypassed', 'refused', 'unavailable'])
  })
})
