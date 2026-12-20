import { describe, expect, it } from 'vitest'
import {
  getReviewPlan, nextReviewTime, pickReviewTask, refreshSchedule, STATUS,
} from './reviewSchedule.js'
import { studyAnswerChanges } from './sessionTasks.js'
import { normalizeVocabItem } from './vocabulary.js'
import { defenseWords, finishDefenseBatch } from './defenseQueue.js'

const DAY = 86_400_000
const start = Date.UTC(2026, 0, 1)
const scheduledWord = (level = 0) => normalizeVocabItem({
  id: 0, german: 'das Haus', english: 'house',
  status: level >= 3 ? STATUS.MASTERED : STATUS.REVIEW,
  successStreak: level,
  lastReviewed: start,
  reviewProgress: { spelling: 1, select: 1, sentence: 1 },
  reviewPlan: ['select', 'sentence', 'spelling'],
})

describe('review scheduling', () => {
  it('uses the actual completion time and caps the interval, not the level', () => {
    let word = scheduledWord()
    const variants = new Set()
    for (const [level, days] of [1, 2, 3, 5, 8, 13, 21, 30, 30, 30].entries()) {
      const expected = word.lastReviewed + days * DAY
      const words = [word]
      const early = refreshSchedule(words, expected - 1)
      expect(early.words).toBe(words)
      expect(early.nextDue).toBe(expected)
      word = refreshSchedule(words, expected).words[0]
      expect(word).toMatchObject({
        status: STATUS.DRIFTING, successStreak: level, reviewPlan: [], reviewProgress: {},
      })

      const tasks = getReviewPlan(word)
      expect(new Set(tasks).size).toBe(3)
      expect(tasks[level < 3 ? 2 : 0]).toBe('spelling')
      variants.add([...tasks].sort().join(','))
      // Complete the review late. A due date never advances by itself.
      const answeredAt = expected + 2 * DAY
      const previousReview = word.lastReviewed
      for (const task of tasks) {
        expect(pickReviewTask(word)).toBe(task)
        word = { ...word, ...studyAnswerChanges(word, 'review', task, true, answeredAt) }
      }
      expect(word).toMatchObject({
        status: STATUS.DRIFTING, pendingDefense: 'review', successStreak: level, lastReviewed: previousReview,
      })
      expect(nextReviewTime(word)).toBe(Infinity)
      const completedAt = answeredAt + 3 * DAY
      const pending = [word]
      expect(refreshSchedule(pending, completedAt).words).toBe(pending)
      word = finishDefenseBatch({ words: pending, defense: { review: [0] } }, 'review', [0], completedAt).words[0]
      expect(word).not.toHaveProperty('pendingDefense')
      expect(word).toMatchObject({
        status: level >= 2 ? STATUS.MASTERED : STATUS.REVIEW,
        successStreak: level + 1,
        lastReviewed: completedAt,
      })
      expect(pickReviewTask(word)).toBeNull()
    }
    expect(variants.size).toBe(6)
  })

  it('recovers the initial mastery level of a legacy mastered card', () => {
    const word = { ...scheduledWord(3), successStreak: 0 }
    expect(nextReviewTime(word)).toBe(start + 5 * DAY)
    const [due] = refreshSchedule([word], start + 5 * DAY).words
    expect(due.successStreak).toBe(3)
    expect(pickReviewTask(due)).toBe('spelling')
  })

  it('keeps already due work and ignores deleted, NIGATE and learning cards', () => {
    const excluded = [
      { ...scheduledWord(), isDeleted: true },
      { ...scheduledWord(), isNigate: true },
      { ...scheduledWord(), pendingDefense: 'review' },
      { ...scheduledWord(), status: STATUS.LEARNING },
      { status: STATUS.DRIFTING, reviewProgress: { select: 1 }, lastInteraction: start },
    ]
    const result = refreshSchedule(excluded, start + 120 * DAY)
    expect(result.words).toBe(excluded)
    expect(result.nextDue).toBe(Infinity)
  })

  it('credits existing answers when an older review has no saved plan', () => {
    const word = normalizeVocabItem({
      status: STATUS.DRIFTING, reviewProgress: { sentence: 1, spelling: 1 },
    })
    expect(getReviewPlan(word)).toContain('sentence')
    const next = pickReviewTask(word)
    expect(['select', 'reverseSelect', 'listening']).toContain(next)
    const result = studyAnswerChanges(word, 'review', next, true, start)
    expect(result).toMatchObject({ pendingDefense: 'review' })
    expect(result).not.toHaveProperty('successStreak')
  })

  it('queues a completed legacy review for defense without repeating tasks or promoting early', () => {
    const word = normalizeVocabItem({
      id: 1, german: 'das Haus', english: 'house',
      status: STATUS.DRIFTING, lastInteraction: start,
      reviewProgress: { spelling: 1, sentence: 1, select: 1 },
    })
    const { words, nextDue } = refreshSchedule([word], start + DAY)
    expect(words[0]).toMatchObject({ status: STATUS.DRIFTING, pendingDefense: 'review', successStreak: 0, lastReviewed: 0 })
    expect(nextDue).toBe(Infinity)
    expect(defenseWords({ words }, 'review')).toEqual(words)
    expect(refreshSchedule(words, start + DAY).words).toBe(words)
    const result = finishDefenseBatch({ words }, 'review', [1], start + DAY)
    expect(result.words[0]).toMatchObject({ status: STATUS.REVIEW, successStreak: 1, lastReviewed: start + DAY })
    const [next] = refreshSchedule(result.words, start + 3 * DAY).words
    expect(getReviewPlan(next).sort()).not.toEqual(['select', 'sentence', 'spelling'])
  })

  it('keeps a partially answered plan after a NIGATE reset, reloading and a long delay', () => {
    const word = normalizeVocabItem({
      status: STATUS.DRIFTING, successStreak: 3, cumulativeFailures: 1,
    })
    const plan = getReviewPlan(word)
    const progress = studyAnswerChanges(word, 'review', plan[0], true, start)
    const partial = { ...word, ...progress }
    const missed = studyAnswerChanges(partial, 'review', plan[1], false, start + 100)
    const saved = normalizeVocabItem({ ...partial, ...missed })
    const [restored] = refreshSchedule([saved], start + 10 * DAY).words
    expect(restored).toMatchObject({ isNigate: true, successStreak: 0, reviewProgress: { spelling: 1 } })
    expect(getReviewPlan(restored)).toEqual(plan)
    expect(pickReviewTask(restored, [plan[1]])).toBe(plan[2])
    expect(pickReviewTask(restored)).toBe(plan[1])
  })
})
