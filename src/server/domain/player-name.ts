import { PLAYER_NAME_MAX_LENGTH } from '../../shared/limits'

const HIGH_SURROGATE_FIRST = 0xd800
const HIGH_SURROGATE_LAST = 0xdbff

function endsWithHalfPair(text: string): boolean {
  const lastCode = text.charCodeAt(text.length - 1)
  return lastCode >= HIGH_SURROGATE_FIRST && lastCode <= HIGH_SURROGATE_LAST
}

export function truncatedPlayerName(name: string): string {
  const cut = name.slice(0, PLAYER_NAME_MAX_LENGTH)
  return endsWithHalfPair(cut) ? cut.slice(0, -1) : cut
}
