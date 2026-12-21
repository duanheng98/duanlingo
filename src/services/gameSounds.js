import { createDefenseMixer } from './defenseAudio.js'
import { createStoneLock, STONE_CUE_MS, STONE_LOCK_MS } from './stoneLock.js'

// Effects have their own output. Neither pronunciation nor the missing-word
// cue in Listening Cloze goes through this volume control.
const STORAGE_KEY = 'duanlingo.effects.v1'
const defaults = { enabled: true, volume: 40, combo: true, music: true, musicVolume: 30 }
const listeners = new Set()

const percent = (value, fallback) => Number.isFinite(value)
  ? Math.min(100, Math.max(0, Math.round(value))) : fallback

const normalize = (value, previous = defaults) => Object.freeze({
  enabled: typeof value?.enabled === 'boolean' ? value.enabled : previous.enabled,
  volume: percent(value?.volume, previous.volume),
  combo: typeof value?.combo === 'boolean' ? value.combo : previous.combo,
  music: typeof value?.music === 'boolean' ? value.music : previous.music,
  musicVolume: percent(value?.musicVolume, previous.musicVolume),
})

const readSettings = () => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY))
    // Respect devices muted before music had its own control.
    if (saved?.music == null && (saved?.enabled === false || saved?.volume === 0)) {
      return normalize({ ...saved, music: false })
    }
    return normalize(saved)
  } catch {
    return normalize()
  }
}

let settings = readSettings()
export const getSoundSettings = () => settings
export const subscribeSoundSettings = listener => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const updateSoundSettings = patch => {
  const next = normalize(patch, settings)
  if (Object.keys(next).every(key => settings[key] === next[key])) return
  settings = next
  if (!settings.enabled || !settings.volume) stopEffects()
  syncMusic()
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Keep in-memory preferences when storage is disabled.
  }
  listeners.forEach(listener => listener())
}

// Each note is [frequency in Hz, offset in ms, length in ms, optional end Hz].
// The chimes share the D minor palette of the defense score. The last
// ringing note also sets the start of pronunciation.
const cues = {
  countdown: [[147, 0, 270], [440, 9, 185], [587, 18, 125]],
  charge: [[294, 0, 250], [440, 36, 185], [659, 76, 195], [880, 130, 320]],
  load: [[587, 0, 48, 440], [294, 25, 55]],
  // Fallback for environments with oscillators but no audio buffers.
  shot: [[230, 0, 270, 48], [390, 0, 150, 126], [185, 115, 180, 63]],
  warning: [[784, 0, 75], [784, 105, 75]],
  breach: [[220, 0, 225, 65], [330, 40, 260, 82]],
  wrong: [[294, 0, 145, 196]],
  timeout: [[349, 0, 90], [220, 90, 140]],
  pop: [[587, 0, 55, 660]],
  flip: [[784, 0, 38, 587], [392, 22, 56, 330]],
  match: [[440, 0, 115], [659, 68, 128]],
  promoted: [[294, 0, 96], [440, 27, 84], [880, 54, 65]],
  review: [[349, 0, 95], [587, 35, 85]],
  mastered: [[294, 0, 240], [440, 80, 230], [698, 160, 230], [1175, 250, 340]],
  cleared: [[220, 0, 210], [330, 95, 210], [440, 190, 245], [587, 205, 320]],
  complete: [[587, 0, 215], [440, 125, 220], [349, 245, 220], [294, 375, 370]],
  perfect: [[294, 0, 215], [440, 90, 200], [587, 180, 220], [880, 270, 220],
    [440, 400, 290], [659, 410, 335], [1175, 420, 360]],
}

const correctCue = combo => {
  const count = settings.combo && Number.isSafeInteger(combo) && combo > 0 ? combo : 1
  if (count === 5) return [[587, 0, 95], [880, 32, 85]]
  if (count % 5 === 0) return [[587, 0, 105], [880, 12, 95], [1175, 24, 93]]
  const scale = count < 5 ? [440, 523, 587, 698] : [587, 698, 784, 880]
  return [[scale[(count - 1) % 5], 0, 115]]
}

const isEntry = name => name === 'queueLearning' || name === 'queueReview'

// Offsets start at the latch. Leave a beat after the rising bells, then
// strike a D minor chord from bass to treble as the swords come into view.
const entryBells = name => [
  [147, 39, 387], [220, 92, 218], [name === 'queueLearning' ? 294 : 330, 145, 185], [440, 205, 170],
  [147, 304, 286], [349, 310, 280], [587, 322, 268], [880, 351, 207],
]

const notesFor = (name, combo) => {
  if (isEntry(name)) {
    const bells = entryBells(name).map(([hz, offset, length]) => [hz, STONE_LOCK_MS + offset, length])
    if (settings.combo && combo > 0 && combo % 5 === 0) bells.push([1175, STONE_LOCK_MS + 413, 177])
    return bells
  }
  // Use one reward even when a streak milestone and a word finish coincide.
  if (settings.combo && combo > 0 && combo % 5 === 0 && ['match', 'promoted', 'review'].includes(name)) {
    return correctCue(combo)
  }
  if (name === 'correct') return correctCue(combo)
  return Array.isArray(cues[name]) ? cues[name] : []
}

export const gameSoundDuration = (name, combo = 0) => {
  const ends = notesFor(name, combo).map(([, offset, duration]) => offset + duration)
  return Math.ceil(Math.max(isEntry(name) ? STONE_CUE_MS : 0, ...ends))
}

// [pitch ratio, peak, onset ms, attack ms, fraction of the remaining note].
// The bright strike dies first. A quieter fifth swells behind it like a
// reflection, inside the same note so there's no echo over the next word.
const chime = [
  [1, 0.64, 0, 3.5, 0.78],
  [2.67, 0.25, 0, 1.5, 0.65],
  [4.1, 0.11, 0, 1, 0.44],
  [1.501, 0.22, 24, 11, 1],
]
const bronze = [
  [1, 0.45, 0, 4, 1],
  [2.012, 0.22, 0, 2, 0.78],
  [4.12, 0.16, 0, 1, 0.52],
  [1.50, 0.18, 39, 13, 1],
]
const stone = [
  [1, 0.74, 0, 5, 1],
  [2.06, 0.23, 0, 3, 0.65],
  [3.52, 0.18, 0, 1.2, 0.38],
]
const tile = [
  [1, 0.85, 0, 2, 1],
  [3.18, 0.22, 0, 1, 0.55],
]
const plain = [[1, 1, 0, 6, 1]]

const timbreFor = name => {
  if (isEntry(name)) return bronze
  if (name === 'wrong' || name === 'timeout') return stone
  if (name === 'pop' || name === 'flip' || name === 'load') return tile
  if (name === 'shot' || name === 'breach' || name === 'warning') return plain
  return chime
}

const RESUME_BUDGET_MS = 90
let context
let resuming
let activeCue
let cueId = 0
let shotId = 0
let mixer
let lockBuffer
let musicIntensity = null

const syncMusic = () => {
  if (musicIntensity == null || !settings.music || !settings.musicVolume || context?.state !== 'running') {
    mixer?.pauseMusic()
    return
  }
  if (!context.createBufferSource) return
  try {
    mixer ??= createDefenseMixer(context)
    mixer.setMusic(settings.musicVolume / 100, musicIntensity)
  } catch {
    // Music is optional. A failed layer must never leave a partial loop running.
    mixer?.pauseMusic()
  }
}

export const setDefenseMusic = (wave, frenzy = false) => {
  musicIntensity = wave ? (frenzy ? 1 : [0, 0.45, 0.78][wave - 1]) : null
  if (wave && settings.music && settings.musicVolume) primeGameSounds()
  syncMusic()
}

const releaseContext = () => {
  stopEffects()
  mixer?.pauseMusic()
  mixer = null
  lockBuffer = null
  const previous = context
  context = null
  resuming = null
  if (previous && previous.state !== 'closed') {
    try {
      Promise.resolve(previous.close?.()).catch(() => {})
    } catch {
      // A discarded context must not prevent starting a new game.
    }
  }
}

// A game owns its effects context. In particular, do not carry a silent iOS
// audio session from a previous game into a new one. Speech has its own player.
export const beginGameSounds = (options) => {
  musicIntensity = null
  releaseContext()
  primeGameSounds(options)
}

export const primeGameSounds = ({ withMusic = false } = {}) => {
  const musicWanted = settings.music && settings.musicVolume && (withMusic || musicIntensity != null)
  if ((!settings.enabled || !settings.volume) && !musicWanted) return
  try {
    if (!context || context.state === 'closed') {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext
      if (!AudioContext) return
      const audio = new AudioContext()
      context = audio
      mixer = null
      lockBuffer = null
      resuming = null
      audio.addEventListener?.('statechange', () => {
        if (context !== audio) return
        if (audio.state !== 'running') stopEffects()
        syncMusic()
      })
    }
    if (context.state === 'running') return syncMusic()
    if (resuming) return resuming

    // resume() can resolve later than the tap, or never resolve at all.
    // Share the in-flight attempt with the cue, but never block pronunciation.
    const audio = context
    const attempt = audio.resume()
    if (audio.state === 'running') {
      Promise.resolve(attempt).catch(() => {})
      syncMusic()
      return
    }
    resuming = new Promise(resolve => {
      const timer = setTimeout(resolve, RESUME_BUDGET_MS)
      const done = () => {
        clearTimeout(timer)
        resolve()
      }
      Promise.resolve(attempt).then(done, done)
    }).then(() => {
      if (context !== audio) return
      resuming = null
      if (audio.state !== 'running') releaseContext()
      else syncMusic()
    })
    return resuming
  } catch {
    // Web Audio is optional. A later user gesture can retry.
    releaseContext()
  }
}

const stopCue = () => {
  cueId += 1
  if (!activeCue) return
  const { output, voices } = activeCue
  activeCue = null
  try {
    if (context.state !== 'running') {
      output.disconnect()
      return
    }
    const now = context.currentTime
    output.gain.setTargetAtTime(0, now, 0.002)
    voices.forEach(voice => voice.stop(now + 0.01))
  } catch {
    output.disconnect()
  }
}

const stopEffects = () => {
  shotId += 1
  mixer?.stopShot()
  stopCue()
}

export const stopGameSounds = () => {
  musicIntensity = null
  mixer?.pauseMusic()
  stopEffects()
}

// A cannon has its own output so even a combo, miss or victory cue on the
// same tap preserves the pressure wave and the delayed impact.
export const playCannonShot = (hit, combo) => {
  const resume = primeGameSounds()
  if (!settings.enabled || !settings.volume) return false
  const id = ++shotId
  const deadline = Date.now() + RESUME_BUDGET_MS
  const fire = () => {
    if (id !== shotId || context?.state !== 'running' || Date.now() > deadline) return false
    try {
      if (!context.createBufferSource) return playGameSound('shot')
      mixer ??= createDefenseMixer(context)
      mixer.fire(hit, settings.volume / 100, settings.combo && combo >= 5)
      return true
    } catch {
      return playGameSound('shot')
    }
  }
  return resume ? resume.then(fire) : fire()
}

// The common case is synchronous. Only a paused device needs a short wait.
// Never start an old cue after another answer, a mute or a change of mode.
export const playGameSound = (name, combo = 0) => {
  if (!settings.enabled || !settings.volume) {
    if (musicIntensity != null) primeGameSounds()
    return false
  }
  const notes = notesFor(name, combo)
  if (!notes.length) return false
  stopCue()
  const resume = primeGameSounds()
  if (context?.state === 'running') return scheduleSound(name, notes)
  if (!resume) return false
  const id = cueId
  const deadline = Date.now() + RESUME_BUDGET_MS
  return resume.then(() => {
    if (id !== cueId || context?.state !== 'running' || Date.now() > deadline) return false
    return scheduleSound(name, notes)
  })
}

// Reuse the stone recording for each entry, but give each play its own source.
const createLockSource = () => {
  if (!context.createBufferSource || !context.createBuffer) return null
  try {
    if (!lockBuffer) {
      const rate = 24000
      const samples = createStoneLock(rate)
      const buffer = context.createBuffer(1, samples.length, rate)
      buffer.getChannelData(0).set(samples)
      lockBuffer = buffer
    }
    const source = context.createBufferSource()
    source.buffer = lockBuffer
    return source
  } catch {
    return null
  }
}

const scheduleSound = (name, notes) => {
  try {
    const output = context.createGain()
    const voices = new Set()
    activeCue = { output, voices }
    output.gain.value = (settings.volume / 100) * (name === 'flip' || name === 'pop' ? 0.065 : 0.14)
    output.connect(context.destination)
    // Sources and oscillators belong to the same cue. Leaving the session or
    // muting during the turn also cancels the strike scheduled for later.
    const connect = (voice, envelope) => {
      voice.connect(envelope)
      envelope.connect(output)
      voices.add(voice)
      voice.onended = () => {
        voice.disconnect()
        envelope.disconnect()
        voices.delete(voice)
        if (!voices.size) {
          output.disconnect()
          if (activeCue?.output === output) activeCue = null
        }
      }
    }
    const entry = isEntry(name)
    const lock = entry && createLockSource()
    const start = context.currentTime
    const timbre = timbreFor(name)
    const strike = ([hz, offset, duration, endHz], [ratio, peak, delay, attack, length]) => {
      const at = start + (offset + delay) / 1000
      // Resolve the release in milliseconds before converting to the audio
      // clock so all layers ending with the latch share its exact end time.
      const end = start + (offset + delay + (duration - delay) * length) / 1000
      const voice = context.createOscillator()
      const envelope = context.createGain()
      voice.type = 'sine'
      voice.frequency.setValueAtTime(hz * ratio, at)
      if (endHz) voice.frequency.exponentialRampToValueAtTime(endHz * ratio, end)
      envelope.gain.setValueAtTime(0, at)
      envelope.gain.linearRampToValueAtTime(peak, at + attack / 1000)
      if (timbre === chime || timbre === stone || timbre === bronze) {
        envelope.gain.exponentialRampToValueAtTime(peak * 0.16, at + (end - at) * 0.69)
      }
      envelope.gain.exponentialRampToValueAtTime(peak * 0.001, end)
      connect(voice, envelope)
      voice.start(at)
      voice.stop(end)
    }
    if (lock) {
      const gain = context.createGain()
      gain.gain.value = 1.15
      connect(lock, gain)
      lock.start(start)
    } else if (entry) {
      // Fallback for environments with oscillators but no audio buffers.
      strike([170, 0, STONE_LOCK_MS, 95], [1, 0.32, 0, 9, 1])
      strike([330, STONE_LOCK_MS, 100, 105], [1, 0.74, 0, 2, 1])
    }
    for (const note of notes) {
      for (const partial of timbre) strike(note, partial)
    }
    return true
  } catch {
    stopCue()
    return false
  }
}
