import { describe, expect, it } from 'vitest'
import { manifestFileEntries } from '../../tools/manifest-files.mjs'

describe('tools/manifest-files', () => {
  it('lists the file of a directive written with one string', () => {
    expect(manifestFileEntries("shared_script 'config.lua'\nui_page \"web/index.html\"\n")).toEqual(['config.lua', 'web/index.html'])
  })

  it('lists every string of a table, over several lines', () => {
    expect(manifestFileEntries("client_scripts {\n  'a.lua', -- first\n  \"b.js\",\n}\n")).toEqual(['a.lua', 'b.js'])
  })

  it('reads the plural and singular names of the directives that name files', () => {
    const manifest = ["shared_scripts { 's.lua' }", "client_script 'c.lua'", "server_scripts { 'v.lua' }", "file 'one.json'", "files { 'many/*.json' }"].join('\n')
    expect(manifestFileEntries(manifest)).toEqual(['s.lua', 'c.lua', 'v.lua', 'one.json', 'many/*.json'])
  })

  it('reads a directive written as a call with parentheses', () => {
    expect(manifestFileEntries("shared_script('config.lua')")).toEqual(['config.lua'])
  })

  it('leaves out the directives that name no file', () => {
    expect(manifestFileEntries("fx_version 'cerulean'\ngame 'gta5'\nname 'omk_ui'\ndependency 'omk_core'\nversion '0.3.0'\n")).toEqual([])
  })

  it('leaves out a commented directive, a file of another resource and a negated pattern', () => {
    const manifest = "-- client_script 'ghost.lua'\nclient_scripts { '@other/lib.lua', '!skipped.lua', 'kept.lua' }\n"
    expect(manifestFileEntries(manifest)).toEqual(['kept.lua'])
  })

  it('does not mistake a longer directive name for a directive that names files', () => {
    expect(manifestFileEntries("my_files 'x.lua'\nfiles_extra 'y.lua'\n")).toEqual([])
  })
})
