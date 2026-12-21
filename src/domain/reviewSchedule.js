// These numbers are part of the existing Firestore vocabulary records.
export const STATUS = Object.freeze({
  NEW: 0,
  LEARNING: 1,
  REVIEW: 2,
  DRIFTING: 3,
  MASTERED: 4,
})

const DAY = 24 * 60 * 60 * 1000
export const INTERVAL_DAYS = [1, 2, 3, 5, 8, 13, 21, 30]
export const MASTERY_LEVEL = 3

// Keep successStreak as the persisted review level. Older mastered words may
// lack a streak, but must keep their level when they become due.
export const reviewLevel = word => Math.max(
  word.status === STATUS.MASTERED ? MASTERY_LEVEL : 0,
  Number.isInteger(word.successStreak) ? word.successStreak : 0,
)

export const reviewInterval = word => INTERVAL_DAYS[Math.min(reviewLevel(word), INTERVAL_DAYS.length - 1)]

export const completeStage = (level, now) => ({
  lastReviewed: now,
  successStreak: level,
  status: level >= MASTERY_LEVEL ? STATUS.MASTERED : STATUS.REVIEW,
})

// All six pairs occur once per cycle, even after the interval reaches its cap.
const REVIEW_PAIRS = [
  ['reverseSelect', 'listening'],
  ['select', 'sentence'],
  ['listening', 'select'],
  ['reverseSelect', 'sentence'],
  ['sentence', 'listening'],
  ['select', 'reverseSelect'],
]
const REVIEW_TASKS = ['select', 'reverseSelect', 'listening', 'sentence']

export const getReviewPlan = word => {
  const saved = word.reviewPlan
  if (Array.isArray(saved) && saved.length === 3 && new Set(saved).size === 3
    && (saved[0] === 'spelling' || saved[2] === 'spelling')
    && saved.every(task => task === 'spelling' || REVIEW_TASKS.includes(task))) {
    return saved
  }

  const level = reviewLevel(word)
  // Older in-progress reviews have counters but no plan. Credit their answers
  // before choosing any new exercises, including a single successful spelling.
  const done = REVIEW_TASKS.filter(task => word.reviewProgress?.[task] > 0)
  const pair = REVIEW_PAIRS[word.reviewPairIndex] ?? REVIEW_PAIRS[level % REVIEW_PAIRS.length]
  const topics = [...new Set([...done, ...pair])].slice(0, 2)
  return level < MASTERY_LEVEL ? [...topics, 'spelling'] : ['spelling', ...topics]
}

export const pickReviewTask = (word, attempted = []) => {
  if (word.pendingDefense) return null
  return getReviewPlan(word).find(
    task => !attempted.includes(task) && !(word.reviewProgress?.[task] > 0),
  ) ?? null
}

// Continue after the actual pair, even if a legacy plan or a failure reset
// made it differ from the default for this level.
export const completeReview = (word, now) => {
  const plan = getReviewPlan(word)
  const pairIndex = REVIEW_PAIRS.findIndex(pair => pair.every(task => plan.includes(task)))
  return {
    ...completeStage(reviewLevel(word) + 1, now),
    reviewPairIndex: (pairIndex + 1) % REVIEW_PAIRS.length,
  }
}

export const nextReviewTime = word => {
  if (word.isDeleted || word.isNigate || word.pendingDefense) return Infinity
  if (word.status !== STATUS.REVIEW && word.status !== STATUS.MASTERED) return Infinity

  const lastReview = Number(word.lastReviewed) || Number(word.lastInteraction) || 0
  return lastReview + reviewInterval(word) * DAY
}

// Only start a fresh review when a completed stage comes due. An unfinished
// Drifting word keeps its plan and answers no matter how much time passes.
export const refreshSchedule = (words, now) => {
  let nextDue = Infinity
  let changed = false
  const result = words.map(word => {
    if (word.pendingDefense) return word
    // A legacy review could contain two translations and one spelling,
    // yet still be incomplete under the old five-answer rule. Let the player
    // defend it without answering those exercises again.
    if (word.status === STATUS.DRIFTING && !word.isDeleted
      && word.reviewProgress?.spelling > 0 && !pickReviewTask(word)) {
      changed = true
      return { ...word, reviewPlan: getReviewPlan(word), pendingDefense: 'review' }
    }
    const due = nextReviewTime(word)
    if (due > now) {
      nextDue = Math.min(nextDue, due)
      return word
    }
    changed = true
    return {
      ...word,
      status: STATUS.DRIFTING,
      successStreak: reviewLevel(word),
      reviewProgress: {},
      reviewPlan: [],
    }
  })
  return { words: changed ? result : words, nextDue }
}
