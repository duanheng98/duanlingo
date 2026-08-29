import { describe, expect, it } from 'vitest'
import { HELL_REQUIREMENTS, pickHellTask } from './sessionTasks.js'

const completeTask = (progress, task) => ({
  ...progress,
  [task]: progress[task] + 1,
})

describe('pickHellTask', () => {
  it('can begin a fresh Hell sequence with either exercise', () => {
    expect(pickHellTask({ spelling: 0, listening: 0 }, () => 0)).toBe('spelling')
    expect(pickHellTask({ spelling: 0, listening: 0 }, () => 0.99)).toBe('listening')
  })

  it.each([
    [() => 0, ['spelling', 'listening', 'spelling', 'listening', 'spelling']],
    [() => 0.99, ['listening', 'spelling', 'spelling', 'listening', 'spelling']],
  ])('keeps all five required successes mixed', (random, expectedTasks) => {
    let progress = { spelling: 0, listening: 0 }
    const tasks = []

    while (tasks.length < 5) {
      const task = pickHellTask(progress, random)
      tasks.push(task)
      progress = completeTask(progress, task)
    }

    expect(tasks).toEqual(expectedTasks)
    expect(progress).toEqual(HELL_REQUIREMENTS)
    expect(pickHellTask(progress, random)).toBeNull()
  })

  it('only returns an exercise that still needs progress', () => {
    expect(pickHellTask({ spelling: 3, listening: 0 })).toBe('listening')
    expect(pickHellTask({ spelling: 0, listening: 2 })).toBe('spelling')
  })

  it('chooses the less-complete exercise instead of recreating fixed phases', () => {
    expect(pickHellTask({ spelling: 2, listening: 1 })).toBe('listening')
    expect(pickHellTask({ spelling: 1, listening: 1 })).toBe('spelling')
  })

  it('treats missing or invalid progress as zero without mutating it', () => {
    const progress = { spelling: -4, listening: 'invalid' }

    expect(pickHellTask(progress, () => 0.99)).toBe('listening')
    expect(progress).toEqual({ spelling: -4, listening: 'invalid' })
  })
})
