import { speak } from './speech.js'
import { playSoftTone } from './softTone.js'

const safelyCall = (callback, ...args) => {
  try {
    return callback?.(...args)
  } catch {
    return undefined
  }
}

export const createClozePromptPlayer = ({
  speechPlayer = speak,
  tonePlayer = playSoftTone,
} = {}) => (parts, language = 'de-DE', callbacks = {}, options = {}) => {
  const safeParts = Array.isArray(parts)
    ? parts.filter(part => part?.type === 'tone' || (part?.type === 'speech' && part.text?.trim()))
    : []
  let cancelled = false
  let currentPlayback = null
  let resolveCancellation

  const cancellation = new Promise(resolve => {
    resolveCancellation = resolve
  })

  const run = async () => {
    if (safeParts.length === 0) {
      const error = { error: 'empty-cloze-prompt' }
      safelyCall(callbacks.onError, error)
      return { error, status: 'failed' }
    }

    let speechSegmentIndex = 0
    for (const part of safeParts) {
      if (cancelled) return { status: 'cancelled' }

      let segmentError = null
      currentPlayback = null
      try {
        if (part.type === 'tone') {
          currentPlayback = tonePlayer({
            onStart: event => safelyCall(callbacks.onStart, event),
          })
        } else {
          const segmentOptions = speechSegmentIndex === 0
            ? options
            : { ...options, voiceWaitMs: 0 }
          speechSegmentIndex += 1
          currentPlayback = speechPlayer(part.text.trim(), language, {
            onStart: event => safelyCall(callbacks.onStart, event),
            onRetry: (...args) => safelyCall(callbacks.onRetry, ...args),
            onError: error => { segmentError = error },
          }, segmentOptions)
        }
      } catch (error) {
        segmentError = error
      }

      if (!currentPlayback?.finished) {
        const error = segmentError ?? { error: 'audio-playback-unavailable' }
        safelyCall(callbacks.onError, error)
        return { error, status: 'failed' }
      }

      let result
      try {
        result = await Promise.race([currentPlayback.finished, cancellation])
      } catch (error) {
        result = { error, status: 'failed' }
      }
      if (cancelled || result?.status === 'cancelled') return { status: 'cancelled' }
      if (result?.status !== 'completed') {
        const error = segmentError ?? result?.error ?? { error: 'audio-playback-failed' }
        safelyCall(callbacks.onError, error)
        return { error, status: 'failed' }
      }
    }

    safelyCall(callbacks.onEnd)
    return { status: 'completed' }
  }

  const finished = run()
  return {
    cancel: () => {
      if (cancelled) return
      cancelled = true
      currentPlayback?.cancel?.()
      resolveCancellation({ status: 'cancelled' })
    },
    finished,
  }
}

const defaultClozePromptPlayer = createClozePromptPlayer()

export const playClozePrompt = (...args) => defaultClozePromptPlayer(...args)
