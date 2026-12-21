import { Swords } from 'lucide-react'
import { STONE_LOCK_MS } from '../services/stoneLock.js'
import { RuneDial } from './AncientMotifs.jsx'
import './StudySeal.css'

// The two halves meet on the diamond cut into the centre of the stone.
const StoneDoor = ({ side }) => (
  <div className={'stone-door ' + side}>
    <svg viewBox="0 0 50 100" fill="none" strokeLinejoin="round">
      <path fill="#21364a" d="M0 0H50V100H0Z" />
      <path fill="#2a4155" d="M50 0V36L22 8Z" />
      <path fill="#1a2c40" d="M50 100V64L22 92Z" />
      <path stroke="#496076" strokeWidth=".65" d="M10 30 30 50 10 70M18 22 46 50 18 78" />
      <path fill="#0d1d2e" stroke="#ad8c52" strokeWidth=".8" d="M50 33 33 50 50 67" />
      <path fill="#f3c878" d="M50 40 40 50 50 60Z" />
      <path stroke="#d4ae68" strokeWidth="1.4" d="M50 0V33M50 67V100" />
    </svg>
  </div>
)

// Count back from twelve o'clock. Keep full turns so the wheel always
// travels clockwise, including when a step crosses the top of the dial.
const wheelAngle = (step, total) => (step - total) * (90 + 120 / total) + 'deg'

export const StudySeal = ({ progress, answer, unlocking }) => {
  const { completed, total } = answer ?? progress
  return (
    <div className="study-seal" role="progressbar" aria-label="Word progress"
      aria-valuemin={0} aria-valuemax={total} aria-valuenow={completed}
      style={{
        '--lock-time': STONE_LOCK_MS + 'ms',
        '--from-angle': wheelAngle(progress.completed, total),
        '--angle': wheelAngle(completed, total),
      }}>
      <div className="puzzle-seal">
        <svg className="seal-steps" viewBox="-100 -100 200 200" fill="currentColor">
          {Array.from({ length: total + 1 }, (_, step) => (
            <circle key={step} cy="-98" r="1" transform={`rotate(${(step - total) * 120 / total})`}
              opacity={step <= completed ? .8 : .24} />
          ))}
        </svg>
        <div className="seal-wheel" data-turning={completed !== progress.completed}>
          <RuneDial />
        </div>
        <span className="seal-socket" />
        {unlocking && (
          <div className="seal-vault">
            <Swords className="seal-swords" strokeWidth={1.8} />
            <StoneDoor side="left" />
            <StoneDoor side="right" />
          </div>
        )}
      </div>
    </div>
  )
}
