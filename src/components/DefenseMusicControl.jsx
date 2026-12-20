import { useSyncExternalStore } from 'react'
import { Music2 } from 'lucide-react'
import { getSoundSettings, subscribeSoundSettings, updateSoundSettings } from '../services/gameSounds.js'

export const DefenseMusicControl = ({ compact = false }) => {
  const { music, musicVolume } = useSyncExternalStore(subscribeSoundSettings, getSoundSettings)
  return (
    <div className={compact
      ? 'mb-2 w-4/5 max-w-[270px] shrink-0 text-[#ffe4c5]'
      : 'mt-2 border-t border-slate-100 pt-2 text-slate-800'}>
      <label className={`flex cursor-pointer items-center gap-3 text-left ${compact ? 'h-10' : 'min-h-12'}`}>
        <Music2 size={19} aria-hidden="true" className={compact ? 'text-[#a4f5ff]' : 'text-indigo-600'} />
        <span className="flex-1 text-sm font-bold">
          Battle music
          {!compact && <span className="block text-xs font-medium text-slate-500">Word Defense only</span>}
        </span>
        <input type="checkbox" role="switch" aria-label="Battle music" checked={music}
          onChange={event => updateSoundSettings({ music: event.target.checked })}
          className="peer sr-only" />
        <span aria-hidden="true" className={`w-10 rounded-full p-1 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 ${compact
          ? 'bg-[#524351] peer-checked:bg-[#49aabc] peer-focus-visible:ring-[#a4f5ff]'
          : 'bg-slate-300 peer-checked:bg-indigo-600 peer-focus-visible:ring-indigo-600'}`}>
          <span className={`block size-4 rounded-full bg-white shadow-sm transition-transform ${music ? 'translate-x-4' : ''}`} />
        </span>
      </label>
      <label className={`text-sm font-semibold ${compact
        ? 'flex h-10 items-center gap-3 text-[#a4f5ff]'
        : 'my-2 grid grid-cols-[1fr_auto] rounded-2xl bg-slate-50 px-4 pt-3 pb-2 text-indigo-700'} ${music ? '' : 'opacity-55'}`}>
        {!compact && <span className="text-slate-600">Music volume</span>}
        <span className={`text-right tabular-nums ${compact ? 'order-last w-12' : ''}`}>{musicVolume}%</span>
        <input type="range" min="0" max="100" step="1" value={musicVolume} disabled={!music}
          aria-label="Music volume" aria-valuetext={`${musicVolume}%`}
          onChange={event => updateSoundSettings({ musicVolume: Number(event.target.value) })}
          className={`h-10 min-w-0 ${compact ? 'flex-1 accent-[#a4f5ff]' : 'col-span-2 w-full accent-indigo-600'}`} />
      </label>
    </div>
  )
}
