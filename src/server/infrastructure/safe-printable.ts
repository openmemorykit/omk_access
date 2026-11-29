import { PRINTABLE_MAX_LENGTH, printable } from '@openmemorykit/core/shared'

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

export function printableText(text: string, maxLength = PRINTABLE_MAX_LENGTH): string {
  return printable(text, maxLength).replace(LONE_SURROGATE, '')
}
