const DEFAULT_VOICE_WAIT_MS = 350
const DEFAULT_START_TIMEOUT_MS = 3000
const DEFAULT_MAX_ATTEMPTS = 3
const RETRY_DELAYS_MS = [150, 400]

const LOW_QUALITY_VOICE_PATTERN = /sandy|compact|eloquence|zarvox|trinoids|whisper|bells|organ/i
const PREMIUM_VOICE_PATTERN = /google|siri|enhanced|premium|natural|neural/i
const PREFERRED_GERMAN_VOICE_PATTERN = /anna|petra|markus|viktor|yannick/i
const NON_RETRYABLE_ERRORS = new Set([
  'audio-hardware',
  'invalid-argument',
  'not-allowed',
  'synthesis-unavailable',
  'text-too-long',
])

const normalizeLanguageTag = (languageTag) => (
  typeof languageTag === 'string'
    ? languageTag.trim().replaceAll('_', '-').toLowerCase()
    : ''
)

const baseLanguage = (languageTag) => normalizeLanguageTag(languageTag).split('-', 1)[0]

const safelyCall = (callback, ...args) => {
  try {
    return callback?.(...args)
  } catch {
    return undefined
  }
}

const normalizeMaxAttempts = (value) => {
  const numericValue = Number(value)
  if (!Number.isFinite(numericValue)) return DEFAULT_MAX_ATTEMPTS
  return Math.min(5, Math.max(1, Math.trunc(numericValue)))
}

const voiceQualityScore = (voice) => {
  const name = typeof voice?.name === 'string' ? voice.name : ''
  let score = 0

  if (/google/i.test(name)) score += 500
  else if (PREMIUM_VOICE_PATTERN.test(name)) score += 400
  else if (PREFERRED_GERMAN_VOICE_PATTERN.test(name)) score += 300

  if (voice?.default) score += 20
  if (voice?.localService) score += 10
  if (LOW_QUALITY_VOICE_PATTERN.test(name)) score -= 1000
  return score
}

const sortByQuality = (voices) => voices
  .map((voice, index) => ({ voice, index, score: voiceQualityScore(voice) }))
  .sort((left, right) => right.score - left.score || left.index - right.index)
  .map(({ voice }) => voice)

const voiceKey = (voice) => [voice?.voiceURI, voice?.name, normalizeLanguageTag(voice?.lang)].join('|')

/**
 * Exact locales are always tried before another locale from the same language.
 * Voices from an unrelated language are never assigned explicitly.
 */
export const rankVoices = (voices, requestedLanguage = 'de-DE') => {
  const safeVoices = Array.isArray(voices) ? voices.filter(Boolean) : []
  const requestedTag = normalizeLanguageTag(requestedLanguage)
  const requestedBase = baseLanguage(requestedTag)

  if (!requestedBase) return sortByQuality(safeVoices)

  const exact = []
  const compatible = []

  for (const voice of safeVoices) {
    const voiceTag = normalizeLanguageTag(voice.lang)
    if (voiceTag === requestedTag) exact.push(voice)
    else if (baseLanguage(voiceTag) === requestedBase) compatible.push(voice)
  }

  return [...sortByQuality(exact), ...sortByQuality(compatible)]
}

const readVoices = (synthesis) => {
  try {
    const voices = synthesis?.getVoices?.()
    return Array.isArray(voices) ? voices : []
  } catch {
    return []
  }
}

export const waitForVoices = (
  synthesis,
  requestedLanguage,
  {
    timeoutMs = DEFAULT_VOICE_WAIT_MS,
    signal,
    setTimeoutFn = globalThis.setTimeout,
    clearTimeoutFn = globalThis.clearTimeout,
  } = {},
) => {
  const initialVoices = readVoices(synthesis)
  if (rankVoices(initialVoices, requestedLanguage).length > 0 || timeoutMs <= 0 || signal?.aborted) {
    return Promise.resolve(initialVoices)
  }

  return new Promise(resolve => {
    let settled = false
    let previousHandler = null
    let assignedHandler = null

    const cleanup = () => {
      clearTimeoutFn(timeoutId)
      signal?.removeEventListener?.('abort', handleAbort)
      if (typeof synthesis?.removeEventListener === 'function') {
        synthesis.removeEventListener('voiceschanged', inspectVoices)
      } else if (assignedHandler && synthesis?.onvoiceschanged === assignedHandler) {
        synthesis.onvoiceschanged = previousHandler
      }
    }

    const finish = (voices) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(voices)
    }

    const inspectVoices = () => {
      const voices = readVoices(synthesis)
      if (rankVoices(voices, requestedLanguage).length > 0) finish(voices)
    }

    const handleAbort = () => finish(readVoices(synthesis))
    const timeoutId = setTimeoutFn(() => finish(readVoices(synthesis)), timeoutMs)

    signal?.addEventListener?.('abort', handleAbort, { once: true })
    if (typeof synthesis?.addEventListener === 'function') {
      synthesis.addEventListener('voiceschanged', inspectVoices)
    } else if (synthesis) {
      previousHandler = synthesis.onvoiceschanged
      assignedHandler = event => {
        try {
          previousHandler?.call(synthesis, event)
        } finally {
          inspectVoices()
        }
      }
      synthesis.onvoiceschanged = assignedHandler
    }
  })
}

const errorCode = (error) => (
  typeof error?.error === 'string'
    ? error.error
    : typeof error?.name === 'string'
      ? error.name
      : 'synthesis-failed'
)

const createDelay = (milliseconds, signal, setTimeoutFn, clearTimeoutFn) => new Promise(resolve => {
  if (milliseconds <= 0 || signal?.aborted) {
    resolve()
    return
  }

  const finish = () => {
    clearTimeoutFn(timeoutId)
    signal?.removeEventListener?.('abort', finish)
    resolve()
  }
  const timeoutId = setTimeoutFn(finish, milliseconds)
  signal?.addEventListener?.('abort', finish, { once: true })
})

export const createSpeechPlayer = (hostWindow, defaults = {}) => {
  const synthesis = hostWindow?.speechSynthesis
  const Utterance = hostWindow?.SpeechSynthesisUtterance
  const setTimeoutFn = hostWindow?.setTimeout?.bind(hostWindow) ?? globalThis.setTimeout
  const clearTimeoutFn = hostWindow?.clearTimeout?.bind(hostWindow) ?? globalThis.clearTimeout
  let activeJob = null
  let hasSpoken = false

  // Ask the browser to discover voices while the library loads. Do not speak
  // a dummy word or cache the initial (often empty) list.
  readVoices(synthesis)

  const cancelSynthesis = () => {
    try {
      synthesis?.cancel?.()
    } catch {
      // A failed browser-level cancellation must not revive an obsolete job.
    }
  }

  // On iOS the first speak() can require a direct tap. Starting the Web Audio
  // effects does not start speech. This is called synchronously from Start,
  // before React mounts a question, and never touches an existing utterance.
  const prime = (language = 'de-DE') => {
    if (hasSpoken || activeJob || !synthesis?.speak || !synthesis.cancel || !Utterance) return
    try {
      if (synthesis.speaking || synthesis.pending) return
      const silent = new Utterance('')
      silent.lang = language
      silent.volume = 0
      synthesis.speak(silent)
      cancelSynthesis()
    } catch {
      // The real prompt and its manual replay still work without priming.
    }
  }

  const cancelJob = (job) => {
    if (!job || job.cancelled) return
    job.cancelled = true
    job.abortController.abort()
    if (activeJob === job) {
      activeJob = null
      cancelSynthesis()
    }
  }

  const runAttempt = (job, voice, attemptNumber, startTimeoutMs) => new Promise(resolve => {
    if (job.cancelled || activeJob !== job) {
      resolve({ status: 'cancelled' })
      return
    }

    let utterance
    try {
      utterance = new Utterance(job.text)
    } catch (error) {
      resolve({ status: 'error', error })
      return
    }

    let settled = false
    let started = false
    let startTimeoutId = null
    let handleAbort = null

    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeoutFn(startTimeoutId)
      if (handleAbort) job.abortController.signal.removeEventListener('abort', handleAbort)
      resolve(result)
    }

    handleAbort = () => finish({ status: 'cancelled' })
    job.abortController.signal.addEventListener('abort', handleAbort, { once: true })

    utterance.lang = job.language
    utterance.rate = job.rate
    if (voice) utterance.voice = voice

    utterance.onstart = () => {
      if (started || settled || job.cancelled || activeJob !== job) return
      started = true
      hasSpoken = true
      clearTimeoutFn(startTimeoutId)
      safelyCall(job.callbacks.onStart, { attempt: attemptNumber, voice })
    }
    utterance.onend = event => {
      if (settled) return
      if (job.cancelled || activeJob !== job) {
        finish({ status: 'cancelled' })
        return
      }
      // An end event alone never enabled the listening controls. Treat it as
      // a missed start so the next voice can try, or the UI can offer Retry.
      if (!started) {
        finish({ status: 'error', error: { error: 'missing-start' } })
        return
      }
      finish({ status: 'completed' })
      safelyCall(job.callbacks.onEnd, event)
    }
    utterance.onerror = event => {
      if (settled) return
      if (job.cancelled || activeJob !== job) {
        finish({ status: 'cancelled' })
        return
      }
      finish({ status: 'error', error: event })
    }

    startTimeoutId = setTimeoutFn(() => {
      if (started || settled || job.cancelled || activeJob !== job) return
      const timeoutError = { error: 'start-timeout' }
      finish({ status: 'error', error: timeoutError })
      cancelSynthesis()
    }, startTimeoutMs)

    try {
      synthesis.speak(utterance)
    } catch (error) {
      finish({ status: 'error', error })
    }
  })

  const runJob = async (job) => {
    // Keep a manual replay in the original click handler, even when the
    // browser hasn't published its list yet. The default voice can still speak.
    let rankedVoices = rankVoices(readVoices(synthesis), job.language)
    if (rankedVoices.length === 0 && job.voiceWaitMs > 0) {
      const voices = await waitForVoices(synthesis, job.language, {
        timeoutMs: job.voiceWaitMs,
        signal: job.abortController.signal,
        setTimeoutFn,
        clearTimeoutFn,
      })
      rankedVoices = rankVoices(voices, job.language)
    }
    if (job.cancelled || activeJob !== job) return { status: 'cancelled' }

    const candidates = job.maxAttempts === 1
      ? [rankedVoices[0] ?? null]
      : [...rankedVoices.slice(0, job.maxAttempts - 1)]
    while (candidates.length < job.maxAttempts - 1) candidates.push(null)
    if (job.maxAttempts > 1) candidates.push(null)

    let lastError = { error: 'synthesis-failed' }
    let triedBrowserDefault = false
    for (let index = 0; index < job.maxAttempts; index += 1) {
      if (job.cancelled || activeJob !== job) return { status: 'cancelled' }

      const isFinalAttempt = index === job.maxAttempts - 1
      if (!candidates[index] && (!isFinalAttempt || triedBrowserDefault)) {
        const usedVoiceKeys = new Set(candidates.slice(0, index).filter(Boolean).map(voiceKey))
        const newlyAvailableVoice = rankVoices(readVoices(synthesis), job.language)
          .find(voice => !usedVoiceKeys.has(voiceKey(voice)))
        if (newlyAvailableVoice) candidates[index] = newlyAvailableVoice
      }

      if (!candidates[index]) triedBrowserDefault = true
      const result = await runAttempt(job, candidates[index], index + 1, job.startTimeoutMs)
      if (result.status === 'completed' || result.status === 'cancelled') {
        if (activeJob === job) activeJob = null
        return result
      }

      lastError = result.error ?? lastError
      const shouldRetry = index < job.maxAttempts - 1 && !NON_RETRYABLE_ERRORS.has(errorCode(lastError))
      if (!shouldRetry) break

      safelyCall(job.callbacks.onRetry, lastError, { nextAttempt: index + 2 })
      await createDelay(
        RETRY_DELAYS_MS[Math.min(index, RETRY_DELAYS_MS.length - 1)],
        job.abortController.signal,
        setTimeoutFn,
        clearTimeoutFn,
      )
    }

    if (!job.cancelled && activeJob === job) {
      activeJob = null
      safelyCall(job.callbacks.onError, lastError)
    }
    return job.cancelled ? { status: 'cancelled' } : { status: 'failed', error: lastError }
  }

  const play = (text, language = 'de-DE', callbacks = {}, options = {}) => {
    if (!text || !synthesis || typeof Utterance !== 'function' || typeof synthesis.speak !== 'function') {
      const unsupportedError = { error: 'synthesis-unavailable' }
      safelyCall(callbacks.onError, unsupportedError)
      return {
        cancel: () => {},
        finished: Promise.resolve({ status: 'failed', error: unsupportedError }),
      }
    }

    if (activeJob) cancelJob(activeJob)

    const normalizedLanguage = normalizeLanguageTag(language)
    const playbackLanguage = normalizedLanguage
      ? language.trim().replaceAll('_', '-')
      : 'de-DE'
    const maxAttempts = normalizeMaxAttempts(
      options.maxAttempts ?? defaults.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
    )

    const job = {
      abortController: new AbortController(),
      callbacks,
      cancelled: false,
      language: playbackLanguage,
      maxAttempts,
      rate: options.rate ?? defaults.rate ?? 0.9,
      startTimeoutMs: options.startTimeoutMs ?? defaults.startTimeoutMs ?? DEFAULT_START_TIMEOUT_MS,
      text,
      voiceWaitMs: options.voiceWaitMs ?? defaults.voiceWaitMs ?? DEFAULT_VOICE_WAIT_MS,
    }
    activeJob = job
    const finished = runJob(job)

    return {
      cancel: () => cancelJob(job),
      finished,
    }
  }

  return {
    isSupported: Boolean(synthesis && typeof Utterance === 'function' && typeof synthesis?.speak === 'function'),
    prime,
    play,
    stop: () => cancelJob(activeJob),
  }
}

const defaultSpeechPlayer = createSpeechPlayer(typeof window === 'undefined' ? null : window)

export const speak = (...args) => defaultSpeechPlayer.play(...args)
export const primeSpeech = defaultSpeechPlayer.prime
export const stopSpeech = () => defaultSpeechPlayer.stop()
