import type { MessageKey } from '../../shared/message-key'
import type { Translate } from '../application/ports'
import { printableText } from './safe-printable'

export type Print = (line: string) => void

const LINE_MAX_LENGTH = 400
const SPACE_RUNS = / {2,}/g
export const VALUE_MAX_LENGTH = 100

export type Values = Readonly<Record<string, string | number>>

function isText(value: string | number): value is string {
  return typeof value === 'string'
}

export function createLineWriter(print: Print, translate: Translate, valueMaxLength = VALUE_MAX_LENGTH): (key: MessageKey, values?: Values) => void {
  return (key, values = {}) => {
    const neutral = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, isText(value) ? printableText(value, valueMaxLength) : value]))
    print(printableText(translate(key, neutral), LINE_MAX_LENGTH).replace(SPACE_RUNS, ' ').trim())
  }
}
