// Effects have their own output. Neither pronunciation nor the missing-word
// cue in Listening Cloze goes through this volume control.
const STORAGE_KEY = 'duanlingo.effects.v1'
const defaults = { enabled: true, volume: 40, combo: true }
const listeners = new Set()

const normalize = (value, previous = defaults) => Object.freeze({
  enabled: typeof value?.enabled === 'boolean' ? value.enabled : previous.enabled,
  volume: Number.isFinite(value?.volume) ? Math.min(100, Math.max(0, Math.round(value.volume))) : previous.volume,
  combo: typeof value?.combo === 'boolean' ? value.combo : previous.combo,
})

const readSettings = () => {
  try {
    return normalize(JSON.parse(window.localStorage.getItem(STORAGE_KEY)))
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
  if (!settings.enabled || !settings.volume) stopGameSounds()
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Keep in-memory preferences when storage is disabled.
  }
  listeners.forEach(listener => listener())
}

// Each note is [frequency in Hz, offset in ms, length in ms, optional end Hz].
// The short attack and curved decay give the notes a soft, plucked quality.
const cues = {
  wrong: [[311, 0, 145, 196]],
  timeout: [[392, 0, 90], [262, 90, 140]],
  pop: [[440, 0, 55, 880]],
  flip: [[1350, 0, 38, 330], [880, 22, 56, 220]],
  match: [[659, 0, 115], [988, 68, 128]],
  promoted: [[523, 0, 65], [659, 27, 70], [784, 54, 65]],
  review: [[659, 0, 85], [880, 35, 85]],
  mastered: [[523, 0, 170], [784, 80, 190], [1047, 160, 220], [1319, 250, 340]],
  cleared: [[392, 0, 150], [523, 95, 155], [659, 190, 245], [784, 205, 320]],
  complete: [[784, 0, 195], [659, 125, 195], [587, 245, 180], [523, 375, 370]],
  perfect: [[523, 0, 180], [659, 90, 170], [784, 180, 190], [1047, 270, 180],
    [784, 400, 290], [1047, 410, 335], [1319, 420, 360]],
}

const correctCue = combo => {
  const count = settings.combo && Number.isSafeInteger(combo) && combo > 0 ? combo : 1
  if (count === 5) return [[784, 0, 85], [1047, 32, 85]]
  if (count % 5 === 0) return [[784, 0, 95], [1047, 12, 95], [1319, 24, 93]]
  const scale = count < 5 ? [523, 587, 659, 784] : [880, 988, 1047, 1175]
  return [[scale[(count - 1) % 5], 0, 115]]
}

const notesFor = (name, combo) => {
  // Use one reward even when a streak milestone and a word finish coincide.
  if (settings.combo && combo > 0 && combo % 5 === 0 && ['match', 'promoted', 'review'].includes(name)) {
    return correctCue(combo)
  }
  if (name === 'correct') return correctCue(combo)
  return Array.isArray(cues[name]) ? cues[name] : []
}

export const gameSoundDuration = (name, combo = 0) => Math.ceil(Math.max(
  0, ...notesFor(name, combo).map(([, offset, duration]) => offset + duration),
))

let context
let activeCue

export const primeGameSounds = () => {
  if (!settings.enabled || !settings.volume) return
  try {
    if (!context || context.state === 'closed') {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext
      if (!AudioContext) return
      context = new AudioContext()
      context.addEventListener?.('statechange', () => {
        if (context.state !== 'running') stopGameSounds()
      })
    }
    if (context.state !== 'running') Promise.resolve(context.resume()).catch(() => {})
  } catch {
    // Web Audio is optional. A later user gesture can retry.
  }
}

export const stopGameSounds = () => {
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

// Only report audio that actually started scheduling. Never queue a delayed
// answer tone behind an autoplay prompt or hold up speech on a muted device.
export const playGameSound = (name, combo = 0) => {
  if (!settings.enabled || !settings.volume) return false
  const notes = notesFor(name, combo)
  if (!notes.length) return false
  primeGameSounds()
  if (context?.state !== 'running') return false
  stopGameSounds()
  try {
    const output = context.createGain()
    const voices = new Set()
    activeCue = { output, voices }
    output.gain.value = (settings.volume / 100) * (name === 'flip' || name === 'pop' ? 0.065 : 0.14)
    output.connect(context.destination)
    const start = context.currentTime
    for (const [hz, offset, duration, endHz] of notes) {
      const at = start + offset / 1000
      const end = at + duration / 1000
      const voice = context.createOscillator()
      const envelope = context.createGain()
      voice.type = name === 'flip' ? 'triangle' : 'sine'
      voice.frequency.setValueAtTime(hz, at)
      if (endHz) voice.frequency.exponentialRampToValueAtTime(endHz, end)
      envelope.gain.setValueAtTime(0, at)
      envelope.gain.linearRampToValueAtTime(1, at + 0.006)
      envelope.gain.exponentialRampToValueAtTime(0.001, end)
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
      voice.start(at)
      voice.stop(end)
    }
    return true
  } catch {
    stopGameSounds()
    return false
  }
}
