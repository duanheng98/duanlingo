import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Clock } from 'lucide-react'

export const TranslationGame = ({
  card, options, reverse, targetLanguage, timeLimit, onAnswer, feedbackState, selectedOption,
}) => {
  const [timeLeft, setTimeLeft] = useState(timeLimit)
  const deadline = useRef(null)
  const answered = useRef(false)

  const submit = option => {
    if (answered.current || feedbackState) return
    answered.current = true
    // A backgrounded browser may deliver a tap before its overdue timeout.
    if (!option || (deadline.current !== null && Date.now() >= deadline.current)) {
      setTimeLeft(0)
      onAnswer(null, false)
      return
    }
    onAnswer(option.id, option.id === card.id)
  }

  // Use the latest answer handler without restarting the clock on a parent render.
  const expire = useEffectEvent(() => submit(null))
  useEffect(() => {
    if (!timeLimit || feedbackState) return
    deadline.current = Date.now() + timeLimit * 1000
    const intervalId = window.setInterval(() => {
      if (!answered.current) setTimeLeft(Math.max(0, (deadline.current - Date.now()) / 1000))
    }, 100)
    const timeoutId = window.setTimeout(() => expire(), timeLimit * 1000)
    return () => {
      window.clearInterval(intervalId)
      window.clearTimeout(timeoutId)
    }
  }, [timeLimit, feedbackState])

  return (
    <div className="flex flex-col items-center w-full question-enter">
      <div className={`text-sm uppercase font-bold mb-2 tracking-wider ${reverse ? 'text-purple-500' : 'text-blue-500'}`}>
        {reverse ? `${targetLanguage} to English` : 'Select Translation'}
      </div>
      <h2 className={`font-bold text-slate-800 ${reverse ? 'text-4xl' : 'text-3xl'} ${timeLimit ? 'mb-3' : 'mb-8'}`}>
        {reverse ? card.german : card.english}
      </h2>
      {timeLimit != null && (
        <div className="mb-5 flex h-5 w-full max-w-xs items-center justify-center gap-2 text-sm font-bold">
          {timeLeft === 0 ? (
            <span role="status" className="text-red-600">Time’s up!</span>
          ) : (
            <>
              <div role="progressbar" aria-label="Time remaining" aria-valuemin={0} aria-valuemax={timeLimit}
                aria-valuenow={Math.ceil(timeLeft)} className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                <div className={`h-full transition-all duration-100 ease-linear ${timeLeft <= 1 ? 'bg-red-500' : 'bg-indigo-500'}`}
                  style={{ width: `${timeLeft / timeLimit * 100}%` }} />
              </div>
              <span aria-hidden="true" className={`flex items-center gap-1 tabular-nums ${timeLeft <= 1 ? 'text-red-600' : 'text-indigo-600'}`}>
                <Clock className="size-4" />{Math.ceil(timeLeft)}s
              </span>
            </>
          )}
        </div>
      )}
      <div className="answer-tablets grid grid-cols-1 gap-3 w-full max-w-md">
        {options.map(option => {
          let colors = reverse ? 'bg-white border-slate-100 hover:border-purple-400 hover:bg-purple-50'
            : 'bg-white border-slate-100 hover:border-blue-400 hover:bg-blue-50'
          if (feedbackState) {
            if (option.id === card.id) colors = `bg-green-100 border-green-500 text-green-800 ${feedbackState === 'correct' ? 'answer-correct' : ''}`
            else if (option.id === selectedOption) colors = 'answer-wrong bg-red-100 border-red-500 text-red-800'
            else colors = 'bg-slate-50 border-slate-100 text-slate-400 opacity-50'
          }
          return (
            <button type="button" key={option.id} disabled={Boolean(feedbackState)} onClick={() => submit(option)}
              className={`p-4 rounded-xl border-2 transition-all font-medium text-slate-700 text-lg ${colors}`}>
              {reverse ? option.english : option.german}
            </button>
          )
        })}
      </div>
    </div>
  )
}
