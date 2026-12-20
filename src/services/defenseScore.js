// Eight bars in D minor. Positions and note lengths are in sixteenths.
// The opening call returns over a different ending in the second four bars.
const bpm = 128
const step = 60 / bpm / 4
const roots = [38, 34, 36, 33, 38, 34, 31, 33]
const call = [[0, 74, 2], [3, 74, 1], [6, 77, 2], [9, 76, 1], [10, 74, 3]]
const melody = [
  [...call, [14, 69, 1]],
  [[0, 70, 3], [5, 74, 1], [6, 77, 4], [11, 76, 1], [12, 74, 2]],
  [[0, 72, 2], [3, 72, 1], [6, 76, 2], [9, 79, 1], [10, 76, 3], [14, 74, 1]],
  [[0, 73, 4], [6, 69, 2], [10, 76, 2]],
  [...call, [14, 74, 1]],
  [[0, 77, 3], [5, 77, 1], [6, 81, 3], [10, 79, 2], [12, 77, 2]],
  [[0, 79, 3], [4, 74, 1], [6, 70, 2], [9, 74, 1], [10, 77, 3]],
  [[0, 76, 3], [4, 74, 2], [6, 73, 3], [10, 69, 2], [14, 73, 1]],
]

const tau = Math.PI * 2
const { sin, exp } = Math

// Render both stems on the same timeline. The player can blend in the second
// stem at any time without restarting the phrase or drifting out of sync.
export const createDefenseScore = (sampleRate = 24000) => {
  const frames = Math.round(roots.length * 16 * step * sampleRate)
  const base = new Float32Array(frames)
  const intensity = new Float32Array(frames)
  const render = (seconds, sample) => {
    const data = new Float32Array(Math.round(seconds * sampleRate))
    for (let i = 0; i < data.length; i++) data[i] = sample(i / sampleRate)
    return data
  }
  const place = (stem, at, sound, gain) => {
    // Let echoes and releases ring through the loop point.
    let dest = Math.round(at * step * sampleRate) % frames
    for (let i = 0; i < sound.length; i++) {
      stem[dest] += gain * sound[i]
      if (++dest === frames) dest = 0
    }
  }

  // Local seeded noise keeps the percussion independent of game randomness.
  let seed = 1931
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return seed / 2147483648
  }
  const kick = render(0.36, t => sin(tau * (54 * t + 3.2 * (1 - exp(-48 * t)))) * exp(-17 * t))
  const snare = render(0.24, t => noise() * exp(-24 * t) + 0.6 * sin(tau * 190 * t) * exp(-35 * t))
  let last = 0
  const hat = render(0.12, t => {
    const value = noise()
    const high = value - last
    last = value
    return high * Math.min(1, t / 0.0007) * exp(-52 * t)
  })

  // Synthesize each distinct pitch and articulation just once per loop.
  const notes = new Map()
  const note = (voice, midi, ticks) => {
    const key = [voice, midi, ticks].join('/')
    if (!notes.has(key)) {
      const pitch = tau * 440 * 2 ** ((midi - 69) / 12)
      const hold = ticks * step
      const sound = render(hold, t => {
        const x = t * pitch
        const gate = Math.min(1, t / 0.006, (hold - t) / 0.043)
        if (voice === 'bass') {
          // A bright attack and octave harmonics keep the bass audible on phones.
          const grit = sin(2 * x) + 0.55 * sin(3 * x) + 0.34 * sin(5 * x)
          return gate * (sin(x) + grit * (0.36 + 0.43 * exp(-22 * t)))
        }
        if (voice === 'pluck') return gate * exp(-17 * t) * (sin(x) + 0.45 * sin(2 * x))
        const brass = sin(x + 0.55 * sin(2 * x) * exp(-7 * t))
        return gate * (brass + 0.45 * sin(x * 0.995) + 0.3 * sin(x * 2.007)) * exp(-2.2 * t)
      })
      notes.set(key, sound)
    }
    return notes.get(key)
  }

  roots.forEach((root, bar) => {
    const start = bar * 16
    const third = root === 38 || root === 31 ? 3 : 4
    const fill = bar % 4 === 3
    for (const tick of [0, 6, 8, 11]) place(base, start + tick, kick, tick === 0 ? 0.47 : 0.4)
    for (const tick of [4, 12]) place(base, start + tick, snare, 0.31)
    for (const tick of [2, 6, 10, 14]) place(base, start + tick, hat, 0.08)
    if (fill) {
      for (const tick of [13, 14, 15]) place(base, start + tick, snare, (tick - 12) * 0.071)
    }

    for (const tick of [0, 2, 3, 6, 8, 10, 12, 14]) {
      const octave = tick === 3 || tick === 12
      const bass = note('bass', root + (octave ? 12 : 0), tick === 2 ? 1 : 2)
      place(base, start + tick, bass, tick % 4 === 0 ? 0.19 : 0.155)
    }
    for (const [tick, midi, length] of melody[bar]) {
      const lead = note('lead', midi, length)
      place(base, start + tick, lead, 0.15)
      place(base, start + tick + 3, lead, 0.04)
      place(base, start + tick + 6, lead, 0.013)
    }

    // The heavier layer answers the lead with syncopated chord tones and drums.
    const riff = [0, 7, 12, third, 7, 12, 7, third]
    riff.forEach((interval, i) => {
      place(intensity, start + i * 2 + 1, note('pluck', root + 24 + interval, 2), 0.25)
      place(intensity, start + i * 2, hat, i % 2 ? 0.04 : 0.085)
    })
    for (const tick of [3, 10, 14]) place(intensity, start + tick, kick, tick === 3 ? 0.2 : 0.3)
  })

  // Remove the small DC offset from the repeating drum transients.
  for (const stem of [base, intensity]) {
    let sum = 0
    for (let i = 0; i < frames; i++) sum += stem[i]
    const mean = sum / frames
    for (let i = 0; i < frames; i++) stem[i] -= mean
  }
  return { base, intensity, loopSeconds: frames / sampleRate }
}
