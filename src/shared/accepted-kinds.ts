import type { ValueOf } from '@openmemorykit/core/shared'

export const AcceptedKind = { License: 'license', Discord: 'discord', Steam: 'steam' } as const
export type AcceptedKind = ValueOf<typeof AcceptedKind>

export const DEFAULT_ACCEPTED_KINDS: readonly AcceptedKind[] = [AcceptedKind.License]
