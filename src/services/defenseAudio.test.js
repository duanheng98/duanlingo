import { describe, expect, it } from 'vitest'
import { createBlast } from './defenseAudio.js'
import { createDefenseScore } from './defenseScore.js'

const peak = samples => samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
const rms = samples => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)

describe('Word Defense audio', () => {
  it('gives both shots the same launch and adds a second impact only when the beam hits', () => {
    const hit = createBlast(true)
    const miss = createBlast(false)
    const impact = 24000 * 0.12
    expect(hit.slice(0, impact)).toEqual(miss.slice(0, impact))
    expect(rms(hit.slice(impact, impact + 2000))).toBeGreaterThan(1.7 * rms(miss.slice(impact, impact + 2000)))
    for (const pcm of [hit, miss]) {
      expect(peak(pcm)).toBeLessThan(0.95)
      expect(rms(pcm.slice(0, 1800))).toBeGreaterThan(0.2)
      expect(rms(pcm.slice(-480))).toBeLessThan(0.01)
      expect(Math.abs(pcm.at(-1))).toBe(0)
    }
  })

  it('keeps both layers synchronized and leaves headroom at the highest music intensity', () => {
    const { base, intensity, loopSeconds } = createDefenseScore(24000)
    expect(base.length).toBe(24000 * loopSeconds)
    expect(intensity.length).toBe(base.length)
    expect(rms(base)).toBeGreaterThan(0.1)
    expect(rms(intensity)).toBeGreaterThan(0.03)
    expect(peak(base)).toBeLessThan(1)
    expect(peak(base.map((sample, index) => sample + intensity[index]))).toBeLessThan(1)
  })
})
