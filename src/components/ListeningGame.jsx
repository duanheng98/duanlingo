import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Volume2 } from 'lucide-react'
import { speak } from '../services/speech.js'

export const LISTENING_TIME_LIMIT_SECONDS = 4

export const ListeningGame = ({
  card,
  options,
  onAnswer,
  feedbackState,
  selectedOption,
  timeLimit = LISTENING_TIME_LIMIT_SECONDS,
  langCode,
  audioPlayer = speak,
}) => {
  const [timeLeft, setTimeLeft] = useState(timeLimit)
  const [timerRunning, setTimerRunning] = useState(false)
  const [speechStatus, setSpeechStatus] = useState('loading')
  const playbackRef = useRef(null)
  const audioRequestRef = useRef(0)
  const timerRunningRef = useRef(false)
  const answeredRef = useRef(false)
  const onAnswerRef = useRef(onAnswer)

  useEffect(() => {
    onAnswerRef.current = onAnswer
  }, [onAnswer])

  const startAudio = useCallback((voiceWaitMs, preserveRunningTimer = timerRunningRef.current) => {
    const requestId = audioRequestRef.current + 1
    audioRequestRef.current = requestId
    playbackRef.current?.cancel?.()
    setSpeechStatus('loading')
    if (!preserveRunningTimer) {
      timerRunningRef.current = false
      setTimerRunning(false)
      setTimeLeft(timeLimit)
    }

    const isCurrentRequest = () => audioRequestRef.current === requestId
    playbackRef.current = audioPlayer(card.german, langCode, {
      onStart: () => {
        if (!isCurrentRequest()) return
        setSpeechStatus('playing')
        if (!preserveRunningTimer) {
          timerRunningRef.current = true
          setTimeLeft(timeLimit)
          setTimerRunning(true)
        }
      },
      onEnd: () => {
        if (isCurrentRequest()) setSpeechStatus('ready')
      },
      onRetry: () => {
        if (!isCurrentRequest()) return
        setSpeechStatus('loading')
        if (!preserveRunningTimer) {
          timerRunningRef.current = false
          setTimerRunning(false)
          setTimeLeft(timeLimit)
        }
      },
      onError: () => {
        if (!isCurrentRequest()) return
        setSpeechStatus('error')
        if (!preserveRunningTimer) {
          timerRunningRef.current = false
          setTimerRunning(false)
          setTimeLeft(timeLimit)
        }
      },
    }, { voiceWaitMs })
  }, [audioPlayer, card.german, langCode, timeLimit])

  useEffect(() => {
    answeredRef.current = false
    timerRunningRef.current = false
    startAudio(undefined, false)
    return () => {
      audioRequestRef.current += 1
      timerRunningRef.current = false
      playbackRef.current?.cancel?.()
    }
  }, [startAudio])

  useEffect(() => {
    if (!timerRunning || feedbackState || answeredRef.current) return undefined

    const deadline = Date.now() + timeLimit * 1000
    const updateTimeLeft = () => {
      setTimeLeft(Math.max(0, (deadline - Date.now()) / 1000))
    }
    const intervalId = window.setInterval(updateTimeLeft, 100)
    const timeoutId = window.setTimeout(() => {
      if (answeredRef.current) return
      answeredRef.current = true
      timerRunningRef.current = false
      setTimeLeft(0)
      setTimerRunning(false)
      onAnswerRef.current(null, false, playbackRef.current)
      playbackRef.current = null
    }, timeLimit * 1000)

    return () => {
      window.clearInterval(intervalId)
      window.clearTimeout(timeoutId)
    }
  }, [feedbackState, timeLimit, timerRunning])

  const canAnswer = timerRunning && !feedbackState
  const answer = (optionId, isCorrect) => {
    if (!canAnswer || answeredRef.current) return
    answeredRef.current = true
    timerRunningRef.current = false
    setTimerRunning(false)
    onAnswer(optionId, isCorrect, playbackRef.current)
    playbackRef.current = null
  }

  return (
    <div className="flex flex-col items-center w-full question-enter">
      <div className="text-sm uppercase text-pink-500 font-bold mb-6 tracking-wider">Listening Challenge</div>
      <button
        type="button"
        aria-label="Replay pronunciation"
        onClick={() => startAudio(0)}
        disabled={speechStatus === 'loading' || Boolean(feedbackState)}
        className="w-24 h-24 rounded-full bg-pink-100 flex items-center justify-center text-pink-600 mb-3 hover:scale-105 transition-transform shadow-lg border-4 border-pink-200 disabled:cursor-wait disabled:opacity-70"
      >
        {speechStatus === 'loading'
          ? <Loader2 aria-hidden="true" className="w-10 h-10 animate-spin" />
          : <Volume2 aria-hidden="true" className="w-10 h-10" />}
      </button>

      {!feedbackState && speechStatus === 'loading' && (
        <p role="status" className="mb-3 text-sm font-bold text-pink-700">Loading pronunciation…</p>
      )}
      {!feedbackState && speechStatus === 'error' && (
        <div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-center text-sm text-amber-900">
          <p className="font-bold">Audio didn’t play.</p>
          <button type="button" onClick={() => startAudio(0)} className="mt-1 min-h-11 rounded-lg px-4 font-bold text-pink-700 hover:bg-pink-50">Retry audio</button>
        </div>
      )}

      {(timerRunning || speechStatus === 'playing' || speechStatus === 'ready') && (
        <div
          role="progressbar"
          aria-label="Time remaining"
          aria-valuemin={0}
          aria-valuemax={timeLimit}
          aria-valuenow={Math.max(0, Math.ceil(timeLeft))}
          className="w-full max-w-xs h-2 bg-slate-200 rounded-full mb-8 overflow-hidden"
        >
          <div className="h-full bg-pink-500 transition-all duration-100 ease-linear" style={{ width: `${(timeLeft / timeLimit) * 100}%` }}/>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-md">
        {options.map(option => {
          let buttonClass = 'bg-white border-2 border-slate-100 hover:border-pink-400 hover:bg-pink-50'
          if (feedbackState) {
            if (option.id === card.id) buttonClass = `bg-green-100 border-2 border-green-500 text-green-800 ${feedbackState === 'correct' ? 'answer-correct' : ''}`
            else if (option.id === selectedOption) buttonClass = 'answer-wrong bg-red-100 border-2 border-red-500 text-red-800'
            else buttonClass = 'bg-slate-50 border-2 border-slate-100 text-slate-400 opacity-50'
          }

          return (
            <button
              key={option.id}
              type="button"
              disabled={!canAnswer}
              onClick={() => answer(option.id, option.id === card.id)}
              className={`p-4 rounded-xl transition-all font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-60 ${buttonClass}`}
            >
              {option.english}
            </button>
          )
        })}
      </div>
    </div>
  )
}
