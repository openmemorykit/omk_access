import type { Translate } from './translate'

const MS_PER_SECOND = 1000
const SECONDS_PER_MINUTE = 60
const ISO_DATE_END = 10
const ISO_TIME_START = 11
const ISO_TIME_END = 19

function isoStringOf(instant: number): string {
  const date = new Date(instant)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

export const isoDate = (instant: number): string => isoStringOf(instant).slice(0, ISO_DATE_END)

export const isoTime = (instant: number): string => isoStringOf(instant).slice(ISO_TIME_START, ISO_TIME_END)

export function formatDuration(milliseconds: number, translate: Translate): string {
  const totalSeconds = Math.floor(milliseconds / MS_PER_SECOND)
  if (totalSeconds < SECONDS_PER_MINUTE) return translate('duration.seconds', { seconds: totalSeconds })
  return translate('duration.minutesSeconds', { minutes: Math.floor(totalSeconds / SECONDS_PER_MINUTE), seconds: totalSeconds % SECONDS_PER_MINUTE })
}
