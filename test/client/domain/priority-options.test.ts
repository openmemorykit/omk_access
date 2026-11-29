import { describe, expect, it } from 'vitest'
import { optionIdOf, priorityOfOption, PriorityOption } from '../../../src/client/domain/priority-options'

describe('priority options', () => {
  it('turns a level name into an option id and back', () => {
    expect(priorityOfOption(optionIdOf('vip'))).toBe('vip')
    expect(priorityOfOption(optionIdOf('a_b-9'))).toBe('a_b-9')
  })

  it('reads the None option as no level', () => {
    expect(priorityOfOption(PriorityOption.None)).toBeNull()
  })

  it('refuses an option id that is neither None nor a level, instead of clearing the level', () => {
    expect(priorityOfOption('priority.other')).toBeUndefined()
    expect(priorityOfOption('')).toBeUndefined()
    expect(priorityOfOption('priority.level.')).toBeUndefined()
  })
})
