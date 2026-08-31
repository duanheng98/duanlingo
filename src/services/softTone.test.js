import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSoftTonePlayer } from './softTone.js'

afterEach(() => {
  vi.useRealTimers()
})

describe('createSoftTonePlayer', () => {
  it('uses an equally long silent pause when Web Audio is unavailable', async () => {
    vi.useFakeTimers()
    const onEnd = vi.fn()
    const onStart = vi.fn()
    const player = createSoftTonePlayer({ clearTimeout, setTimeout })
    const playback = player.play({ onEnd, onStart })
    const settled = vi.fn()
    playback.finished.then(settled)

    expect(onStart).toHaveBeenCalledWith({ fallback: true })

    await vi.advanceTimersByTimeAsync(319)
    expect(settled).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    await expect(playback.finished).resolves.toEqual({ fallback: true, status: 'completed' })
    expect(onEnd).toHaveBeenCalledWith({ fallback: true, status: 'completed' })
  })

  it('schedules a soft 440 Hz, 0.06-gain tone with a 320 ms envelope', async () => {
    vi.useFakeTimers()
    const frequency = { setValueAtTime: vi.fn() }
    const gain = {
      linearRampToValueAtTime: vi.fn(),
      setValueAtTime: vi.fn(),
    }
    const oscillator = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      frequency,
      onended: null,
      start: vi.fn(),
      stop: vi.fn(),
      type: '',
    }
    const gainNode = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      gain,
    }
    const context = {
      createGain: vi.fn(() => gainNode),
      createOscillator: vi.fn(() => oscillator),
      currentTime: 4,
      destination: {},
      state: 'running',
    }
    const AudioContext = vi.fn(function AudioContext() {
      return context
    })
    const onStart = vi.fn()
    const player = createSoftTonePlayer({ AudioContext, clearTimeout, setTimeout })
    const playback = player.play({ onStart })

    expect(AudioContext).toHaveBeenCalledOnce()
    expect(oscillator.type).toBe('sine')
    expect(frequency.setValueAtTime).toHaveBeenCalledWith(440, 4.01)
    expect(gain.setValueAtTime.mock.calls[0][0]).toBe(0)
    expect(gain.setValueAtTime.mock.calls[0][1]).toBeCloseTo(4.01)
    expect(gain.linearRampToValueAtTime.mock.calls[0][0]).toBe(0.06)
    expect(gain.linearRampToValueAtTime.mock.calls[0][1]).toBeCloseTo(4.03)
    expect(gain.setValueAtTime.mock.calls[1][0]).toBe(0.06)
    expect(gain.setValueAtTime.mock.calls[1][1]).toBeCloseTo(4.1)
    expect(gain.linearRampToValueAtTime.mock.calls[1][0]).toBe(0)
    expect(gain.linearRampToValueAtTime.mock.calls[1][1]).toBeCloseTo(4.33)
    expect(oscillator.start).toHaveBeenCalledWith(4.01)
    expect(oscillator.stop.mock.calls[0][0]).toBeCloseTo(4.35)
    expect(onStart).toHaveBeenCalledWith({ fallback: false })

    oscillator.onended()

    await expect(playback.finished).resolves.toEqual({ status: 'completed' })
    expect(oscillator.disconnect).toHaveBeenCalledOnce()
    expect(gainNode.disconnect).toHaveBeenCalledOnce()
  })
})
