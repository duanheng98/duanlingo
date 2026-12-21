import { afterEach, describe, expect, it, vi } from 'vitest'
import { STONE_CUE_MS, STONE_LOCK_MS } from './stoneLock.js'

const fakeAudio = (state = 'running') => {
  const parameter = () => ({
    cancelScheduledValues: vi.fn(),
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
    createBuffer: vi.fn((channels, frames, rate) => {
      const pcm = new Float32Array(frames)
      return { duration: frames / rate, getChannelData: () => pcm }
    }),
    createBufferSource: vi.fn(() => ({ ...node(), playbackRate: parameter(), start: vi.fn(), stop: vi.fn() })),
    createOscillator: vi.fn(() => ({ ...node(), frequency: parameter(), start: vi.fn(), stop: vi.fn() })),
  }
  const AudioContext = vi.fn(function AudioContext() { return context })
  vi.stubGlobal('AudioContext', AudioContext)
  const voices = () => context.createOscillator.mock.results.map(result => result.value)
  const sources = () => context.createBufferSource.mock.results.map(result => result.value)
  return { context, AudioContext, voices, sources }
}

// Each bell has a fundamental, two overtones and a delayed reflection.
const chimeRoots = partials => {
  expect(partials.length).toBeGreaterThan(0)
  expect(partials.length % 4).toBe(0)
  return partials.filter((_, index) => index % 4 === 0)
    .map(voice => voice.frequency.setValueAtTime.mock.calls[0][0])
}

// A miss is one downward strike, including its two overtones.
const expectOneMiss = voices => {
  expect(voices).toHaveLength(3)
  expect(voices[0].frequency.setValueAtTime).toHaveBeenCalledWith(294, 1)
  for (const voice of voices) {
    expect(voice.start).toHaveBeenCalledExactlyOnceWith(1)
    const [from] = voice.frequency.setValueAtTime.mock.calls[0]
    const [to] = voice.frequency.exponentialRampToValueAtTime.mock.calls[0]
    expect(to).toBeLessThan(from)
  }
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
    expect(before).toEqual({ enabled: true, volume: 40, combo: true, music: true, musicVolume: 30 })
    const notify = vi.fn()
    const unsubscribe = sounds.subscribeSoundSettings(notify)
    sounds.updateSoundSettings({ enabled: true, volume: NaN, combo: 'false' })
    expect(sounds.getSoundSettings()).toBe(before)
    expect(notify).not.toHaveBeenCalled()
    sounds.updateSoundSettings({ combo: false, volume: 82.9 })
    expect(sounds.getSoundSettings().volume).toBe(83)
    unsubscribe()
    sounds.updateSoundSettings({ volume: 200, music: false, musicVolume: 14.9 })
    expect(notify).toHaveBeenCalledOnce()
    vi.resetModules()
    const reloaded = await import('./gameSounds.js')
    expect(reloaded.getSoundSettings()).toEqual({ enabled: true, volume: 100, combo: false, music: false, musicVolume: 15 })
  })

  it('does not surprise a previously muted player with music', async () => {
    window.localStorage.setItem('duanlingo.effects.v1', JSON.stringify({ enabled: false }))
    const sounds = await import('./gameSounds.js')
    const { AudioContext } = fakeAudio()
    sounds.beginGameSounds({ withMusic: true })
    sounds.setDefenseMusic(1)
    expect(sounds.getSoundSettings().music).toBe(false)
    expect(AudioContext).not.toHaveBeenCalled()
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
  it.each([
    ['queueLearning', 1, [147, 220, 294, 440]],
    ['queueReview', 1, [147, 220, 330, 440]],
    ['queueLearning', 10, [147, 220, 294, 440]],
  ])('resolves the %s bells into a chord after the latch at combo %i', async (entry, combo, ascent) => {
    const sounds = await import('./gameSounds.js')
    const { context, voices } = fakeAudio()
    sounds.playGameSound(entry, combo)
    const accent = combo === 10 ? [1175] : []
    expect(chimeRoots(voices())).toEqual([...ascent, 147, 349, 587, 880, ...accent])
    const starts = voices().filter((_, index) => index % 4 === 0).map(voice => voice.start.mock.calls[0][0])
    expect(starts[0]).toBeGreaterThan(context.currentTime + STONE_LOCK_MS / 1000)
    starts.slice(1, 4).forEach((time, i) => expect(time - starts[i]).toBeGreaterThan(0.05))
    expect(starts[4] - starts[3]).toBeGreaterThan(0.09)
    expect(starts[7] - starts[4]).toBeLessThan(0.05)
    expect(sounds.gameSoundDuration(entry, combo)).toBe(970)
  })

  it('schedules a single scrape before the entry chime, including on a combo milestone', async () => {
    const sounds = await import('./gameSounds.js')
    const { context, sources, voices } = fakeAudio()
    for (const [name, combo] of [['queueLearning', 1], ['queueReview', 5]]) {
      const before = voices().length
      expect(sounds.playGameSound(name, combo)).toBe(true)
      const source = sources().at(-1)
      expect(source.start).toHaveBeenCalledExactlyOnceWith(context.currentTime)
      expect(source.buffer.duration * 1000).toBe(STONE_CUE_MS)
      const duration = sounds.gameSoundDuration(name, combo)
      expect(duration).toBeGreaterThan(STONE_CUE_MS)
      const chimes = voices().slice(before)
      expect(chimes.length).toBeGreaterThan(0)
      for (const chime of chimes) {
        expect(chime.start.mock.calls[0][0]).toBeGreaterThanOrEqual(context.currentTime + STONE_LOCK_MS / 1000)
        expect(chime.stop.mock.calls[0][0]).toBeLessThanOrEqual(context.currentTime + duration / 1000)
      }
    }
    expect(context.createBuffer).toHaveBeenCalledOnce()
    expect(sources()).toHaveLength(2)
    expect(sources()[0].stop).toHaveBeenCalledOnce()
    sounds.updateSoundSettings({ enabled: false })
    expect(sources()[1].stop).toHaveBeenCalledOnce()
    expect(sounds.playGameSound('queueLearning')).toBe(false)
    expect(sources()).toHaveLength(2)
  })

  it('keeps the latch when buffers are unavailable and leaves battle rewards alone', async () => {
    const sounds = await import('./gameSounds.js')
    const { context, sources, voices } = fakeAudio()
    sounds.playGameSound('promoted', 5)
    expect(sources()).toHaveLength(0)
    const before = voices().length
    context.createBuffer = undefined
    expect(sounds.playGameSound('queueReview')).toBe(true)
    expect(voices()[before].start).toHaveBeenCalledWith(1)
    expect(voices()[before + 1].start).toHaveBeenCalledWith(1 + STONE_LOCK_MS / 1000)
    expect(sources()).toHaveLength(0)
  })

  it('layers a cannon hit under reward cues and music without restarting or silencing the loop', async () => {
    const sounds = await import('./gameSounds.js')
    const { context, sources } = fakeAudio()
    sounds.beginGameSounds({ withMusic: true })
    expect(sources()).toHaveLength(0)
    sounds.setDefenseMusic(1)
    const [theme, drums] = sources()
    expect(theme.loop).toBe(true)
    expect(drums.loop).toBe(true)
    expect(theme.start.mock.calls).toEqual(drums.start.mock.calls)
    expect(theme.buffer.duration).toBe(15)

    expect(sounds.playCannonShot(true, 5)).toBe(true)
    const blast = sources()[2]
    expect(blast.loop).toBe(false)
    expect(blast.playbackRate.value).toBeLessThan(1)
    sounds.playGameSound('correct', 5)
    sounds.playGameSound('load')
    sounds.setDefenseMusic(2)
    sounds.setDefenseMusic(3, true)
    expect(sources()).toHaveLength(3)
    expect(sources().every(source => !source.stop.mock.calls.length)).toBe(true)
    const intensity = drums.connect.mock.calls[0][0].gain
    expect(intensity.setTargetAtTime).toHaveBeenLastCalledWith(1, context.currentTime, expect.any(Number))
    sounds.updateSoundSettings({ enabled: false })
    expect(blast.stop).toHaveBeenCalledOnce()
    expect(sounds.playCannonShot(false, 0)).toBe(false)
    expect(theme.stop).not.toHaveBeenCalled()
    sounds.updateSoundSettings({ music: false })
    expect(theme.stop).toHaveBeenCalledOnce()
    expect(drums.stop).toHaveBeenCalledOnce()
  })

  it('resumes at the saved beat, stops on exit and supports music without effects', async () => {
    const sounds = await import('./gameSounds.js')
    const { context, sources } = fakeAudio()
    sounds.updateSoundSettings({ enabled: false })
    sounds.beginGameSounds({ withMusic: true })
    sounds.setDefenseMusic(2)
    context.currentTime = 19.01
    sounds.stopGameSounds()
    expect(sources().every(source => source.stop.mock.calls.length === 1)).toBe(true)
    context.currentTime = 27
    sounds.setDefenseMusic(2)
    expect(sources()).toHaveLength(4)
    expect(sources()[2].start.mock.calls[0][1]).toBeCloseTo(3)
    expect(sources()[2].buffer).toBe(sources()[0].buffer)
    sounds.setDefenseMusic(0)
    expect(sources()[2].stop).toHaveBeenCalledOnce()
    expect(sources()[3].stop).toHaveBeenCalledOnce()
    sounds.playGameSound('correct')
    expect(sources()).toHaveLength(4)
  })

  it('cancels a late shot and pending music if the game stops before audio resumes', async () => {
    const { context, sources } = fakeAudio('suspended')
    const { promise, resolve } = Promise.withResolvers()
    context.resume.mockReturnValue(promise)
    const sounds = await import('./gameSounds.js')
    sounds.setDefenseMusic(1)
    const pending = sounds.playCannonShot(true, 1)
    sounds.stopGameSounds()
    context.state = 'running'
    resolve()
    await expect(pending).resolves.toBe(false)
    expect(sources()).toHaveLength(0)
  })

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
    expectOneMiss(next.voices())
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
    const first = next.voices()
    expect(first).toHaveLength(4)
    for (const voice of first) expect(voice.stop).toHaveBeenCalledOnce()
    expect(sounds.playGameSound('wrong')).toBe(true)
    expectOneMiss(next.voices().slice(first.length))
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
    expectOneMiss(voices())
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
    expectOneMiss(next.voices())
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

  it('releases the bright overtones early and ends the quiet reflection before speech', async () => {
    const { voices } = fakeAudio()
    const sounds = await import('./gameSounds.js')
    sounds.playGameSound('correct', 1)
    const [body, overtone, strike, reflection] = voices()
    const end = voice => voice.stop.mock.calls[0][0]
    const peak = voice => voice.connect.mock.calls[0][0].gain.linearRampToValueAtTime.mock.calls[0][0]
    expect(end(strike)).toBeLessThan(end(overtone))
    expect(end(overtone)).toBeLessThan(end(body))
    expect(peak(reflection)).toBeLessThan(peak(body))
    expect(reflection.start).toHaveBeenCalledWith(1.024)
    expect(end(reflection)).toBeCloseTo(1.115, 6)
    expect(sounds.gameSoundDuration('correct', 1)).toBe(115)
  })

  it('plays ascending steps and short milestone chords with a steady basic tone when combo is disabled', async () => {
    const { voices } = fakeAudio()
    const sounds = await import('./gameSounds.js')
    const pitches = combo => {
      const before = voices().length
      expect(sounds.playGameSound('correct', combo)).toBe(true)
      const partials = voices().slice(before)
      for (const voice of partials) {
        expect(voice.stop.mock.calls[0][0]).toBeLessThanOrEqual(1.12)
      }
      return chimeRoots(partials)
    }
    expect([1, 2, 3, 4].map(pitches)).toEqual([[440], [523], [587], [698]])
    expect(pitches(5)).toEqual([587, 880])
    expect(pitches(10)).toEqual([587, 880, 1175])
    expect(pitches(15)).toHaveLength(3)
    expect(sounds.gameSoundDuration('correct', 10)).toBe(117)
    sounds.updateSoundSettings({ combo: false })
    expect(pitches(10)).toEqual([440])
    expect(sounds.gameSoundDuration('correct', 10)).toBe(115)
  })

  it('cancels the reflection even if the player mutes during the initial strike', async () => {
    const { context, voices } = fakeAudio()
    const sounds = await import('./gameSounds.js')
    sounds.playGameSound('correct', 5)
    context.currentTime = 1.005
    sounds.updateSoundSettings({ enabled: false })
    expect(voices()).toHaveLength(8)
    for (const voice of voices()) {
      expect(voice.stop.mock.lastCall[0]).toBeCloseTo(1.015, 6)
    }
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
