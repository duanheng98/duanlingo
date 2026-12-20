import { describe, expect, it } from 'vitest'
import { collectDefenseWord, defenseWords, finishDefenseBatch } from './defenseQueue.js'
import { nextReviewTime, STATUS } from './reviewSchedule.js'

const words = Array.from({ length: 14 }, (_, id) => ({ id, german: 'Wort ' + id, english: 'Word ' + id }))
const ids = words.map(word => word.id)
const now = Date.UTC(2026, 0, 1)
const day = 86_400_000

describe('Word Defense collection', () => {
  it('keeps distinct completed words in order by mode and does not backfill old words', () => {
    const deck = { words }
    expect(defenseWords(deck, 'learning')).toEqual([])
    const collected = [8, 3, 8, 0].reduce((d, id) => collectDefenseWord(d, 'learning', id), deck)
    const mixed = collectDefenseWord(collected, 'review', 3)
    expect(defenseWords(mixed, 'learning')).toEqual([words[8], words[3], words[0]])
    expect(defenseWords(mixed, 'review')).toEqual([words[3]])
    expect(collectDefenseWord(mixed, 'hell', 1)).toBe(mixed)
    expect(deck).toEqual({ words })
  })

  it('uses the latest translations, skips removed or incomplete words, and preserves overflow', () => {
    const edited = { ...words[3], english: 'edited' }
    const deck = {
      words: [edited, { ...words[1], isDeleted: true }, { ...words[2], english: '' }, ...words.slice(4)],
      defense: { learning: [...ids, 3], review: [1, 3] },
    }
    const eligible = defenseWords(deck, 'learning')
    expect(eligible).toEqual([edited, ...words.slice(4)])
    const result = finishDefenseBatch(deck, 'learning', eligible.slice(0, 10).map(word => word.id))
    expect(result.defense).toEqual({ learning: [13], review: [1, 3] })
    expect(result.words).toBe(deck.words)
  })

  it('records IDs in completion order even when the new pending marker is already set', () => {
    const pending = words.map(word => ({ ...word, pendingDefense: 'learning', status: STATUS.LEARNING }))
    const deck = { words: pending, defense: { learning: [3, 2, 1], review: [8] } }
    const saved = collectDefenseWord(deck, 'learning', 0)
    expect(saved.defense).toEqual({ learning: [3, 2, 1, ...ids.slice(4), 0], review: [8] })
    expect(collectDefenseWord(saved, 'learning', 0)).toBe(saved)
    expect(defenseWords(saved, 'learning').map(word => word.id)).toEqual(saved.defense.learning)
  })

  it('promotes only passed learning words and carries misses into the next batch without repeating basics', () => {
    const pending = words.map(word => ({
      ...word, status: STATUS.LEARNING, pendingDefense: 'learning',
      learningProgress: { select: 3, listening: 3, reverseSelect: 2 },
    }))
    const deck = { words: pending, defense: { learning: ids, review: [4] } }
    const before = structuredClone(deck)
    const passed = [0, 1, 3, 4, 5, 6, 7, 9]
    const result = finishDefenseBatch(deck, 'learning', passed, now)
    expect(result.defense).toEqual({ learning: [2, 8, 10, 11, 12, 13], review: [4] })
    for (const word of result.words) {
      if (passed.includes(word.id)) {
        expect(word).toMatchObject({ status: STATUS.REVIEW, successStreak: 0, lastReviewed: now })
        expect(word).not.toHaveProperty('pendingDefense')
        expect(nextReviewTime(word)).toBe(now + day)
      } else {
        expect(word).toBe(pending[word.id])
        expect(nextReviewTime(word)).toBe(Infinity)
      }
    }
    expect(deck).toEqual(before)
    expect(finishDefenseBatch(result, 'learning', passed, now + day)).toBe(result)
    const replay = finishDefenseBatch(result, 'learning', [2], now + day)
    expect(replay.words[2]).toMatchObject({ status: STATUS.REVIEW, lastReviewed: now + day })
    expect(replay.defense.learning).toEqual([8, 10, 11, 12, 13])
  })

  it('awards mastery once per successful review while a missed word keeps its exact saved plan and level', () => {
    const pending = words.slice(0, 10).map(word => ({
      ...word, status: STATUS.DRIFTING, pendingDefense: 'review', successStreak: 2,
      reviewPlan: ['listening', 'select', 'spelling'], reviewProgress: { listening: 1, select: 1, spelling: 1 },
      lastReviewed: now - 7 * day, reviewPairIndex: 2,
    }))
    const deck = { words: pending, defense: { review: ids.slice(0, 10) } }
    expect(finishDefenseBatch(deck, 'review', [], now)).toBe(deck)
    const result = finishDefenseBatch(deck, 'review', [1, 1, 2, 3, 4, 5, 6, 7, 8, 9], now)
    expect(result.defense.review).toEqual([0])
    expect(result.words[0]).toBe(pending[0])
    expect(result.words[1]).toMatchObject({
      status: STATUS.MASTERED, successStreak: 3, lastReviewed: now, reviewPairIndex: 3,
    })
    expect(nextReviewTime(result.words[1])).toBe(now + 5 * day)
    expect(finishDefenseBatch(result, 'review', [1, 2], now + day)).toBe(result)
  })

  it('consumes legacy IDs without re-awarding them or disturbing another pending mode', () => {
    const legacy = { ...words[0], status: STATUS.MASTERED, successStreak: 3, lastReviewed: now - day }
    const pending = { ...words[1], status: STATUS.DRIFTING, pendingDefense: 'review', successStreak: 1 }
    const deck = { words: [legacy, pending], defense: { learning: [0, 1], review: [0, 1] } }
    const result = finishDefenseBatch(deck, 'learning', [0, 1], now)
    expect(result.words).toBe(deck.words)
    expect(result.defense).toEqual({ learning: [], review: [0, 1] })
    const review = finishDefenseBatch(result, 'review', [0, 1], now)
    expect(review.words[0]).toBe(legacy)
    expect(review.words[1]).toMatchObject({ status: STATUS.REVIEW, successStreak: 2, lastReviewed: now })
  })
})
