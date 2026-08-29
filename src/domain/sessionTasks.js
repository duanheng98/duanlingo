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
