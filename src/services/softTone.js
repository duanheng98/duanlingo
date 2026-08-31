const DEFAULT_TONE_SETTINGS = Object.freeze({
  attackSeconds: 0.02,
  durationSeconds: 0.32,
  frequencyHz: 440,
  gain: 0.06,
  releaseSeconds: 0.23,
  resumeTimeoutMs: 220,
  tailSeconds: 0.02,
})

const safelyCall = (callback, ...args) => {
  try {
    return callback?.(...args)
  } catch {
    return undefined
  }
}

export const createSoftTonePlayer = (hostWindow, settings = {}) => {
  const config = { ...DEFAULT_TONE_SETTINGS, ...settings }
  const setTimeoutFn = hostWindow?.setTimeout?.bind(hostWindow) ?? globalThis.setTimeout
  const clearTimeoutFn = hostWindow?.clearTimeout?.bind(hostWindow) ?? globalThis.clearTimeout
  let audioContext = null

  const getAudioContext = () => {
    if (audioContext?.state === 'closed') audioContext = null
    if (audioContext) return audioContext
    const AudioContext = hostWindow?.AudioContext ?? hostWindow?.webkitAudioContext
    if (typeof AudioContext !== 'function') return null

    try {
      audioContext = new AudioContext()
      return audioContext
    } catch {
      return null
    }
  }

  const prime = () => {
    const context = getAudioContext()
    if (!context || context.state === 'running') return
    try {
      Promise.resolve(context.resume?.()).catch(() => undefined)
    } catch {
      // Playback gracefully falls back to a short pause if resume is blocked.
    }
  }

  const play = (callbacks = {}) => {
    let cancelled = false
    let settled = false
    let modeStarted = false
    let oscillator = null
    let gainNode = null
    let resumeTimeoutId = null
    let completionTimeoutId = null
    let resolveFinished

    const finished = new Promise(resolve => {
      resolveFinished = resolve
    })

    const cleanup = () => {
      clearTimeoutFn(resumeTimeoutId)
      clearTimeoutFn(completionTimeoutId)
      try { oscillator?.disconnect?.() } catch { /* no-op */ }
      try { gainNode?.disconnect?.() } catch { /* no-op */ }
      oscillator = null
      gainNode = null
    }

    const finish = (result) => {
      if (settled) return
      settled = true
      cleanup()
      if (result.status === 'completed') safelyCall(callbacks.onEnd, result)
      resolveFinished(result)
    }

    const startFallbackPause = () => {
      if (modeStarted || cancelled || settled) return
      modeStarted = true
      safelyCall(callbacks.onStart, { fallback: true })
      completionTimeoutId = setTimeoutFn(() => {
        finish({ fallback: true, status: 'completed' })
      }, config.durationSeconds * 1000)
    }

    const startTone = (context) => {
      if (modeStarted || cancelled || settled) return
      modeStarted = true

      try {
        const startAt = context.currentTime + 0.01
        const endAt = startAt + config.durationSeconds
        const releaseAt = Math.max(startAt + config.attackSeconds, endAt - config.releaseSeconds)
        oscillator = context.createOscillator()
        gainNode = context.createGain()
        oscillator.type = 'sine'
        oscillator.frequency.setValueAtTime(config.frequencyHz, startAt)
        gainNode.gain.setValueAtTime(0, startAt)
        gainNode.gain.linearRampToValueAtTime(config.gain, startAt + config.attackSeconds)
        gainNode.gain.setValueAtTime(config.gain, releaseAt)
        gainNode.gain.linearRampToValueAtTime(0, endAt)
        oscillator.connect(gainNode)
        gainNode.connect(context.destination)
        oscillator.onended = () => finish({ status: 'completed' })
        oscillator.start(startAt)
        oscillator.stop(endAt + config.tailSeconds)
        safelyCall(callbacks.onStart, { fallback: false })
        completionTimeoutId = setTimeoutFn(
          () => finish({ status: 'completed' }),
          ((config.durationSeconds + config.tailSeconds) * 1000) + 250,
        )
      } catch {
        cleanup()
        modeStarted = false
        startFallbackPause()
      }
    }

    const context = getAudioContext()
    if (!context) {
      startFallbackPause()
    } else if (context.state !== 'running') {
      resumeTimeoutId = setTimeoutFn(startFallbackPause, config.resumeTimeoutMs)
      try {
        Promise.resolve(context.resume?.())
          .then(() => {
            if (context.state === 'running') startTone(context)
            else startFallbackPause()
          })
          .catch(startFallbackPause)
      } catch {
        startFallbackPause()
      }
    } else {
      startTone(context)
    }

    return {
      cancel: () => {
        if (cancelled || settled) return
        cancelled = true
        const activeOscillator = oscillator
        if (activeOscillator) activeOscillator.onended = null
        finish({ status: 'cancelled' })
        try {
          activeOscillator?.stop?.()
        } catch {
          // The oscillator may already have ended.
        }
      },
      finished,
    }
  }

  return { play, prime }
}

const defaultSoftTonePlayer = createSoftTonePlayer(typeof window === 'undefined' ? null : window)

export const playSoftTone = callbacks => defaultSoftTonePlayer.play(callbacks)
export const primeSoftTone = () => defaultSoftTonePlayer.prime()
