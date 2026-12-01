const LOG_PREFIX = '[omk_access] '

export function prefixedPrint(write: (line: string) => void): (line: string) => void {
  return (line) => write(`${LOG_PREFIX}${line}`)
}
