import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  CheckCircle,
  Heart,
  Loader2,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react'
import {
  getListeningClozeEntries,
  getListeningClozeOptionCount,
} from '../domain/listeningCloze.js'
import { playClozePrompt } from '../services/clozeAudio.js'
import { primeSoftTone } from '../services/softTone.js'
import { speak } from '../services/speech.js'

const INITIAL_AUDIO_DELAY_MS = 500
const FEEDBACK_DELAY_MS = 1000

const optionLabel = option => option.label ?? option.answerText ?? option.card.german

const answerKey = option => optionLabel(option).trim().toLocaleLowerCase()

const sameEntry = (left, right) => {
  if (!left || !right) return false
  if (left.card.id != null && right.card.id != null) return left.card.id === right.card.id
  return left.card === right.card
}

const shuffled = (items, random) => {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const randomValue = Number(random())
    const boundedValue = Number.isFinite(randomValue)
      ? Math.min(0.999999999, Math.max(0, randomValue))
      : 0
    const swapIndex = Math.floor(boundedValue * (index + 1))
    ;[result[index], result[swapIndex]] = [result[swapIndex], result[index]]
  }
  return result
}

const makeOptions = (target, entries, random) => {
  const usedAnswers = new Set([answerKey(target)])
  const distractors = []

  for (const option of shuffled(entries, random)) {
    const key = answerKey(option)
    if (sameEntry(option, target) || usedAnswers.has(key)) continue
    usedAnswers.add(key)
    distractors.push(option)
    if (distractors.length === 3) break
  }

  return shuffled([target, ...distractors], random)
}

export const ListeningClozeGame = ({
  vocabList,
  onBack,
  onUpdateItem,
  langCode,
  audioPlayer = speak,
  promptPlayer = playClozePrompt,
  primeAudio = primeSoftTone,
  random = Math.random,
  initialAudioDelay = INITIAL_AUDIO_DELAY_MS,
  feedbackDelay = FEEDBACK_DELAY_MS,
}) => {
  const eligibleEntries = useMemo(() => getListeningClozeEntries(vocabList), [vocabList])
  const eligibleAnswerCount = useMemo(() => getListeningClozeOptionCount(vocabList), [vocabList])
  const entriesRef = useRef(eligibleEntries)
  const onUpdateItemRef = useRef(onUpdateItem)
  const [score, setScore] = useState(0)
  const [lives, setLives] = useState(3)
  const [currentEntry, setCurrentEntry] = useState(null)
  const [options, setOptions] = useState([])
  const [testedEntries, setTestedEntries] = useState([])
  const [isGameOver, setIsGameOver] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [selectedEntry, setSelectedEntry] = useState(null)
  const [processing, setProcessing] = useState(false)
  const [speechStatus, setSpeechStatus] = useState('loading')
  const lastEntryRef = useRef(null)
  const playbackRef = useRef(null)
  const audioRequestRef = useRef(0)
  const audioDelayRef = useRef(null)
  const roundTransitionRef = useRef(null)
  const roundCompletionRef = useRef(0)

  entriesRef.current = eligibleEntries
  onUpdateItemRef.current = onUpdateItem

  const cancelPlayback = useCallback(() => {
    audioRequestRef.current += 1
    playbackRef.current?.cancel?.()
    playbackRef.current = null
  }, [])

  const playPrompt = useCallback((entry, voiceWaitMs) => {
    const requestId = audioRequestRef.current + 1
    audioRequestRef.current = requestId
    playbackRef.current?.cancel?.()
    setSpeechStatus('loading')

    const isCurrentRequest = () => audioRequestRef.current === requestId
    try {
      playbackRef.current = promptPlayer(entry.audioParts, langCode, {
        onStart: () => {
          if (isCurrentRequest()) setSpeechStatus('ready')
        },
        onEnd: () => {
          if (isCurrentRequest()) setSpeechStatus('ready')
        },
        onRetry: () => {
          if (isCurrentRequest()) setSpeechStatus('loading')
        },
        onError: () => {
          if (isCurrentRequest()) setSpeechStatus('error')
        },
      }, { voiceWaitMs })
    } catch {
      if (isCurrentRequest()) setSpeechStatus('error')
    }
  }, [langCode, promptPlayer])

  const playFullSentence = useCallback((entry) => {
    const requestId = audioRequestRef.current + 1
    audioRequestRef.current = requestId
    playbackRef.current?.cancel?.()
    try {
      playbackRef.current = audioPlayer(entry.example, langCode)
      return Promise.resolve(playbackRef.current?.finished).catch(() => undefined)
    } catch {
      playbackRef.current = null
      return Promise.resolve()
    }
  }, [audioPlayer, langCode])

  const startRound = useCallback(() => {
    window.clearTimeout(audioDelayRef.current)
    window.clearTimeout(roundTransitionRef.current)
    roundCompletionRef.current += 1
    cancelPlayback()

    const entries = entriesRef.current
    if (entries.length === 0) return

    const freshEntries = entries.length > 1 && lastEntryRef.current
      ? entries.filter(entry => !sameEntry(entry, lastEntryRef.current))
      : entries
    const pool = freshEntries.length > 0 ? freshEntries : entries
    const randomValue = Number(random())
    const boundedValue = Number.isFinite(randomValue)
      ? Math.min(0.999999999, Math.max(0, randomValue))
      : 0
    const target = pool[Math.floor(boundedValue * pool.length)]

    lastEntryRef.current = target
    setCurrentEntry(target)
    setOptions(makeOptions(target, entries, random))
    setFeedback(null)
    setSelectedEntry(null)
    setProcessing(false)
    setSpeechStatus('loading')

    audioDelayRef.current = window.setTimeout(() => {
      playPrompt(target)
    }, initialAudioDelay)
  }, [cancelPlayback, initialAudioDelay, playPrompt, random])

  useEffect(() => {
    if (eligibleAnswerCount >= 4) startRound()

    return () => {
      window.clearTimeout(audioDelayRef.current)
      window.clearTimeout(roundTransitionRef.current)
      roundCompletionRef.current += 1
      cancelPlayback()
    }
  }, [cancelPlayback, eligibleAnswerCount, startRound])

  const handleAnswer = (option) => {
    if (processing || feedback || speechStatus !== 'ready' || !currentEntry) return

    const correct = sameEntry(option, currentEntry)
    setProcessing(true)
    setSelectedEntry(option)
    setFeedback(correct ? 'correct' : 'wrong')
    const completionId = roundCompletionRef.current + 1
    roundCompletionRef.current = completionId
    const speechFinished = playFullSentence(currentEntry)
    const minimumFeedbackTime = new Promise(resolve => {
      roundTransitionRef.current = window.setTimeout(resolve, feedbackDelay)
    })

    Promise.all([speechFinished, minimumFeedbackTime]).then(() => {
      if (roundCompletionRef.current !== completionId) return
      setTestedEntries(previous => [...previous, { correct, entry: currentEntry }])

      if (correct) {
        setScore(previous => previous + 10)
        onUpdateItemRef.current?.({
          ...currentEntry.card,
          familiarity: Math.min(5, (currentEntry.card.familiarity || 0) + 1),
        })
        startRound()
        return
      }

      const nextLives = Math.max(0, lives - 1)
      setLives(nextLives)
      if (nextLives === 0) {
        setIsGameOver(true)
      } else {
        startRound()
      }
    })
  }

  if (eligibleAnswerCount < 4) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
          <VolumeX aria-hidden="true" className="mx-auto mb-4 h-14 w-14 text-violet-500" />
          <h2 className="text-2xl font-bold text-slate-800">Four fill-in sentences needed</h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Add at least four example sentences that contain their vocabulary words. Noun articles can stay outside the gap.
          </p>
          <button type="button" onClick={onBack} className="mt-6 min-h-11 w-full rounded-xl bg-slate-800 px-5 py-3 font-bold text-white hover:bg-slate-900">
            Back to Menu
          </button>
        </div>
      </div>
    )
  }

  if (isGameOver) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl animate-in zoom-in">
          <VolumeX aria-hidden="true" className="mx-auto mb-4 h-16 w-16 text-violet-500" />
          <h2 className="text-3xl font-bold text-slate-800">Game Over</h2>
          <div className="mb-6 mt-2 text-xl font-medium text-slate-600">Final Score: {score}</div>
          <div className="mb-6 max-h-60 w-full space-y-2 overflow-y-auto text-left">
            {testedEntries.map(({ correct, entry }, index) => (
              <div key={`${entry.card.id ?? entry.answerText}-${index}`} className={`rounded-xl border p-3 ${correct ? 'border-green-100 bg-green-50' : 'border-red-100 bg-red-50'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div lang={langCode} className="font-bold text-slate-700">{entry.example}</div>
                    <div className="mt-1 text-xs text-slate-500"><span lang={langCode}>{entry.answerText}</span> · {entry.card.english}</div>
                  </div>
                  {correct
                    ? <CheckCircle aria-label="Correct" className="h-4 w-4 shrink-0 text-green-500" />
                    : <XCircle aria-label="Incorrect" className="h-4 w-4 shrink-0 text-red-500" />}
                </div>
              </div>
            ))}
          </div>
          <button type="button" onClick={onBack} className="min-h-11 w-full rounded-xl bg-slate-800 py-3 font-bold text-white hover:bg-slate-900">Back to Menu</button>
        </div>
      </div>
    )
  }

  if (!currentEntry) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-100">
        <Loader2 aria-label="Preparing sentence" className="h-10 w-10 animate-spin text-violet-600" />
      </div>
    )
  }

  const canAnswer = speechStatus === 'ready' && !processing && !feedback

  return (
    <div className="flex h-full flex-col bg-slate-100">
      <div className="z-10 flex items-center justify-between bg-white p-4 shadow-sm">
        <button type="button" aria-label="Back to arcade menu" onClick={onBack} className="flex min-h-11 min-w-11 items-center justify-center text-slate-500 hover:text-slate-800">
          <ArrowLeft aria-hidden="true" className="h-6 w-6" />
        </button>
        <div role="status" aria-label={`${lives} lives remaining`} className="flex gap-1">
          {[...Array(3)].map((_, index) => (
            <Heart aria-hidden="true" key={index} className={`h-6 w-6 ${index < lives ? 'fill-red-500 text-red-500' : 'text-slate-300'}`} />
          ))}
        </div>
        <div aria-label={`${score} points`} className="text-xl font-bold text-violet-600">{score}</div>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto p-6">
        <div className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Listen &amp; Fill</div>
        <button
          type="button"
          aria-label="Replay sentence with missing word"
          onClick={() => { primeAudio(); playPrompt(currentEntry, 0); }}
          disabled={speechStatus === 'loading' || processing}
          className="mb-3 flex h-28 w-28 items-center justify-center rounded-full border-4 border-violet-200 bg-violet-100 text-violet-600 shadow-lg transition-transform hover:scale-105 disabled:cursor-wait disabled:opacity-70"
        >
          {speechStatus === 'loading'
            ? <Loader2 aria-hidden="true" className="h-11 w-11 animate-spin" />
            : <Volume2 aria-hidden="true" className="h-11 w-11" />}
        </button>

        {speechStatus === 'loading' && <p role="status" className="mb-3 text-sm font-bold text-violet-700">Loading sentence…</p>}
        {speechStatus === 'error' && (
          <div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-center text-sm text-amber-900">
            <p className="font-bold">Audio didn’t play.</p>
            <button type="button" onClick={() => { primeAudio(); playPrompt(currentEntry, 0); }} className="mt-1 min-h-11 rounded-lg px-4 font-bold text-violet-700 hover:bg-violet-50">Retry audio</button>
          </div>
        )}
        <p className="sr-only">A soft tone marks the missing word.</p>

        {feedback && (
          <div className={`mb-5 w-full max-w-lg rounded-2xl border-2 p-5 text-center shadow-sm ${feedback === 'correct' ? 'border-green-300 bg-green-50' : 'border-red-300 bg-red-50'}`}>
            <p lang={langCode} className="text-lg font-semibold leading-relaxed text-slate-800">
              {currentEntry.example}
            </p>
            <p role="status" aria-live="polite" className={`mt-2 text-sm font-bold ${feedback === 'correct' ? 'text-green-700' : 'text-red-700'}`}>
              {feedback === 'correct'
                ? 'Correct!'
                : <>The answer is <span lang={langCode}>{currentEntry.answerText}</span>.</>}
            </p>
          </div>
        )}

        <div className="grid w-full max-w-md grid-cols-1 gap-3 sm:grid-cols-2">
          {options.map(option => {
            let buttonClass = 'border-slate-100 bg-white text-slate-700 hover:border-violet-400 hover:bg-violet-50'
            if (feedback) {
              if (sameEntry(option, currentEntry)) buttonClass = 'border-green-500 bg-green-100 text-green-800'
              else if (sameEntry(option, selectedEntry)) buttonClass = 'border-red-500 bg-red-100 text-red-800'
              else buttonClass = 'border-slate-100 bg-slate-50 text-slate-400 opacity-50'
            }

            return (
              <button
                key={`${option.card.id ?? optionLabel(option)}-${optionLabel(option)}`}
                type="button"
                lang={langCode}
                disabled={!canAnswer}
                onClick={() => handleAnswer(option)}
                className={`min-h-14 rounded-xl border-2 p-4 font-bold shadow-sm transition-all disabled:cursor-not-allowed disabled:opacity-60 ${buttonClass}`}
              >
                {optionLabel(option)}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
