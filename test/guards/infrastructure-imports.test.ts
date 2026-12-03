import { describe, expect, it } from 'vitest'
import { readSource } from '../support/read-source'

const SERVER_INFRASTRUCTURE = 'src/server/infrastructure/'

function localImportsOf(fileName: string): string[] {
  return [...readSource(`${SERVER_INFRASTRUCTURE}${fileName}`).matchAll(/from '(\.\/[^']+)'/g)].map((match) => match[1] ?? '')
}

describe('server infrastructure imports (t10b M7)', () => {
  it('lets the texts read the locale vocabulary without the convar module', () => {
    expect(localImportsOf('translate.ts')).toContain('./locale')
    expect(localImportsOf('translate.ts')).not.toContain('./config')
  })

  it('lets the console command write its lines without the console log module', () => {
    expect(localImportsOf('console-command.ts')).toContain('./line-writer')
    expect(localImportsOf('console-command.ts')).not.toContain('./console-log')
  })
})
