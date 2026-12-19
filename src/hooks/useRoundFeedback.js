import { useCallback, useEffect, useRef, useState } from 'react'
import { gameSoundDuration, playGameSound, stopGameSounds } from '../services/gameSounds.js'
import { speak } from '../services/speech.js'

const emptyStats = { combo: 0, bestCombo: 0, correctCount: 0, total: 0 }

const perfectRound = stats => stats.total > 0 && stats.correctCount === stats.total

// One turn owns one timer at a time. A slow voice can use the whole feedback
// window, so the minimum is measured from the answer, not the end of speech.
const playFeedback = (options, advance) => {
  const { correct, text, langCode, minMs, playback, speakFn = speak, timeout, combo } = options
  const sound = options.sound ?? (correct ? 'correct' : timeout ? 'timeout' : 'wrong')
  const deadline = Date.now() + minMs
  let timer
  let cancelled = false
  let currentAudio

  const afterAudio = (audio, next) => {
    if (!audio?.finished) {
      next()
      return
    }
    currentAudio = audio
    const done = () => {
      if (cancelled || currentAudio !== audio) return
      window.clearTimeout(timer)
      currentAudio = null
      next()
    }
    // Some mobile voices start without ever sending an end/error event.
    const maxWait = Math.max(6000, (text?.length ?? 0) * 150 + 3000)
    timer = window.setTimeout(() => {
      audio.cancel?.()
      done()
    }, maxWait)
    Promise.resolve(audio.finished).then(done, done)
  }

  const waitRemaining = (tailMs = 0) => {
    const remaining = Math.max(tailMs, deadline - Date.now())
    if (remaining > 0) timer = window.setTimeout(advance, remaining)
    else queueMicrotask(() => { if (!cancelled) advance() })
  }

  const pronounce = () => {
    let audio
    try {
      audio = speakFn(text, langCode)
    } catch {
      // Speech is optional reinforcement. A failed voice must not lock a round.
    }
    afterAudio(audio, waitRemaining)
  }

  const cue = () => {
    const played = playGameSound(sound, combo)
    const duration = played ? Math.ceil(gameSoundDuration(sound, combo) / 10) * 10 : 0
    if (!text) waitRemaining(duration)
    else if (duration) timer = window.setTimeout(pronounce, duration)
    else pronounce()
  }

  // An early tap or a replay may leave the listening prompt in progress.
  afterAudio(playback, cue)
  return () => {
    cancelled = true
    window.clearTimeout(timer)
    currentAudio?.cancel?.()
  }
}

// Session-only counters, intentionally independent of vocabulary and review levels.
// Callers persist an accepted answer immediately, never from the transition.
export const useRoundFeedback = () => {
  const [stats, setStats] = useState(emptyStats)
  const latest = useRef(emptyStats)
  const pending = useRef(null)

  const cancel = useCallback(() => {
    pending.current?.()
    pending.current = null
    stopGameSounds()
  }, [])
  useEffect(() => cancel, [cancel])

  const reset = useCallback(() => {
    cancel()
    latest.current = emptyStats
    setStats(emptyStats)
  }, [cancel])

  const answer = useCallback((options, advance) => {
    if (pending.current) return false
    const previous = latest.current
    const combo = options.correct ? previous.combo + 1 : 0
    if (options.counted !== false) {
      latest.current = {
        combo,
        bestCombo: Math.max(previous.bestCombo, combo),
        correctCount: previous.correctCount + Number(options.correct),
        total: previous.total + 1,
      }
      setStats(latest.current)
    }
    pending.current = playFeedback({ ...options, combo }, () => {
      pending.current = null
      advance()
    })
    return true
  }, [])

  const finish = useCallback(() => {
    playGameSound(perfectRound(latest.current) ? 'perfect' : 'complete')
  }, [])

  return { ...stats, perfect: perfectRound(stats), answer, finish, reset }
}
