import { useRef, useSyncExternalStore } from 'react'
import { Flame, Play, Volume2, VolumeX, X } from 'lucide-react'
import { DefenseMusicControl } from './DefenseMusicControl.jsx'
import {
  getSoundSettings, playGameSound, primeGameSounds, stopGameSounds,
  subscribeSoundSettings, updateSoundSettings,
} from '../services/gameSounds.js'

const Toggle = ({ label, checked, onChange, children }) => (
  <button
    type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
    className="flex min-h-12 w-full items-center gap-3 rounded-lg text-left text-slate-800"
  >
    {children}
    <span className="flex-1 text-sm font-bold">{label}</span>
    <span aria-hidden="true" className={`w-10 rounded-full p-1 transition-colors ${checked ? 'bg-indigo-600' : 'bg-slate-300'}`}>
      <span className={`block size-4 rounded-full bg-white shadow-sm transition-transform ${checked ? 'translate-x-4' : ''}`} />
    </span>
  </button>
)

export const SoundSettings = () => {
  const dialog = useRef(null)
  const { enabled, volume, combo, music, musicVolume } = useSyncExternalStore(subscribeSoundSettings, getSoundSettings)
  const muted = !enabled || volume === 0
  const Speaker = muted && (!music || !musicVolume) ? VolumeX : Volume2

  return (
    <>
      <button
        type="button" aria-label="Sound settings" title="Sound settings" aria-haspopup="dialog"
        onClick={() => {
          primeGameSounds()
          dialog.current.showModal()
        }}
        className="grid size-11 shrink-0 place-items-center rounded-full text-indigo-50 transition-colors hover:bg-white/15"
      >
        <Speaker size={21} />
      </button>
      <dialog
        ref={dialog} aria-labelledby="sound-heading"
        onClose={stopGameSounds}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-3xl bg-white text-slate-800 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm"
      >
        <div className="flex items-center justify-between border-b border-slate-100 py-3 pl-6 pr-3">
          <h2 id="sound-heading" className="text-xl font-extrabold tracking-tight">Sound settings</h2>
          <button type="button" aria-label="Close sound settings" onClick={() => dialog.current.close()} className="grid size-11 place-items-center rounded-full text-slate-500 hover:bg-slate-100">
            <X size={21} />
          </button>
        </div>
        <div className="px-6 pt-3 pb-6">
          <Toggle label="Sound effects" checked={enabled} onChange={value => {
            updateSoundSettings({ enabled: value })
            if (value) primeGameSounds()
          }}>
            <Volume2 size={19} aria-hidden="true" className="text-indigo-600" />
          </Toggle>
          <div className={`my-2 rounded-2xl bg-slate-50 px-4 pt-3 pb-2 ${enabled ? '' : 'opacity-55'}`}>
            <div className="flex justify-between text-sm font-semibold text-slate-600">
              <label htmlFor="effects-volume">Effects volume</label>
              <span className="text-indigo-700 tabular-nums">{volume}%</span>
            </div>
            <input id="effects-volume" type="range" min="0" max="100" step="1" value={volume} disabled={!enabled}
              aria-valuetext={`${volume}%`} onChange={event => updateSoundSettings({ volume: Number(event.target.value) })}
              className="block h-10 w-full accent-indigo-600" />
          </div>
          <Toggle label="Combo effects" checked={combo} onChange={value => updateSoundSettings({ combo: value })}>
            <Flame size={19} aria-hidden="true" className="text-orange-500" />
          </Toggle>
          <DefenseMusicControl />
          <p className="mt-2 text-sm leading-5 text-slate-500">Pronunciation and listening exercises always play, even with effects off.</p>
          <button type="button" disabled={muted} onClick={() => playGameSound('correct', 5)}
            className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 text-sm font-bold text-white hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500">
            <Play size={16} aria-hidden="true" fill="currentColor" /> Preview sound
          </button>
        </div>
      </dialog>
    </>
  )
}
