import { useSyncExternalStore } from 'react'
import { Flame, Zap } from 'lucide-react'
import { getSoundSettings, subscribeSoundSettings } from '../services/gameSounds.js'

export const ComboBadge = ({ combo }) => {
  const settings = useSyncExternalStore(subscribeSoundSettings, getSoundSettings)
  if (combo < 3) return null
  const milestone = settings.combo && combo % 5 === 0
  const Icon = combo >= 10 ? Zap : Flame
  return (
    <span
      key={combo}
      className={`relative inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-extrabold tabular-nums ring-1 ring-inset ${settings.combo ? 'combo-pop' : ''} ${combo >= 10 ? 'bg-violet-100 text-violet-800 ring-violet-200' : 'bg-orange-50 text-orange-800 ring-orange-200'}`}
    >
      <Icon aria-hidden="true" size={combo === 3 ? 14 : 16} className={combo >= 10 ? 'fill-violet-400 text-violet-600' : 'fill-amber-400 text-orange-600'} />
      {combo} Combo
      {milestone && <span aria-hidden="true" className="combo-sparks" />}
    </span>
  )
}
