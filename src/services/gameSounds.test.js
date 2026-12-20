import { afterEach, describe, expect, it, vi } from 'vitest'

const fakeAudio = (state = 'running') => {
  const parameter = () => ({
    setValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  })
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() })
  const context = {
    state,
    currentTime: 1,
    destination: {},
    addEventListener: vi.fn(),
    close: vi.fn(() => { context.state = 'closed' }),
    resume: vi.fn(),
    createGain: vi.fn(() => ({ ...node(), gain: parameter() })),
    createOscillator: vi.fn(() => ({ ...node(), frequency: parameter(), start: vi.fn(), stop: vi.fn() })),
  }
  const AudioContext = vi.fn(function AudioContext() { return context })
  vi.stubGlobal('AudioContext', AudioContext)
  const voices = () => context.createOscillator.mock.results.map(result => result.value)
  return { context, AudioContext, voices }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetModules()
  window.localStorage.clear()
})

describe('device sound preferences', () => {
  it('only publishes changes, validates partial updates and persists them across reloads', async () => {
    const sounds = await import('./gameSounds.js')
    const before = sounds.getSoundSettings()
    expect(before).toEqual({ enabled: true, volume: 40, combo: true })
    const notify = vi.fn()
    const unsubscribe = sounds.subscribeSoundSettings(notify)
    sounds.updateSoundSettings({ enabled: true, volume: NaN, combo: 'false' })
    expect(sounds.getSoundSettings()).toBe(before)
    expect(notify).not.toHaveBeenCalled()
    sounds.updateSoundSettings({ combo: false, volume: 82.9 })
    expect(sounds.getSoundSettings().volume).toBe(83)
    unsubscribe()
    sounds.updateSoundSettings({ volume: 200 })
    expect(notify).toHaveBeenCalledOnce()
    vi.resetModules()
    const reloaded = await import('./gameSounds.js')
    expect(reloaded.getSoundSettings()).toEqual({ enabled: true, volume: 100, combo: false })
  })

  it('stays usable when storage is disabled', async () => {
    const blocked = () => { throw new Error('Storage disabled') }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    const sounds = await import('./gameSounds.js')
    sounds.updateSoundSettings({ enabled: false })
    expect(sounds.getSoundSettings().enabled).toBe(false)
  })
})

describe('game sounds', () => {
  it('does not delay pronunciation or allocate an audio context while muted or unsupported', async () => {
    const sounds = await import('./gameSounds.js')
    expect(sounds.playGameSound('correct')).toBe(false)
    const { AudioContext } = fakeAudio()
    sounds.updateSoundSettings({ enabled: false })
    sounds.primeGameSounds()
    expect(sounds.playGameSound('wrong')).toBe(false)
    sounds.updateSoundSettings({ enabled: true, volume: -5 })
    expect(sounds.playGameSound('correct', 5)).toBe(false)
    expect(AudioContext).not.toHaveBeenCalled()
  })

  it('drops blocked audio instead of replaying it when the browser resumes', async () => {
    const { context, voices } = fakeAudio('suspended')
    context.resume.mockRejectedValueOnce(new Error('Autoplay blocked'))
    const sounds = await import('./gameSounds.js')
    await expect(sounds.playGameSound('perfect')).resolves.toBe(false)
    expect(context.resume).toHaveBeenCalledOnce()
    expect(context.close).toHaveBeenCalledOnce()
    expect(voices()).toHaveLength(0)
    const next = fakeAudio()
    expect(sounds.playGameSound('wrong')).toBe(true)
    expect(next.voices()).toHaveLength(1)
  })

  it('uses a fresh context per game and isolates late state changes from the previous game', async () => {
    const sounds = await import('./gameSounds.js')
    const learning = fakeAudio()
    sounds.beginGameSounds()
    expect(sounds.playGameSound('correct')).toBe(true)
    const hell = fakeAudio()
    sounds.beginGameSounds()
    expect(learning.context.close).toHaveBeenCalledOnce()
    expect(sounds.playGameSound('cleared')).toBe(true)
    const [, oldStateChange] = hell.context.addEventListener.mock.calls[0]
    const next = fakeAudio()
    sounds.beginGameSounds()
    expect(hell.context.close).toHaveBeenCalledOnce()
    expect(sounds.playGameSound('correct')).toBe(true)
    oldStateChange()
    expect(next.voices()[0].stop).toHaveBeenCalledOnce()
    expect(sounds.playGameSound('wrong')).toBe(true)
    expect(next.voices()).toHaveLength(2)
    expect(next.AudioContext).toHaveBeenCalledOnce()
  })

  it.each(['interrupted', 'suspended'])('replays only the current answer when an %s context resumes promptly', async state => {
    const { context, voices } = fakeAudio(state)
    const { promise, resolve } = Promise.withResolvers()
    context.resume.mockReturnValue(promise)
    const sounds = await import('./gameSounds.js')
    sounds.primeGameSounds()
    const previous = sounds.playGameSound('correct')
    const current = sounds.playGameSound('wrong')
    expect(context.resume).toHaveBeenCalledOnce()
    expect(voices()).toHaveLength(0)
    context.state = 'running'
    resolve()
    await expect(previous).resolves.toBe(false)
    await expect(current).resolves.toBe(true)
    expect(voices()).toHaveLength(1)
    expect(voices()[0].start).toHaveBeenCalledOnce()
  })

  it('does not wait indefinitely or play late audio from a stalled context', async () => {
    vi.useFakeTimers()
    const { context, voices } = fakeAudio('interrupted')
    const { promise, resolve } = Promise.withResolvers()
    context.resume.mockReturnValue(promise)
    const sounds = await import('./gameSounds.js')
    const pending = sounds.playGameSound('correct')
    await vi.advanceTimersByTimeAsync(100)
    await expect(pending).resolves.toBe(false)
    expect(context.close).toHaveBeenCalledOnce()
    const next = fakeAudio()
    expect(sounds.playGameSound('wrong')).toBe(true)
    resolve()
    await vi.advanceTimersByTimeAsync(100)
    expect(voices()).toHaveLength(0)
    expect(next.voices()).toHaveLength(1)
    expect(next.context.close).not.toHaveBeenCalled()
  })

  it('keeps a muted game silent even after an outstanding resume finishes', async () => {
    const { context, voices, AudioContext } = fakeAudio('suspended')
    const { promise, resolve } = Promise.withResolvers()
    context.resume.mockReturnValue(promise)
    const sounds = await import('./gameSounds.js')
    const pending = sounds.playGameSound('correct')
    sounds.updateSoundSettings({ enabled: false })
    context.state = 'running'
    resolve()
    await expect(pending).resolves.toBe(false)
    sounds.beginGameSounds()
    expect(sounds.playGameSound('correct')).toBe(false)
    expect(voices()).toHaveLength(0)
    expect(AudioContext).toHaveBeenCalledOnce()
  })

  it('scales the effect output with the volume preference', async () => {
    const { context } = fakeAudio()
    const sounds = await import('./gameSounds.js')
    sounds.playGameSound('correct')
    const initialOutput = context.createGain.mock.results[0].value
    sounds.updateSoundSettings({ volume: 20 })
    const start = context.createGain.mock.calls.length
    sounds.playGameSound('correct')
    const quieterOutput = context.createGain.mock.results[start].value
    expect(initialOutput.gain.value).toBeGreaterThan(0)
    expect(quieterOutput.gain.value).toBeCloseTo(initialOutput.gain.value / 2)
  })

  it('plays ascending steps and short milestone chords with a steady basic tone when combo is disabled', async () => {
    const { voices } = fakeAudio()
    const sounds = await import('./gameSounds.js')
    const pitches = combo => {
      const before = voices().length
      expect(sounds.playGameSound('correct', combo)).toBe(true)
      return voices().slice(before).map(voice => {
        expect(voice.stop.mock.calls[0][0]).toBeLessThanOrEqual(1.12)
        return voice.frequency.setValueAtTime.mock.calls[0][0]
      })
    }
    expect([1, 2, 3, 4].map(pitches)).toEqual([[523], [587], [659], [784]])
    expect(pitches(5)).toEqual([784, 1047])
    expect(pitches(10)).toHaveLength(3)
    expect(pitches(15)).toHaveLength(3)
    expect(sounds.gameSoundDuration('correct', 10)).toBe(117)
    sounds.updateSoundSettings({ combo: false })
    expect(pitches(10)).toEqual([523])
    expect(sounds.gameSoundDuration('correct', 10)).toBe(115)
  })

  it('fades out old cues on replacement or mute, even when old callbacks arrive late', async () => {
    const { context, voices } = fakeAudio()
    const sounds = await import('./gameSounds.js')
    sounds.playGameSound('perfect')
    const first = voices()
    context.currentTime = 1.05
    sounds.playGameSound('flip')
    first.forEach(voice => {
      expect(voice.stop).toHaveBeenLastCalledWith(1.06)
      voice.onended()
      expect(voice.disconnect).toHaveBeenCalledOnce()
    })
    sounds.updateSoundSettings({ enabled: false })
    expect(voices().at(-1).stop).toHaveBeenCalledTimes(2)
  })

  it('keeps gestures, feedback and celebrations within their timing windows', async () => {
    const { voices } = fakeAudio()
    const sounds = await import('./gameSounds.js')
    const limits = {
      countdown: 300, charge: 500, load: 100, shot: 300, warning: 200, breach: 350,
      pop: 60, flip: 100, match: 200, wrong: 150, timeout: 250,
      promoted: 300, review: 300, mastered: 800, cleared: 800, complete: 800, perfect: 800,
    }
    for (const [name, limit] of Object.entries(limits)) {
      const before = voices().length
      expect(sounds.playGameSound(name)).toBe(true)
      const notes = voices().slice(before)
      expect(notes.length).toBeGreaterThan(0)
      const lastEnd = Math.max(...notes.map(voice => voice.stop.mock.calls[0][0]))
      expect(sounds.gameSoundDuration(name)).toBeCloseTo((lastEnd - 1) * 1000)
      for (const voice of notes) {
        expect(voice.stop.mock.calls[0][0]).toBeLessThanOrEqual(1 + limit / 1000)
        voice.onended()
      }
    }
  })
})
