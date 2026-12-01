const NATIVES = '@citizenfx/*'
const RUNTIMES = ['@openmemorykit/core/server', '@openmemorykit/core/client', '@openmemorykit/core/testing']
const SDK = '@openmemorykit/ui/sdk'
const SIDES = ['server', 'client']
const BROWSER_GLOBALS = ['structuredClone', 'queueMicrotask']

const otherSide = (side) => SIDES.find((name) => name !== side)
const everywhereBelow = (...names) => names.flatMap((name) => [`**/${name}`, `**/${name}/**`])

function restrictImports(files, { groups, paths = [] }, message) {
  return {
    files,
    rules: { 'no-restricted-imports': ['error', { paths: paths.map((name) => ({ name, message })), patterns: [{ group: groups, message }] }] },
  }
}

function sideConfigs(side) {
  const other = otherSide(side)
  const root = `src/${side}`
  const crossing = everywhereBelow(other)
  return [
    restrictImports([`${root}/domain/**/*.ts`], {
      groups: [NATIVES, ...RUNTIMES, `${SDK}/*`, ...everywhereBelow('infrastructure', 'application', 'main'), ...crossing],
      paths: [SDK],
    }, 'Le domaine est du TypeScript pur : il importe src/shared, core/shared et ui/contract seulement.'),
    restrictImports([`${root}/application/**/*.ts`], {
      groups: [NATIVES, ...RUNTIMES, ...everywhereBelow('infrastructure', 'main'), ...crossing],
      paths: [SDK],
    }, 'L\'application ne connaît ni l\'infrastructure, ni les natives, ni le SDK (ui/sdk/core pour le type seulement).'),
    restrictImports([`${root}/infrastructure/**/*.ts`], { groups: [...everywhereBelow('main'), ...crossing] }, 'Chaque côté garde son infrastructure.'),
    restrictImports([`${root}/main.ts`], { groups: crossing }, 'Chaque côté garde sa composition.'),
  ]
}

const sharedLayer = restrictImports(['src/shared/**/*.ts'], {
  groups: [NATIVES, ...RUNTIMES, `${SDK}/*`, ...everywhereBelow('client', 'server', 'infrastructure', 'application', 'domain', 'main')],
  paths: [SDK],
}, 'Shared reste pur et ne dépend d\'aucune couche.')

const noBrowserGlobalsOutsideInfrastructure = {
  files: ['src/**/*.ts'],
  ignores: ['src/**/main.ts', 'src/**/infrastructure/**'],
  rules: { 'no-restricted-globals': ['error', ...BROWSER_GLOBALS.map((name) => ({ name, message: `${name} est absent du V8 du jeu côté client.` }))] },
}

const PERFORMANCE_NOW = { object: 'performance', property: 'now', message: 'performance.now est absent du V8 du jeu côté client.' }
const DATE_NOW = { object: 'Date', property: 'now', message: 'Date.now n\'est une horloge que dans server/infrastructure/clock.ts.' }

export const CLOCK_FILE = 'src/server/infrastructure/clock.ts'

export const layerConfigs = [
  sharedLayer,
  ...SIDES.flatMap(sideConfigs),
  noBrowserGlobalsOutsideInfrastructure,
  { files: ['**/*.ts'], rules: { 'no-restricted-properties': ['error', DATE_NOW, PERFORMANCE_NOW] } },
  { files: [CLOCK_FILE], rules: { 'no-restricted-properties': ['error', PERFORMANCE_NOW] } },
]
