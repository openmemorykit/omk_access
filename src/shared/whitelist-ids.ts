export const WhitelistPanel = { List: 'whitelist.list', Add: 'whitelist.add', Entry: 'whitelist.entry', Refused: 'whitelist.refused' } as const

export const WhitelistItem = {
  Enabled: 'whitelist.enabled',
  Add: 'whitelist.add-entry',
  Refused: 'whitelist.refused-attempts',
  PreviousPage: 'whitelist.page-previous',
  NextPage: 'whitelist.page-next',
  Allowed: 'whitelist.allowed',
  Remove: 'whitelist.remove',
} as const

export const WhitelistField = { Identifier: 'whitelist.identifier', Label: 'whitelist.label' } as const
