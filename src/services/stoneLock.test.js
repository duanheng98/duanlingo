import { describe, expect, it } from 'vitest'
import { createStoneLock, STONE_CUE_MS, STONE_LOCK_MS } from './stoneLock.js'

describe('stone lock cue', () => {
  it.each([24000, 44100, 48000])('seats the slab on the lock frame and fades cleanly at %i Hz', rate => {
    const pcm = createStoneLock(rate)
    const rms = (from, to) => {
      const slice = pcm.subarray(Math.round(rate * from / 1000), Math.round(rate * to / 1000))
      return Math.sqrt(slice.reduce((sum, s) => sum + s * s, 0) / slice.length)
    }

    expect(pcm).toHaveLength(Math.round(rate * STONE_CUE_MS / 1000))
    expect(pcm.reduce((peak, s) => Math.max(peak, Math.abs(s)), 0)).toBeLessThan(0.93)
    expect(Math.abs(pcm[0])).toBe(0)
    expect(Math.abs(pcm.at(-1))).toBe(0)
    const scrape = rms(20, STONE_LOCK_MS - 55)
    expect(scrape).toBeGreaterThan(0.1)
    expect(rms(STONE_LOCK_MS - 20, STONE_LOCK_MS)).toBeLessThan(scrape / 2)
    expect(rms(STONE_LOCK_MS, STONE_LOCK_MS + 20)).toBeGreaterThan(1.7 * scrape)
    expect(rms(STONE_CUE_MS - 30, STONE_CUE_MS)).toBeLessThan(0.01)
  })

  it('resonates at D2 while turning and seating, with harmonics for phone speakers', () => {
    const rate = 24000
    const pcm = createStoneLock(rate)
    const amplitude = (hz, fromMs, toMs) => {
      const slice = pcm.subarray(fromMs * rate / 1000, toMs * rate / 1000)
      const step = 2 * Math.PI * hz / rate
      const x = slice.reduce((sum, s, i) => sum + s * Math.cos(i * step), 0)
      const y = slice.reduce((sum, s, i) => sum + s * Math.sin(i * step), 0)
      return 2 * Math.hypot(x, y) / slice.length
    }

    expect(amplitude(73.42, 100, 300)).toBeGreaterThan(0.15)
    expect(amplitude(146.83, 100, 300)).toBeGreaterThan(0.05)
    expect(amplitude(220, 100, 300)).toBeGreaterThan(0.03)
    expect(amplitude(73.42, STONE_LOCK_MS, STONE_LOCK_MS + 80)).toBeGreaterThan(0.2)
  })

  it('renders the same grit across sessions', () => {
    const first = createStoneLock()
    const next = createStoneLock()
    expect(first).toHaveLength(14160)
    expect(first.every((sample, i) => sample === next[i])).toBe(true)
  })
})
