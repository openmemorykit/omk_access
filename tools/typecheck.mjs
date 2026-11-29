import { spawnSync } from 'node:child_process'

const programs = ['pure', 'client', 'server', 'test']

for (const name of programs) {
  const { status } = spawnSync('npx', ['tsc', '--noEmit', '-p', `tsconfig.${name}.json`], { stdio: 'inherit' })
  if (status !== 0) process.exit(status ?? 1)
}
