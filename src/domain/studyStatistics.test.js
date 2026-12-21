import { describe, expect, it } from 'vitest'
import { STATUS } from './reviewSchedule.js'
import { studyAnswerChanges } from './sessionTasks.js'
import { dailyStats, mostMissed, recordDefenseResult, recordStudyAnswer } from './studyStatistics.js'

const today = '2026-12-21'
const tomorrow = '2026-12-22'
const bread = { id: 0, german: 'das Brot', english: 'bread', status: STATUS.LEARNING }
const flower = { id: 1, german: 'die Blume', english: 'flower', status: STATUS.LEARNING }
const answer = { date: today, mode: 'learning', task: 'select', correct: true, elapsedMs: 1200, combo: 1 }

describe('study statistics', () => {
  it('counts attempts for accuracy but credits only distinct completed words each day', () => {
    const partial = { ...bread, learningProgress: { select: 1 } }
    const queued = { ...bread, pendingDefense: 'learning' }
    const initial = recordStudyAnswer(undefined, bread, partial, answer)
    const first = recordStudyAnswer(initial, partial, queued, { ...answer, combo: 2 })
    const second = recordStudyAnswer(first, flower, { ...flower, pendingDefense: 'learning' }, {
      ...answer, task: 'listening', combo: 3,
    })
    const repeat = recordStudyAnswer(second, partial, queued, answer)
    expect(dailyStats(initial, today)).toMatchObject({ learned: 0, answers: 1 })
    expect(dailyStats(repeat, today)).toMatchObject({
      learned: 2, reviewed: 0, promoted: 0, mastered: 0, correct: 4, answers: 4, bestCombo: 3, elapsedMs: 4800,
    })
    expect(repeat.tasks.select).toEqual({ correct: 3, total: 3 })
    expect(dailyStats(repeat, tomorrow)).toMatchObject({ learned: 0, answers: 0, elapsedMs: 0 })
  })

  it('credits a Hell rescue on clearing, once per word per date', () => {
    const struggling = { ...flower, isNigate: true }
    const event = { ...answer, mode: 'hell', task: 'spelling' }
    const partial = recordStudyAnswer({}, struggling, struggling, event)
    const cleared = recordStudyAnswer(partial, struggling, flower, event)
    const repeat = recordStudyAnswer(cleared, struggling, flower, event)
    const next = recordStudyAnswer(repeat, struggling, flower, { ...event, date: tomorrow })
    expect(dailyStats(partial, today).rescued).toBe(0)
    expect(dailyStats(next, today)).toMatchObject({ rescued: 1, learned: 0, reviewed: 0, answers: 3 })
    expect(dailyStats(next, tomorrow)).toMatchObject({ rescued: 1, answers: 1 })
  })

  it('preserves a missed first review attempt when a later session finishes the word', () => {
    let word = { ...bread, status: STATUS.DRIFTING, successStreak: 2, reviewProgress: {} }
    let stats
    const review = (date, task, correct, combo) => {
      const event = { ...answer, date, mode: 'review', task, correct, combo }
      const changes = studyAnswerChanges(word, event.mode, task, correct, Date.parse(date))
      const updated = { ...word, ...changes }
      stats = recordStudyAnswer(stats, word, updated, event)
      word = updated
    }
    review(today, 'listening', false, 0)
    review(tomorrow, 'listening', true, 1)
    review(tomorrow, 'select', true, 2)
    review(tomorrow, 'spelling', true, 3)
    expect(stats.intervals).toEqual({ 3: { correct: 0, total: 1 } })
    expect(stats.tasks.listening).toEqual({ correct: 1, total: 2 })
    expect(dailyStats(stats, today)).toMatchObject({ answers: 1, correct: 0, reviewed: 0 })
    expect(dailyStats(stats, tomorrow)).toMatchObject({ answers: 3, correct: 3, reviewed: 1, mastered: 0 })
  })
})

describe('Word Defense statistics', () => {
  const words = Array.from({ length: 10 }, (_, id) => ({
    id, german: `Wort ${id}`, english: `word ${id}`, status: STATUS.DRIFTING, pendingDefense: 'review', successStreak: 1,
  }))
  const ids = words.map(word => word.id)
  const deck = { words, defense: { review: ids } }
  const win = {
    date: tomorrow, at: new Date(2026, 11, 22, 12).getTime(), mode: 'review',
    won: true, passedIds: ids, misses: [], bestCombo: 30, elapsedMs: 47000,
  }

  it('credits promotions on battle day, including only new mastery and excluding legacy queued cards', () => {
    const cards = [...words]
    const before = {
      ...bread, status: STATUS.DRIFTING, successStreak: 2,
      reviewPlan: ['listening', 'select', 'spelling'], reviewProgress: { listening: 1, select: 1 },
    }
    cards[0] = { ...before, pendingDefense: 'review', reviewProgress: { ...before.reviewProgress, spelling: 1 } }
    cards[1] = { ...words[1], successStreak: 3 }
    cards[2] = { ...flower, id: 2, status: STATUS.REVIEW, successStreak: 2 }
    const statistics = recordStudyAnswer({}, before, cards[0], { ...answer, mode: 'review', task: 'spelling' })
    const result = recordDefenseResult({ ...deck, words: cards, statistics }, win)
    expect(dailyStats(result.statistics, today)).toMatchObject({ reviewed: 1, promoted: 0, mastered: 0 })
    expect(dailyStats(result.statistics, tomorrow)).toMatchObject({
      reviewed: 0, promoted: 9, mastered: 1, battles: 1, wins: 1, elapsedMs: 47000,
    })
    expect(result.statistics.defense).toMatchObject({ battles: 1, perfect: 1, passed: 10, bestCombo: 30 })
    expect(result.words[2]).toEqual(cards[2])
    expect(result.defense.review).toEqual([])
  })

  it('records losses without promotions and accumulates target misses across attempts', () => {
    const loss = recordDefenseResult(deck, {
      ...win, won: false, passedIds: [], misses: [{ id: 0, count: 3 }, { id: 1, count: 2 }], bestCombo: 8,
    })
    expect(loss.words).toEqual(words)
    expect(loss.defense.review).toEqual(ids)
    expect(dailyStats(loss.statistics, tomorrow)).toMatchObject({ battles: 1, wins: 0, promoted: 0 })
    const retry = recordDefenseResult(loss, {
      ...win, passedIds: ids.slice(1), misses: [{ id: 0, count: 2 }], bestCombo: 19,
    })
    expect(retry.defense.review).toEqual([0])
    expect(dailyStats(retry.statistics, tomorrow)).toMatchObject({ battles: 2, wins: 1, promoted: 9, elapsedMs: 94000 })
    expect(retry.statistics.defense).toMatchObject({ battles: 2, wins: 1, perfect: 0, passed: 9, bestCombo: 19 })
    expect(mostMissed(retry.statistics, words)).toEqual([
      { ...words[0], misses: 5 }, { ...words[1], misses: 2 },
    ])
  })

  it('ranks the ten most missed active words, even after deleting the previous leader', () => {
    const cards = Array.from({ length: 12 }, (_, id) => ({ id, german: `Wort ${id}`, isDeleted: id === 11 }))
    const missed = Object.fromEntries(cards.map(({ id }) => ['word-' + id, id + 1]))
    const top = mostMissed({ defense: { missed } }, cards)
    expect(top.map(word => word.id)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1])
  })

  it('distinguishes imported string IDs from numeric IDs', () => {
    const cards = [bread, { ...flower, id: '0' }]
    const result = recordDefenseResult({ words: cards }, {
      ...win, won: false, passedIds: [], misses: [{ id: '0', count: 2 }, { id: 0, count: 1 }],
    })
    expect(mostMissed(result.statistics, cards).map(word => [word.id, word.misses])).toEqual([['0', 2], [0, 1]])
  })
})
