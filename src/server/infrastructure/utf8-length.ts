const ENCODING_TIERS = [
  { below: 0x80, bytes: 1 },
  { below: 0x800, bytes: 2 },
  { below: 0x10000, bytes: 3 },
] as const
const LONGEST_ENCODING_BYTES = 4

function bytesOfCodePoint(codePoint: number): number {
  return ENCODING_TIERS.find((tier) => codePoint < tier.below)?.bytes ?? LONGEST_ENCODING_BYTES
}

export function utf8Length(text: string): number {
  let length = 0
  for (const character of text) length += bytesOfCodePoint(character.codePointAt(0) ?? 0)
  return length
}
