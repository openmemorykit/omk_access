export const UNREADABLE_ERROR = 'an error that cannot be turned into text'

export function errorText(error: unknown): string {
  try {
    return String(error)
  } catch {
    return UNREADABLE_ERROR
  }
}
