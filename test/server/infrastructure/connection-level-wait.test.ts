import { describe, expect, it } from 'vitest'
import type { ConnectingGroupLookup } from '../../../src/server/application/connecting-group-lookup'
import { createLevelWait } from '../../../src/server/infrastructure/connection-level-wait'
import english from '../../../locales/en.json'
import type { OneShotDeferral } from '../../../src/server/infrastructure/one-shot-deferral'
import { nextTurn } from '../../support/fake-fivem-connection'

const SOURCE = 7
const STOP_TEXT = 'The access system restarted.'

interface RecordingDeferral extends OneShotDeferral {
  readonly dones: (string | undefined)[]
}

function recordingDeferral(): RecordingDeferral {
  const dones: (string | undefined)[] = []
  return {
    dones,
    update: () => undefined,
    show: () => undefined,
    done: (text) => { dones.push(text) },
    settled: () => dones.length > 0,
  }
}

function lookupOf(answer: () => Promise<void>, wanted = true): ConnectingGroupLookup {
  return { wanted: () => wanted, lookUp: answer, forget: () => undefined }
}

function steps(): { joined: number[]; reported: unknown[]; report: (error: unknown) => void; join: () => void } {
  const joined: number[] = []
  const reported: unknown[] = []
  return { joined, reported, report: (error) => { reported.push(error) }, join: () => { joined.push(SOURCE) } }
}

describe('level wait at connection', () => {
  it('joins at once when no level is wanted', () => {
    const recorded = steps()
    createLevelWait().joinAfterLevels(lookupOf(() => new Promise(() => undefined), false), { source: SOURCE, deferral: recordingDeferral() }, recorded)
    expect(recorded.joined).toEqual([SOURCE])
  })

  it('joins once the levels are found', async () => {
    const recorded = steps()
    createLevelWait().joinAfterLevels(lookupOf(() => Promise.resolve()), { source: SOURCE, deferral: recordingDeferral() }, recorded)
    expect(recorded.joined).toEqual([])
    await nextTurn()
    expect(recorded.joined).toEqual([SOURCE])
  })

  it('reports a failed lookup, then joins without a level', async () => {
    const recorded = steps()
    const failure = new Error('lookup broken')
    createLevelWait().joinAfterLevels(lookupOf(() => Promise.reject(failure)), { source: SOURCE, deferral: recordingDeferral() }, recorded)
    await nextTurn()
    expect(recorded.reported).toEqual([failure])
    expect(recorded.joined).toEqual([SOURCE])
  })

  it('finishes a waiting player with the stop text and never joins him afterwards', async () => {
    const recorded = steps()
    const deferral = recordingDeferral()
    let answer = (): void => undefined
    const wait = createLevelWait()
    wait.joinAfterLevels(lookupOf(() => new Promise((resolve) => { answer = resolve })), { source: SOURCE, deferral }, recorded)
    wait.finishAll(() => STOP_TEXT)
    answer()
    await nextTurn()
    expect(deferral.dones).toEqual([STOP_TEXT])
    expect(recorded.joined).toEqual([])
  })

  it('leaves alone a player already answered, and never joins him', async () => {
    const recorded = steps()
    const deferral = recordingDeferral()
    let answer = (): void => undefined
    const wait = createLevelWait()
    wait.joinAfterLevels(lookupOf(() => new Promise((resolve) => { answer = resolve })), { source: SOURCE, deferral }, recorded)
    deferral.done()
    answer()
    await nextTurn()
    wait.finishAll(() => STOP_TEXT)
    expect(deferral.dones).toEqual([undefined])
    expect(recorded.joined).toEqual([])
  })

  it('still finishes the other waiting players when one done throws', () => {
    const wait = createLevelWait()
    const broken = { ...recordingDeferral(), done: () => { throw new Error('done broken') } }
    const other = recordingDeferral()
    const never = lookupOf(() => new Promise(() => undefined))
    wait.joinAfterLevels(never, { source: SOURCE, deferral: broken }, steps())
    wait.joinAfterLevels(never, { source: SOURCE + 1, deferral: other }, steps())
    expect(() => { wait.finishAll(() => STOP_TEXT) }).not.toThrow()
    expect(other.dones).toEqual([STOP_TEXT])
  })

  it('finishes the waiting players in English when the stop text cannot be formed', () => {
    const wait = createLevelWait()
    const deferral = recordingDeferral()
    wait.joinAfterLevels(lookupOf(() => new Promise(() => undefined)), { source: SOURCE, deferral }, steps())
    expect(() => { wait.finishAll(() => { throw new Error('translation broken') }) }).not.toThrow()
    expect(deferral.dones).toEqual([english['queue.restarted']])
  })

  it('still joins when forgetting the levels fails and the report throws too (t12 rereview)', () => {
    const recorded = steps()
    const broken: ConnectingGroupLookup = { wanted: () => true, lookUp: () => Promise.resolve(), forget: () => { throw new Error('forget broken') } }
    const report = (): void => { throw new Error('report broken') }
    expect(() => { createLevelWait().joinAfterLevels(broken, { source: SOURCE, deferral: recordingDeferral() }, { report, join: recorded.join }) }).not.toThrow()
    expect(recorded.joined).toEqual([SOURCE])
  })

  it('still joins after a failed lookup when the report itself throws', async () => {
    const recorded = steps()
    const report = (): void => { throw new Error('report broken') }
    createLevelWait().joinAfterLevels(lookupOf(() => Promise.reject(new Error('lookup broken'))), { source: SOURCE, deferral: recordingDeferral() }, { report, join: recorded.join })
    await nextTurn()
    await nextTurn()
    expect(recorded.joined).toEqual([SOURCE])
  })
})
