import { validateContract, ValidationStatus } from '@openmemorykit/ui/validation'
import type * as v from 'valibot'

export function refusalsOf(schema: v.GenericSchema, payload: unknown): string {
  const result = validateContract(schema, payload)
  return result.status === ValidationStatus.Accepted ? '' : JSON.stringify(result.errors)
}

interface Identified {
  readonly id: string
  readonly items: readonly { readonly id: string, readonly options?: readonly { readonly id: string }[] }[]
}

export function identifiersOf(panel: Identified): string[] {
  return [panel.id, ...panel.items.flatMap((item) => [item.id, ...(item.options ?? []).map((option) => option.id)])]
}
