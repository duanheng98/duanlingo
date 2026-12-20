import { STATUS } from './reviewSchedule.js'

export const SESSION_APPEARANCE_LIMIT = 3
const SESSION_SIZES = { learning: 8, review: 10 }
const MIN_GAP = 3
const MAX_GAP = 5
export const HISTORY_LIMIT = MAX_GAP + 1

// Keep the spacing rule across an exit or a new session without extra cloud writes.
export const recentSessionIds = cards => cards
  .filter(card => !card.isDeleted && card.lastInteraction > 0)
  .sort((a, b) => a.lastInteraction - b.lastInteraction)
  .slice(-HISTORY_LIMIT)
  .map(card => card.id)

const hasReviewProgress = card => (
  card.reviewPlan?.length > 0 ||
  Object.values(card.reviewProgress ?? {}).some(count => count > 0)
)

// Draw without replacement from private buckets, leaving the deck in its original order.
const draw = (cards, count, random) => {
  const result = []
  while (cards.length && result.length < count) {
    const index = Math.floor(random() * cards.length)
    result.push(cards[index])
    cards[index] = cards[cards.length - 1]
    cards.pop()
  }
  return result
}

export const isSessionCandidate = (card, mode) => {
  if (card.isDeleted || card.pendingDefense) return false
  if (mode === 'learning') return card.status === STATUS.LEARNING || card.status === STATUS.NEW
  return mode === 'review' && card.status === STATUS.DRIFTING
}

export const selectSessionPool = (vocabList, mode, random = Math.random) => {
  const limit = SESSION_SIZES[mode]
  const started = []
  const remaining = []
  for (const card of vocabList) {
    if (!isSessionCandidate(card, mode)) continue
    const inProgress = mode === 'learning' ? card.status === STATUS.LEARNING : hasReviewProgress(card)
    if (inProgress) started.push(card)
    else remaining.push(card)
  }
  const selected = draw(started, limit, random)
  return selected.concat(draw(remaining, limit - selected.length, random))
}

// History is oldest first. A six-answer window distinguishes gaps of 0–5
// from cards that have waited longer or haven't yet appeared.
export const pickSessionCard = (pool, stats, recentIds, random = Math.random) => {
  const appearances = card => stats[card.id]?.appearances ?? 0
  const gap = card => {
    const index = recentIds.lastIndexOf(card.id)
    return index === -1 ? Infinity : recentIds.length - index - 1
  }
  const available = pool.filter(card => !card.isDeleted && !card.pendingDefense && appearances(card) < SESSION_APPEARANCE_LIMIT)
  if (!available.length) return null

  // When the pool shrinks, use the longest possible gap instead of stalling.
  const minimum = Math.min(MIN_GAP, Math.max(...available.map(gap)))
  const spaced = available.filter(card => gap(card) >= minimum)
  const fewest = Math.min(...spaced.map(appearances))
  const balanced = spaced.filter(card => appearances(card) === fewest)
  const overdue = balanced.filter(card => gap(card) > MAX_GAP)
  const choices = overdue.length ? overdue : balanced
  return choices[Math.floor(random() * choices.length)]
}
