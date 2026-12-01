import type { ValueOf } from '@openmemorykit/core/shared'

export const Locale = { English: 'en', French: 'fr' } as const
export type Locale = ValueOf<typeof Locale>
