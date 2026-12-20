import { createDefenseScore } from './defenseScore.js'

const RATE = 24000

// Render once per shot type, not on every tap. The harmonics around 140–350 Hz
// keep the punch audible on phone speakers that roll off the fundamental.
export const createBlast = hit => {
  const pcm = new Float32Array(RATE * 0.72)
  let seed = 12067
  let rumble = 0
  let crack = 0
  let dc = 0
  for (let i = 0; i < pcm.length; i++) {
    const t = i / RATE
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    rumble += 0.048 * (noise - rumble)
    crack += 0.44 * (noise - crack)

    // A hard attack, falling pressure wave and gritty barrel resonance.
    const phase = 2 * Math.PI * (54 * t + 3.8 * (1 - Math.exp(-t * 42)))
    const body = Math.sin(phase) + 0.52 * Math.sin(phase * 2.04) + 0.35 * Math.sin(phase * 3.12)
    let sound = body * Math.exp(-t * 13) + crack * 2.5 * Math.exp(-t * 36)
      + rumble * 3.6 * Math.exp(-t * 7) + noise * 0.48 * Math.exp(-t * 110)

    // The energy beam lands 120 ms after launch. A miss has no second blast.
    const impact = t - 0.12
    if (hit && impact > 0) {
      const shock = Math.sin(2 * Math.PI * (68 * impact + 1.7 * (1 - Math.exp(-impact * 62))))
      sound += (0.74 * shock + 3.8 * rumble + 1.5 * crack * Math.exp(-impact * 24))
        * Math.min(1, impact * 800) * Math.exp(-impact * 9)
    }
    const sample = Math.tanh(1.45 * sound)
    dc += 0.006 * (sample - dc)
    pcm[i] = 0.68 * (sample - dc) * Math.min(1, t * 1000, (pcm.length - i - 1) / 480)
  }
  return pcm
}

const toBuffer = (audio, pcm) => {
  const buffer = audio.createBuffer(1, pcm.length, RATE)
  buffer.getChannelData(0).set(pcm)
  return buffer
}

// Share the gesture-unlocked game context, but give music and cannon fire
// independent outputs so selecting a target can't cut off either one.
export const createDefenseMixer = audio => {
  const blasts = new Map()
  let score
  let music
  let offset = 0
  let shot

  const play = (buffer, output, start, { loop = false, rate = 1 } = {}) => {
    const source = audio.createBufferSource()
    source.buffer = buffer
    source.loop = loop
    source.playbackRate.value = rate
    source.connect(output)
    source.onended = () => {
      source.disconnect()
      output.disconnect()
      if (shot?.source === source) shot = null
    }
    source.start(start, loop ? offset : 0)
    return source
  }

  const fade = (output, sources) => {
    if (audio.state !== 'running') {
      output.disconnect()
      sources.forEach(source => source.stop())
      return
    }
    const now = audio.currentTime
    output.gain.cancelScheduledValues(now)
    output.gain.setTargetAtTime(0, now, 0.006)
    sources.forEach(source => source.stop(now + 0.035))
  }

  const stopShot = () => {
    if (!shot) return
    fade(shot.output, [shot.source])
    shot = null
  }

  const fire = (hit, volume, powered) => {
    if (!blasts.has(hit)) blasts.set(hit, toBuffer(audio, createBlast(hit)))
    stopShot()
    const output = audio.createGain()
    output.gain.value = volume * (powered ? 0.64 : 0.55)
    output.connect(audio.destination)
    const now = audio.currentTime
    const source = play(blasts.get(hit), output, now, { rate: powered ? 0.93 : 1 })
    shot = { source, output }

    // Make room for the hit without resetting the song during rapid fire.
    if (music) {
      const gain = music.output.gain
      gain.cancelScheduledValues(now)
      gain.setTargetAtTime(music.level * (1 - 0.55 * volume), now, 0.012)
      gain.setTargetAtTime(music.level, now + 0.16, 0.1)
    }
  }

  const pauseMusic = () => {
    if (!music) return
    offset = (offset + Math.max(0, audio.currentTime - music.start)) % score.duration
    fade(music.output, music.sources)
    music = null
  }

  const setMusic = (volume, intensity) => {
    const level = volume * 0.33
    if (music && music.level === level && music.intensity === intensity) return
    if (!score) {
      const { base, intensity: layer, loopSeconds } = createDefenseScore(RATE)
      score = { base: toBuffer(audio, base), extra: toBuffer(audio, layer), duration: loopSeconds }
    }
    if (!music) {
      const output = audio.createGain()
      const extra = audio.createGain()
      output.gain.value = 0
      extra.gain.value = intensity
      extra.connect(output)
      output.connect(audio.destination)
      const start = audio.currentTime + 0.01
      music = { output, extra, start, sources: [] }
      music.sources.push(play(score.base, output, start, { loop: true }))
      music.sources.push(play(score.extra, extra, start, { loop: true }))
    }
    music.level = level
    music.intensity = intensity
    const now = audio.currentTime
    music.output.gain.cancelScheduledValues(now)
    music.output.gain.setTargetAtTime(level, now, 0.035)
    music.extra.gain.setTargetAtTime(intensity, now, 0.18)
  }

  return { setMusic, pauseMusic, fire, stopShot }
}
