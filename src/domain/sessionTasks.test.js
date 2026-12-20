import { describe, expect, it } from 'vitest'
import { getTranslationTimeLimit, HELL_REQUIREMENTS, pickHellTask, pickLearningTask, studyAnswerChanges } from './sessionTasks.js'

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
  it.each([['select', 3], ['reverseSelect', 2]])('times only the last required %s success across sessions', (task, target) => {
    const word = { status: 1, learningProgress: { [task]: String(target - 1) } }
    expect(getTranslationTimeLimit({}, 'learning', task)).toBeNull()
    expect(getTranslationTimeLimit(word, 'learning', task)).toBe(4)
    expect(getTranslationTimeLimit(word, 'review', task)).toBeNull()
    const afterMiss = { ...word, ...studyAnswerChanges(word, 'learning', task, false, 1234) }
    expect(getTranslationTimeLimit(afterMiss, 'learning', task)).toBe(4)
    const afterSuccess = { ...afterMiss, ...studyAnswerChanges(afterMiss, 'learning', task, true, 2345) }
    expect(getTranslationTimeLimit(afterSuccess, 'learning', task)).toBeNull()
  })

  it('requires eight correct answers and varies the exercise after a miss', () => {
    let word = { status: 0, learningProgress: {} }
    for (let turn = 0; turn <= 8; turn++) {
      const task = pickLearningTask(word, () => 0)
      expect(task).not.toBe(word.lastLearningTask)
      word = { ...word, ...studyAnswerChanges(word, 'learning', task, turn > 0, 1234) }
      if (turn < 8) expect(word.status).toBe(1)
    }
    expect(word.learningProgress).toEqual({ select: 3, reverseSelect: 2, listening: 3 })
    expect(word).toMatchObject({ pendingDefense: 'learning', status: 1, cumulativeFailures: 1 })
    expect(word).not.toHaveProperty('lastReviewed')
    expect(word).not.toHaveProperty('successStreak')
    expect(pickLearningTask(word)).toBeNull()
  })

  it('retains the relevant counters for legacy learners without requiring spelling or sentence', () => {
    let word = { status: 1, learningProgress: { select: 2, listening: 2, sentence: 1, spelling: 1 } }
    expect(pickLearningTask(word)).toBe('reverseSelect')
    const remaining = []
    for (let turn = 0; turn < 4; turn++) {
      const task = pickLearningTask(word)
      remaining.push(task)
      word = { ...word, ...studyAnswerChanges(word, 'learning', task, true, 1234) }
    }
    expect(remaining.sort()).toEqual(['listening', 'reverseSelect', 'reverseSelect', 'select'])
    expect(word).toMatchObject({ status: 1, pendingDefense: 'learning' })
    expect(word.learningProgress).toEqual({ select: 3, reverseSelect: 2, listening: 3, sentence: 1, spelling: 1 })
  })

  it('only credits the three learning exercises and leaves already promoted words alone', () => {
    const word = { status: 1, learningProgress: { select: 2, reverseSelect: 1, listening: 2 } }
    for (const task of ['sentence', 'spelling']) {
      expect(studyAnswerChanges(word, 'learning', task, true, 1234)).toBeNull()
    }
    for (const status of [2, 3, 4]) {
      expect(studyAnswerChanges({ ...word, status }, 'learning', 'select', true, 1234)).toBeNull()
    }
  })
})

describe('pending Word Defense', () => {
  it.each([
    ['learning', 1, 'select'],
    ['review', 3, 'spelling'],
  ])('ignores stale %s answers while waiting for battle', (mode, status, task) => {
    const word = { status, pendingDefense: mode }
    expect(studyAnswerChanges(word, mode, task, true, 1234)).toBeNull()
    expect(studyAnswerChanges(word, mode, task, false, 1234)).toBeNull()
    if (mode === 'learning') expect(pickLearningTask(word)).toBeNull()
  })
})
