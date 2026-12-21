import { getReviewPlan, pickReviewTask, STATUS } from './reviewSchedule.js'

export const HELL_REQUIREMENTS = Object.freeze({
  spelling: 3,
  listening: 2,
})

const safeProgress = (value) => {
  const numericValue = Number(value)
  return Number.isFinite(numericValue) ? Math.max(0, numericValue) : 0
}

/**
 * Keeps Hell Training mixed while still requiring exactly three spelling and
 * two listening successes. The less-complete skill is chosen first; a fresh
 * tie is randomized so every word does not begin with the same exercise.
 */
export const pickHellTask = (progress = {}, random = Math.random) => {
  const spelling = safeProgress(progress?.spelling)
  const listening = safeProgress(progress?.listening)
  const spellingComplete = spelling >= HELL_REQUIREMENTS.spelling
  const listeningComplete = listening >= HELL_REQUIREMENTS.listening

  if (spellingComplete && listeningComplete) return null
  if (spellingComplete) return 'listening'
  if (listeningComplete) return 'spelling'

  const spellingRatio = spelling / HELL_REQUIREMENTS.spelling
  const listeningRatio = listening / HELL_REQUIREMENTS.listening

  if (spellingRatio < listeningRatio) return 'spelling'
  if (listeningRatio < spellingRatio) return 'listening'

  const spellingShare = HELL_REQUIREMENTS.spelling
    / (HELL_REQUIREMENTS.spelling + HELL_REQUIREMENTS.listening)
  return random() < spellingShare ? 'spelling' : 'listening'
}

const LEARNING_TARGETS = { select: 3, reverseSelect: 2, listening: 3 }

export const getStudyProgress = (word, mode) => {
  if (mode === 'review') {
    const plan = getReviewPlan(word)
    const completed = plan.filter(task => word.reviewProgress?.[task] > 0).length
    return { completed, total: plan.length }
  }

  const targets = mode === 'hell' ? HELL_REQUIREMENTS : LEARNING_TARGETS
  const progress = mode === 'hell' ? word.hellProgress : word.learningProgress
  let completed = 0
  let total = 0
  for (const [task, count] of Object.entries(targets)) {
    completed += Math.min(count, Math.floor(safeProgress(progress?.[task])))
    total += count
  }
  return { completed, total }
}

export const getTranslationTimeLimit = (word, mode, task) => {
  if (mode !== 'learning' || (task !== 'select' && task !== 'reverseSelect')) return null
  const completed = safeProgress(word.learningProgress?.[task])
  return completed === LEARNING_TARGETS[task] - 1 ? 4 : null
}

export const pickLearningTask = (word, random = Math.random) => {
  if (word.pendingDefense) return null
  const remaining = task => LEARNING_TARGETS[task] - safeProgress(word.learningProgress?.[task])
  const open = Object.keys(LEARNING_TARGETS).filter(task => remaining(task) > 0)
  if (open.length <= 1) return open[0] ?? null

  // Spend the larger quotas first so the last two turns can still be different.
  const alternatives = open.filter(task => task !== word.lastLearningTask)
  const largest = Math.max(...alternatives.map(remaining))
  const choices = alternatives.filter(task => remaining(task) === largest)
  return choices[Math.floor(random() * choices.length)]
}

export const isStageComplete = (word, mode) => mode === 'learning'
  ? Object.entries(LEARNING_TARGETS).every(([task, count]) => safeProgress(word.learningProgress?.[task]) >= count)
  : pickReviewTask(word) === null

// Return only the progress fields touched by this answer. Store the plan even
// on a miss so a reload or a NIGATE streak reset cannot change the pending tasks.
export const studyAnswerChanges = (word, mode, task, correct, now) => {
  if (word.pendingDefense) return null
  const changes = { lastInteraction: now }
  if (mode === 'review') {
    // A second tab may already have answered this task or finished the review.
    if (word.status !== STATUS.DRIFTING || word.reviewProgress?.[task] > 0) return null
    changes.reviewPlan = getReviewPlan(word)
    if (!changes.reviewPlan.includes(task)) return null
  } else {
    if (word.status !== STATUS.NEW && word.status !== STATUS.LEARNING) return null
    if (!Object.hasOwn(LEARNING_TARGETS, task)) return null
    if (safeProgress(word.learningProgress?.[task]) >= LEARNING_TARGETS[task]) return null
    changes.lastLearningTask = task
    if (word.status === STATUS.NEW) changes.status = STATUS.LEARNING
  }

  if (!correct) {
    changes.cumulativeFailures = (word.cumulativeFailures || 0) + 1
    if (changes.cumulativeFailures >= 2 && !word.isNigate) {
      changes.isNigate = true
      changes.successStreak = 0
    }
    return changes
  }

  const field = mode === 'learning' ? 'learningProgress' : 'reviewProgress'
  changes[field] = { ...word[field], [task]: safeProgress(word[field]?.[task]) + 1 }
  // Keep the current level and review timestamp until this word passes Word Defense.
  if (isStageComplete({ ...word, ...changes }, mode)) changes.pendingDefense = mode
  return changes
}
