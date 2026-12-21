import { finishDefenseBatch } from './defenseQueue.js'
import { MASTERY_LEVEL, reviewInterval, reviewLevel } from './reviewSchedule.js'

// The entire library travels in one Firestore document. Store just one numeric
// row per active day, never a log of answers. Append new fields at the end.
const DAY_FIELDS = [
  'learned', 'reviewed', 'promoted', 'mastered', 'rescued', 'correct', 'answers',
  'elapsedMs', 'bestCombo', 'battles', 'wins',
]

export const dailyStats = (stats, date) => {
  const row = stats?.days?.[date]
  return Object.fromEntries(DAY_FIELDS.map((key, index) => [key, row?.[index] ?? 0]))
}

const saveDay = (stats, date, day) => ({
  ...stats,
  days: { ...stats.days, [date]: DAY_FIELDS.map(key => day[key]) },
})

// Keep imported string IDs distinct from numeric IDs in the same deck.
const missedKey = id => (typeof id === 'number' ? 'word-' : 'id-') + id

const addAnswer = (records, key, correct) => ({
  ...records,
  [key]: {
    correct: (records?.[key]?.correct ?? 0) + Number(correct),
    total: (records?.[key]?.total ?? 0) + 1,
  },
})

// Count accepted answers once alongside the word change. Only the transition
// into the queue finishes basic study. Retries affect accuracy, not word count.
export const recordStudyAnswer = (stats = {}, word, updated, event) => {
  const { date, mode, task, correct, elapsedMs, combo } = event
  const day = dailyStats(stats, date)
  day.answers++
  day.correct += Number(correct)
  day.elapsedMs += Math.round(elapsedMs)
  day.bestCombo = Math.max(day.bestCombo, combo)
  const next = { ...stats, tasks: addAnswer(stats.tasks, task, correct) }
  const completed = !word.pendingDefense && updated.pendingDefense === mode
  const rescued = mode === 'hell' && word.isNigate && !updated.isNigate
  if (completed || rescued) {
    const field = rescued ? 'rescued' : mode === 'learning' ? 'learned' : 'reviewed'
    // Retain IDs only for the current day to deduplicate repeat clears.
    const credited = stats.credited?.date === date ? stats.credited : { date }
    const ids = credited[field] ?? []
    if (!ids.includes(word.id)) {
      day[field]++
      next.credited = { ...credited, [field]: [...ids, word.id] }
    }
  }

  // The scheduler clears the plan at the start of each review and saves it
  // even on a miss. A later session must not turn a retry into a first try.
  if (mode === 'review' && !word.reviewPlan?.length &&
      !Object.values(word.reviewProgress ?? {}).some(value => value > 0)) {
    next.intervals = addAnswer(stats.intervals, reviewInterval(word), correct)
  }
  return saveDay(next, date, day)
}

// Apply a terminal result and its statistics in the same cloud write. The
// active deck may have changed since the battle started (e.g. on another tab).
export const recordDefenseResult = (deck, event) => {
  const { mode, date, at, won, bestCombo, elapsedMs, passedIds, misses } = event
  const updated = won ? finishDefenseBatch(deck, mode, passedIds, at) : deck
  const stats = deck.statistics ?? {}
  const day = dailyStats(stats, date)
  day.battles++
  day.wins += Number(won)
  day.elapsedMs += Math.round(elapsedMs)
  if (updated !== deck) {
    // Older queued cards may have already been promoted before this version.
    deck.words.forEach((word, index) => {
      if (word.pendingDefense !== mode || updated.words[index].pendingDefense) return
      day.promoted++
      if (mode === 'review' && reviewLevel(word) + 1 === MASTERY_LEVEL) day.mastered++
    })
  }

  const previous = stats.defense ?? {}
  const missed = { ...previous.missed }
  for (const { id, count } of misses) {
    const key = missedKey(id)
    missed[key] = (missed[key] ?? 0) + count
  }
  const defense = {
    battles: (previous.battles ?? 0) + 1,
    wins: (previous.wins ?? 0) + Number(won),
    perfect: (previous.perfect ?? 0) + Number(won && !misses.length),
    passed: (previous.passed ?? 0) + (won ? passedIds.length : 0),
    bestCombo: Math.max(previous.bestCombo ?? 0, bestCombo),
    missed,
  }
  return { ...updated, statistics: saveDay({ ...stats, defense }, date, day) }
}

export const mostMissed = (stats, words) => words
  .filter(word => !word.isDeleted && stats?.defense?.missed?.[missedKey(word.id)])
  .map(word => ({ ...word, misses: stats.defense.missed[missedKey(word.id)] }))
  .sort((a, b) => b.misses - a.misses)
  .slice(0, 10)
