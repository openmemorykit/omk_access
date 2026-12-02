import type { KvpStore } from '@openmemorykit/core/shared'
import { createKvpAccessRepository } from '../kvp-repository'
import { isEmpty } from './read-tables'

export function kvpHoldsData(kvp: KvpStore): boolean {
  try {
    return !isEmpty(createKvpAccessRepository(kvp).load())
  } catch {
    return true
  }
}
