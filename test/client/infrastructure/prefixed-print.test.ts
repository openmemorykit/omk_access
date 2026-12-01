import { describe, expect, it } from 'vitest'
import { prefixedPrint } from '../../../src/client/infrastructure/prefixed-print'

describe('prefixed print', () => {
  it('writes each line after the name of the resource, the same for every line of the client', () => {
    const written: string[] = []
    const print = prefixedPrint((line) => void written.push(line))
    print('rejected event omk_access:response')
    print('the kit resource is missing')
    expect(written).toEqual(['[omk_access] rejected event omk_access:response', '[omk_access] the kit resource is missing'])
  })
})
