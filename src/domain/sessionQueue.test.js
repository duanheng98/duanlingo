import { describe, expect, it } from 'vitest'
import { STATUS } from './reviewSchedule.js'
import { isSessionCandidate, pickSessionCard, recentSessionIds, selectSessionPool, SESSION_APPEARANCE_LIMIT } from './sessionQueue.js'

const cards = (count, status = STATUS.NEW) => Array.from(
  { length: count }, (_, id) => ({ id, status }),
)
const first = () => 0
const last = () => 0.999

describe('selectSessionPool', () => {
  it('fills eight learning slots with unfinished words first, without changing the deck', () => {
    const deck = [
      ...cards(12),
      { id: 12, status: STATUS.LEARNING },
      { id: 13, status: STATUS.LEARNING, isDeleted: true },
      { id: 14, status: STATUS.DRIFTING },
    ]
    const before = structuredClone(deck)
    const pool = selectSessionPool(deck, 'learning', first)
    expect(pool[0].id).toBe(12)
    expect(pool.slice(1).every(card => card.status === STATUS.NEW)).toBe(true)
    expect(new Set(pool.map(card => card.id)).size).toBe(8)
    expect(deck).toEqual(before)
  })

  it('caps the pool even when more than eight words are already in learning', () => {
    expect(selectSessionPool(cards(15, STATUS.LEARNING), 'learning', last)).toHaveLength(8)
  })

  it('prioritizes unfinished review plans and legacy progress over other due words', () => {
    const deck = [
      ...cards(15, STATUS.DRIFTING),
      { id: 15, status: STATUS.DRIFTING, reviewProgress: { listening: 1 } },
      { id: 16, status: STATUS.DRIFTING, reviewProgress: { sentence: 1 } },
      { id: 17, status: STATUS.DRIFTING, reviewPlan: ['select', 'listening', 'spelling'] },
      { id: 18, status: STATUS.DRIFTING, reviewProgress: { select: 1 }, isDeleted: true },
      { id: 19, status: STATUS.MASTERED },
      { id: 20, status: STATUS.REVIEW },
    ]
    const pool = selectSessionPool(deck, 'review', last)
    expect(pool).toHaveLength(10)
    expect(new Set(pool.slice(0, 3).map(card => card.id))).toEqual(new Set([15, 16, 17]))
    expect(pool.every(card => card.id < 18)).toBe(true)
  })

  it('does not fill an empty review with cards from other stages', () => {
    expect(selectSessionPool(cards(5, STATUS.LEARNING), 'review')).toEqual([])
  })

  it.each([['learning', STATUS.LEARNING], ['review', STATUS.DRIFTING]])(
    'keeps a completed %s word out of new and ongoing sessions while it waits for defense',
    (mode, status) => {
      const pending = { id: 0, status, pendingDefense: mode }
      const incomplete = { id: 1, status }
      expect(isSessionCandidate(pending, mode)).toBe(false)
      expect(isSessionCandidate(incomplete, mode)).toBe(true)
      expect(selectSessionPool([pending, incomplete], mode)).toEqual([incomplete])
      expect(pickSessionCard([pending], {}, [])).toBeNull()
    },
  )
})

describe('pickSessionCard', () => {
  it('does not immediately repeat the last word when starting another session', () => {
    const pool = [{ id: 1, lastInteraction: 30 }, { id: 2, lastInteraction: 10 }, { id: 3 }]
    const recent = recentSessionIds(pool)
    expect(recent).toEqual([2, 1])
    expect(pickSessionCard(pool, {}, recent, first).id).toBe(3)
  })

  it('balances appearances after spacing, and gives overdue cards priority among ties', () => {
    const pool = cards(8)
    const stats = Object.fromEntries(pool.map(card => [card.id, { appearances: 1 }]))
    const history = [2, 3, 4, 5, 6, 7]
    expect(pickSessionCard(pool, stats, history, last).id).toBe(1)
    stats[0].appearances = 2
    stats[1].appearances = 2
    expect(pickSessionCard(pool, stats, history, last).id).toBe(4)
  })

  it('avoids the previous card even when it has fewer appearances', () => {
    const stats = { 0: { appearances: 1 }, 1: { appearances: 2 } }
    expect(pickSessionCard(cards(2), stats, [1, 0], first).id).toBe(1)
  })

  it('uses the longest possible interval in a small pool, including repeated history', () => {
    expect(pickSessionCard(cards(3), {}, [2, 0, 1, 2], last).id).toBe(0)
    expect(pickSessionCard(cards(1), {}, [0], first).id).toBe(0)
  })

  it('does not select deleted or exhausted cards', () => {
    const pool = [...cards(1), { id: 1, isDeleted: true }]
    expect(pickSessionCard(pool, { 0: { appearances: 3 } }, [0])).toBeNull()
    expect(pickSessionCard([], {}, [])).toBeNull()
  })

  it.each([4, 6, 8, 10])('spaces every repetition through a full %i-word session', count => {
    const pool = cards(count)
    const stats = {}
    const recent = []
    expect(SESSION_APPEARANCE_LIMIT).toBe(3)
    for (let turn = 0; turn < count * SESSION_APPEARANCE_LIMIT; turn++) {
      const { id } = pickSessionCard(pool, stats, recent, turn % 2 ? first : last)
      expect(recent.slice(-3)).not.toContain(id)
      stats[id] = { appearances: (stats[id]?.appearances ?? 0) + 1 }
      recent.push(id)
      if (recent.length > 6) recent.shift()
    }
    expect(pickSessionCard(pool, stats, recent)).toBeNull()
  })
})
