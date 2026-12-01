import { describe, expect, it } from 'vitest'
import { createFakeTimer } from './fake-timer'

describe('fake timer', () => {
  it('runs due tasks in the order of their due time, not of their arming', () => {
    const timer = createFakeTimer()
    const ran: string[] = []
    timer.after(2000, () => ran.push('late'))
    timer.after(1000, () => ran.push('early'))
    timer.advance(5000)
    expect(ran).toEqual(['early', 'late'])
  })

  it('never runs a task cancelled by an earlier task of the same advance', () => {
    const timer = createFakeTimer()
    const ran: string[] = []
    let cancelSecond = (): void => undefined
    timer.after(1000, () => { ran.push('first'); cancelSecond() })
    cancelSecond = timer.after(2000, () => ran.push('second'))
    timer.advance(5000)
    expect(ran).toEqual(['first'])
  })

  it('counts a task armed during an advance from the due time of the task that armed it', () => {
    const timer = createFakeTimer()
    const ran: string[] = []
    timer.after(1000, () => { ran.push('first'); timer.after(1000, () => ran.push('armed at 1000')) })
    timer.advance(2500)
    expect(ran).toEqual(['first', 'armed at 1000'])
  })

  it('keeps a task that is not due yet, and counts only the tasks still armed', () => {
    const timer = createFakeTimer()
    const ran: string[] = []
    timer.after(1000, () => ran.push('due'))
    const cancel = timer.after(3000, () => ran.push('cancelled'))
    timer.after(3000, () => ran.push('later'))
    timer.advance(1000)
    cancel()
    expect(ran).toEqual(['due'])
    expect(timer.pending()).toBe(1)
    timer.advance(2000)
    expect(ran).toEqual(['due', 'later'])
    expect(timer.delays).toEqual([1000, 3000, 3000])
  })
})
