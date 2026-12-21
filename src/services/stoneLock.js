export const STONE_LOCK_MS = 380
export const STONE_CUE_MS = 590

const tau = 2 * Math.PI
const { sin, cos, exp } = Math
const lowD = 73.42

// The octave and fifth carry the low D resonance on small speakers.
const cavity = phase => sin(phase) + 0.52 * sin(phase * 2) + 0.32 * sin(phase * 3)

// Damped material resonances. Each point of contact excites the same slab.
const resonance = (rate, hz, decay) => {
  const phase = tau * hz / rate
  const r = exp(-1 / (decay * rate))
  const feedback = 2 * r * cos(phase)
  const gain = 2 * sin(phase) * Math.sqrt(1 - r)
  let a = 0
  let b = 0
  return force => {
    const next = feedback * a - r * r * b + gain * force
    b = a
    a = next
    return next
  }
}

export const createStoneLock = (sampleRate = 24000) => {
  const pcm = new Float32Array(Math.round(sampleRate * STONE_CUE_MS / 1000))
  const lock = STONE_LOCK_MS / 1000
  const roll = resonance(sampleRate, 85, 0.005)
  const drag = resonance(sampleRate, 251, 0.0026)
  const rasp = resonance(sampleRate, 838, 0.001)
  // Return a filtered reflection after two periods of the low D.
  const echo = Math.round(2 * sampleRate / lowD)
  let reflection = 0
  let seed = 975831

  for (let i = 0; i < pcm.length; i++) {
    const t = i / sampleRate
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    const u = Math.min(1, t / lock)
    // Slowing motion carries ridges past the catch at increasing intervals.
    const turn = u * (10 - 4.8 * u)
    const ridges = (0.5 + 0.5 * cos(tau * turn)) ** 4
    const scuffs = (0.5 + 0.5 * cos(tau * 6.8 * turn)) ** 8
    const pressure = Math.min(1, t * 80, (1 - u) * 10) * (0.39 + 0.85 * ridges + 0.78 * scuffs)
    const grit = noise * (0.22 + 2.6 * noise ** 10) * pressure
    let sound = 0.185 * roll(grit) + 0.15 * drag(grit) + 0.095 * rasp(grit) + 0.018 * grit
    sound += 0.23 * sin(Math.PI * u) ** 2 * cavity(tau * lowD * t)

    // The impact drops into the same low D before the smaller latch clicks.
    const s = t - lock
    if (s >= 0) {
      const knock = tau * (lowD * s + 0.23 * (1 - exp(-87 * s)))
      sound += 0.85 * cavity(knock) * exp(-28 * s) + 0.56 * noise * exp(-160 * s)
      const click = s - 0.037
      if (click >= 0) {
        sound += (0.39 * noise + 0.22 * sin(tau * 768 * click)) * exp(-205 * click)
          + 0.27 * sin(tau * 349 * click) * exp(-86 * click)
      }
    }
    if (i >= echo) reflection += 0.2 * (pcm[i - echo] - reflection)
    sound += 0.28 * reflection
    const fade = Math.min(1, (pcm.length - i - 1) / (sampleRate * 0.018))
    pcm[i] = 0.91 * Math.tanh(sound) * fade
  }
  return pcm
}
