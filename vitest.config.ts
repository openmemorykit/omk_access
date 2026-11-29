import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    server: { deps: { inline: [/@openmemorykit\//] } },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/main.ts'],
      thresholds: {
        lines: 95,
        branches: 95,
        'src/server/domain/**': { lines: 100, branches: 100 },
      },
    },
  },
})
