import type { ValueOf } from '@openmemorykit/core/shared'
import type { AccessControl } from '../application/ports'

export const AccessAce = { Admin: 'omk_access.admin', Bypass: 'omk_access.bypass' } as const
type AccessAce = ValueOf<typeof AccessAce>

export type AdministratorGroupCheck = (source: number) => boolean

const NO_ADMINISTRATOR_GROUP: AdministratorGroupCheck = () => false

function isAllowed(source: number, ace: AccessAce): boolean {
  try {
    return Boolean(IsPlayerAceAllowed(String(source), ace))
  } catch {
    return false
  }
}

function isInAdministratorGroup(source: number, inAdministratorGroup: AdministratorGroupCheck): boolean {
  try {
    return inAdministratorGroup(source)
  } catch {
    return false
  }
}

export function createAccessControl(inAdministratorGroup: AdministratorGroupCheck = NO_ADMINISTRATOR_GROUP): AccessControl {
  return {
    canAdminister: (source) => isAllowed(source, AccessAce.Admin) || isInAdministratorGroup(source, inAdministratorGroup),
    canBypass: (source) => isAllowed(source, AccessAce.Bypass),
  }
}
