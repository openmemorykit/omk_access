import { hasOwnKey, isPlainObject, isRecord } from '@openmemorykit/core/shared'
import * as v from 'valibot'

const PROTOTYPE_PROPERTY = 'prototype'
const SCAN_DEPTH_MAX = 6

export const RESERVED_OBJECT_KEYS: readonly string[] = Object.freeze([...Object.getOwnPropertyNames(Object.prototype), PROTOTYPE_PROPERTY])

function isContainer(value: unknown): value is object {
  return Array.isArray(value) || isRecord(value)
}

function isNotPlain(value: object): boolean {
  return !Array.isArray(value) && !isPlainObject(value)
}

function carriesReservedKeyOrIsTooDeep(value: unknown, depth: number): boolean {
  if (!isContainer(value)) return false
  if (depth >= SCAN_DEPTH_MAX || isNotPlain(value)) return true
  if (RESERVED_OBJECT_KEYS.some((key) => hasOwnKey(value, key))) return true
  return Object.values(value).some((child) => carriesReservedKeyOrIsTooDeep(child, depth + 1))
}

const REFUSED = v.never()

export function refusingReservedKeys<Output>(schema: v.GenericSchema<Output>): v.GenericSchema<Output> {
  return v.lazy((input) => (carriesReservedKeyOrIsTooDeep(input, 0) ? REFUSED : schema))
}
