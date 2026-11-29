const FILE_DIRECTIVES = ['shared_script', 'shared_scripts', 'client_script', 'client_scripts', 'server_script', 'server_scripts', 'ui_page', 'file', 'files']
const LINE_COMMENT = /--.*$/gm
const DIRECTIVE = new RegExp(`^[ \\t]*(?:${FILE_DIRECTIVES.join('|')})[ \\t]*\\(?[ \\t]*(\\{[^}]*\\}|'[^']*'|"[^"]*")`, 'gm')
const QUOTED = /'([^']*)'|"([^"]*)"/g
const OTHER_RESOURCE_PREFIX = '@'
const NEGATION_PREFIX = '!'

function namesIn(argument) {
  return [...argument.matchAll(QUOTED)].map((match) => match[1] ?? match[2] ?? '')
}

function isOwnFile(name) {
  return !name.startsWith(OTHER_RESOURCE_PREFIX) && !name.startsWith(NEGATION_PREFIX)
}

export function manifestFileEntries(manifest) {
  const code = manifest.replace(LINE_COMMENT, '')
  return [...code.matchAll(DIRECTIVE)].flatMap((match) => namesIn(match[1] ?? '')).filter(isOwnFile)
}
