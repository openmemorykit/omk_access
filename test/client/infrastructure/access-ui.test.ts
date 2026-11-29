import { describe, expect, it } from 'vitest'
import { createAccessUi } from '../../../src/client/infrastructure/access-ui'
import { createFakeUiClient } from '../../support/fake-ui-client'

describe('the access UI', () => {
  it('offers the nine calls of the screens and nothing else of the kit client', () => {
    expect(Object.keys(createAccessUi(createFakeUiClient())).sort()).toEqual(
      ['addRadialEntry', 'closePanel', 'confirm', 'notify', 'openForm', 'openMenu', 'pushMenu', 'removeRadialEntry', 'updatePanel'],
    )
  })

  it('forwards a call to the kit client', () => {
    const client = createFakeUiClient()
    createAccessUi(client).removeRadialEntry('access.main')
    expect(client.callsNamed('removeRadialEntry')).toHaveLength(1)
  })
})
