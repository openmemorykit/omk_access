import type { ValueOf } from '@openmemorykit/core/shared'
import type { AccessControl } from '../application/ports'

export const AccessAce = { Admin: 'omk_access.admin', Bypass: 'omk_access.bypass' } as const
type AccessAce = ValueOf<typeof AccessAce>

function isAllowed(source: number, ace: AccessAce): boolean {
  try {
    return Boolean(IsPlayerAceAllowed(String(source), ace))
  } catch {
    return false
  }
}

export function createAccessControl(): AccessControl {
  return {
    canAdminister: (source) => isAllowed(source, AccessAce.Admin),
    canBypass: (source) => isAllowed(source, AccessAce.Bypass),
  }
}
