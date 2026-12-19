import { describe, expect, it } from 'vitest'
import { HELL_REQUIREMENTS, pickHellTask, pickLearningTask, studyAnswerChanges } from './sessionTasks.js'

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

describe('learning tasks', () => {
  it('does not repeat a type when another unfinished exercise is available', () => {
    let word = { status: 0, learningProgress: {} }
    for (const correct of [false, true, true, true, true, true]) {
      const task = pickLearningTask(word, () => 0)
      expect(task).not.toBe(word.lastLearningTask)
      word = { ...word, ...studyAnswerChanges(word, 'learning', task, correct, 1234) }
    }
    expect(word.learningProgress).toEqual({ select: 2, reverseSelect: 1, listening: 2 })
    expect(word).toMatchObject({ lastReviewed: 1234, status: 2, successStreak: 0, cumulativeFailures: 1 })
    expect(pickLearningTask(word)).toBeNull()
  })

  it('retains the relevant counters for legacy learners without requiring spelling or sentence', () => {
    const word = { status: 1, learningProgress: { select: 2, listening: 2, sentence: 1, spelling: 1 } }
    expect(pickLearningTask(word)).toBe('reverseSelect')
    const changes = studyAnswerChanges(word, 'learning', 'reverseSelect', true, 1234)
    expect(changes.status).toBe(2)
    expect(changes.learningProgress).toEqual({ ...word.learningProgress, reverseSelect: 1 })
  })
})
