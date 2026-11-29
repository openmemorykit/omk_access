import type { ValueOf } from '@openmemorykit/core/shared'

export const AdmissionKind = { Open: 'open', Admitted: 'admitted', Bypassed: 'bypassed', Refused: 'refused', Unavailable: 'unavailable' } as const
export type AdmissionKind = ValueOf<typeof AdmissionKind>

export type AdmissionDecision =
  | { readonly kind: typeof AdmissionKind.Open }
  | { readonly kind: typeof AdmissionKind.Admitted, readonly matched: string }
  | { readonly kind: typeof AdmissionKind.Bypassed }
  | { readonly kind: typeof AdmissionKind.Refused, readonly shownIdentifier: string | null }
  | { readonly kind: typeof AdmissionKind.Unavailable }
