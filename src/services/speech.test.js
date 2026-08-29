import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSpeechPlayer, rankVoices, waitForVoices } from './speech.js'

class FakeUtterance {
  constructor(text) {
    this.text = text
    this.lang = ''
    this.rate = 1
    this.voice = null
    this.onstart = null
    this.onend = null
    this.onerror = null
  }
}

const createSynthesis = (initialVoices = [], { emitCancelError = true } = {}) => {
  const listeners = new Set()
  const synthesis = {
    current: null,
    spoken: [],
    voices: initialVoices,
    addEventListener: vi.fn((event, listener) => {
      if (event === 'voiceschanged') listeners.add(listener)
    }),
    cancel: vi.fn(() => {
      const interrupted = synthesis.current
      synthesis.current = null
      if (emitCancelError) interrupted?.onerror?.({ error: 'interrupted' })
    }),
    dispatchVoicesChanged: () => {
      for (const listener of listeners) listener()
    },
    getVoices: vi.fn(() => synthesis.voices),
    removeEventListener: vi.fn((event, listener) => {
      if (event === 'voiceschanged') listeners.delete(listener)
    }),
    speak: vi.fn(utterance => {
      synthesis.current = utterance
      synthesis.spoken.push(utterance)
    }),
  }
  return synthesis
}

const createHostWindow = synthesis => ({
  SpeechSynthesisUtterance: FakeUtterance,
  clearTimeout,
  setTimeout,
  speechSynthesis: synthesis,
})

const flushPromises = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

afterEach(() => {
  vi.useRealTimers()
})

describe('rankVoices', () => {
  it('prefers an exact locale before a premium voice from another locale', () => {
    const googleAustria = { lang: 'de-AT', name: 'Google Deutsch' }
    const annaGermany = { lang: 'de_DE', name: 'Anna' }
    const sandyGermany = { lang: 'de-DE', name: 'Sandy' }

    expect(rankVoices([googleAustria, sandyGermany, annaGermany], 'de-DE')).toEqual([
      annaGermany,
      sandyGermany,
      googleAustria,
    ])
  })

  it('never assigns an unrelated language voice', () => {
    const german = { lang: 'de-DE', name: 'Anna' }
    const english = { lang: 'en-US', name: 'Google US English' }

    expect(rankVoices([english, german], 'de-DE')).toEqual([german])
  })
})

describe('waitForVoices', () => {
  it('waits for voiceschanged when the requested voice is not loaded yet', async () => {
    vi.useFakeTimers()
    const synthesis = createSynthesis([])
    const anna = { lang: 'de-DE', name: 'Anna' }
    const voicesPromise = waitForVoices(synthesis, 'de-DE', { timeoutMs: 2500 })

    synthesis.voices = [anna]
    synthesis.dispatchVoicesChanged()

    await expect(voicesPromise).resolves.toEqual([anna])
    expect(synthesis.removeEventListener).toHaveBeenCalledWith('voiceschanged', expect.any(Function))
  })
})

describe('createSpeechPlayer', () => {
  it('still tries the browser default voice after the voice-list timeout', async () => {
    vi.useFakeTimers()
    const synthesis = createSynthesis([])
    const player = createSpeechPlayer(createHostWindow(synthesis))
    const onStart = vi.fn()
    const playback = player.play('Hallo', 'de-DE', { onStart }, {
      maxAttempts: 1,
      startTimeoutMs: 1000,
      voiceWaitMs: 100,
    })

    await vi.advanceTimersByTimeAsync(100)
    expect(synthesis.spoken).toHaveLength(1)
    expect(synthesis.spoken[0]).toMatchObject({ lang: 'de-DE', text: 'Hallo', voice: null })

    synthesis.spoken[0].onstart()
    synthesis.spoken[0].onend({})

    await expect(playback.finished).resolves.toEqual({ status: 'completed' })
    expect(onStart).toHaveBeenCalledOnce()
  })

  it('uses a discovered voice even when only one attempt is requested', async () => {
    vi.useFakeTimers()
    const anna = { lang: 'de-DE', name: 'Anna' }
    const synthesis = createSynthesis([anna])
    const player = createSpeechPlayer(createHostWindow(synthesis))
    const playback = player.play('Hallo', 'de-DE', {}, { maxAttempts: 1, voiceWaitMs: 0 })

    await flushPromises()
    expect(synthesis.spoken[0].voice).toBe(anna)
    synthesis.spoken[0].onstart()
    synthesis.spoken[0].onend({})
    await expect(playback.finished).resolves.toEqual({ status: 'completed' })
  })

  it('retries another voice before reporting a final failure', async () => {
    vi.useFakeTimers()
    const anna = { lang: 'de-DE', name: 'Anna' }
    const sandy = { lang: 'de-DE', name: 'Sandy' }
    const synthesis = createSynthesis([sandy, anna])
    const player = createSpeechPlayer(createHostWindow(synthesis))
    const onError = vi.fn()
    const onRetry = vi.fn()
    const playback = player.play('Hallo', 'de-DE', { onError, onRetry }, {
      maxAttempts: 3,
      startTimeoutMs: 1000,
      voiceWaitMs: 0,
    })

    await flushPromises()
    expect(synthesis.spoken[0].voice).toBe(anna)
    synthesis.spoken[0].onerror({ error: 'synthesis-failed' })
    await vi.advanceTimersByTimeAsync(150)

    expect(synthesis.spoken[1].voice).toBe(sandy)
    synthesis.spoken[1].onstart()
    synthesis.spoken[1].onend({})

    await expect(playback.finished).resolves.toEqual({ status: 'completed' })
    expect(onRetry).toHaveBeenCalledOnce()
    expect(onError).not.toHaveBeenCalled()
  })

  it('reserves the final retry for browser-selected speech when listed voices fail', async () => {
    vi.useFakeTimers()
    const anna = { lang: 'de-DE', name: 'Anna' }
    const markus = { lang: 'de-DE', name: 'Markus' }
    const viktor = { lang: 'de-DE', name: 'Viktor' }
    const synthesis = createSynthesis([anna, markus, viktor])
    const player = createSpeechPlayer(createHostWindow(synthesis))
    const playback = player.play('Hallo', 'de-DE', {}, {
      maxAttempts: 3,
      startTimeoutMs: 1000,
      voiceWaitMs: 0,
    })

    await flushPromises()
    expect(synthesis.spoken[0].voice).toBe(anna)
    synthesis.spoken[0].onerror({ error: 'synthesis-failed' })
    await vi.advanceTimersByTimeAsync(150)
    expect(synthesis.spoken[1].voice).toBe(markus)
    synthesis.spoken[1].onerror({ error: 'synthesis-failed' })
    await vi.advanceTimersByTimeAsync(400)

    expect(synthesis.spoken[2].voice).toBeNull()
    synthesis.spoken[2].onstart()
    synthesis.spoken[2].onend({})
    await expect(playback.finished).resolves.toEqual({ status: 'completed' })
  })

  it('uses a matching voice that arrives after the initial wait timed out', async () => {
    vi.useFakeTimers()
    const synthesis = createSynthesis([])
    const anna = { lang: 'de-DE', name: 'Anna' }
    const player = createSpeechPlayer(createHostWindow(synthesis))
    const playback = player.play('Hallo', 'de-DE', {}, {
      maxAttempts: 2,
      startTimeoutMs: 1000,
      voiceWaitMs: 100,
    })

    await vi.advanceTimersByTimeAsync(100)
    expect(synthesis.spoken[0].voice).toBeNull()
    synthesis.voices = [anna]
    synthesis.spoken[0].onerror({ error: 'language-unavailable' })
    await vi.advanceTimersByTimeAsync(150)

    expect(synthesis.spoken[1].voice).toBe(anna)
    synthesis.spoken[1].onstart()
    synthesis.spoken[1].onend({})
    await expect(playback.finished).resolves.toEqual({ status: 'completed' })
  })

  it('does not treat a superseded utterance interruption as a UI failure', async () => {
    vi.useFakeTimers()
    const synthesis = createSynthesis([{ lang: 'de-DE', name: 'Anna' }])
    const player = createSpeechPlayer(createHostWindow(synthesis))
    const firstError = vi.fn()
    const first = player.play('eins', 'de-DE', { onError: firstError }, { voiceWaitMs: 0 })

    await flushPromises()
    const second = player.play('zwei', 'de-DE', {}, { voiceWaitMs: 0 })
    await flushPromises()

    expect(synthesis.cancel).toHaveBeenCalledOnce()
    expect(firstError).not.toHaveBeenCalled()
    await expect(first.finished).resolves.toEqual({ status: 'cancelled' })

    first.cancel()
    expect(synthesis.cancel).toHaveBeenCalledOnce()

    const secondUtterance = synthesis.spoken.at(-1)
    secondUtterance.onstart()
    secondUtterance.onend({})
    await expect(second.finished).resolves.toEqual({ status: 'completed' })
  })

  it('settles a cancelled playback even when the browser emits no cancel event', async () => {
    vi.useFakeTimers()
    const synthesis = createSynthesis([{ lang: 'de-DE', name: 'Anna' }], { emitCancelError: false })
    const player = createSpeechPlayer(createHostWindow(synthesis))
    const playback = player.play('eins', 'de-DE', {}, { voiceWaitMs: 0 })

    await flushPromises()
    playback.cancel()

    await expect(playback.finished).resolves.toEqual({ status: 'cancelled' })
  })

  it('ignores late start and end events from a timed-out attempt', async () => {
    vi.useFakeTimers()
    const synthesis = createSynthesis([{ lang: 'de-DE', name: 'Anna' }], { emitCancelError: false })
    const player = createSpeechPlayer(createHostWindow(synthesis))
    const onEnd = vi.fn()
    const onStart = vi.fn()
    const playback = player.play('eins', 'de-DE', { onEnd, onStart }, {
      maxAttempts: 2,
      startTimeoutMs: 100,
      voiceWaitMs: 0,
    })

    await flushPromises()
    const timedOutUtterance = synthesis.spoken[0]
    await vi.advanceTimersByTimeAsync(100)
    timedOutUtterance.onstart()
    timedOutUtterance.onend({})

    expect(onStart).not.toHaveBeenCalled()
    expect(onEnd).not.toHaveBeenCalled()
    playback.cancel()
    await expect(playback.finished).resolves.toEqual({ status: 'cancelled' })
  })

  it('reports one final error only after all attempts fail', async () => {
    vi.useFakeTimers()
    const synthesis = createSynthesis([{ lang: 'de-DE', name: 'Anna' }])
    const player = createSpeechPlayer(createHostWindow(synthesis))
    const onError = vi.fn()
    const playback = player.play('Hallo', 'de-DE', { onError }, {
      maxAttempts: 3,
      startTimeoutMs: 1000,
      voiceWaitMs: 0,
    })

    await flushPromises()
    synthesis.spoken[0].onerror({ error: 'synthesis-failed' })
    await vi.advanceTimersByTimeAsync(150)
    synthesis.spoken[1].onerror({ error: 'voice-unavailable' })
    await vi.advanceTimersByTimeAsync(400)
    synthesis.spoken[2].onerror({ error: 'synthesis-unavailable' })

    await expect(playback.finished).resolves.toMatchObject({ status: 'failed' })
    expect(onError).toHaveBeenCalledOnce()
  })

  it('isolates consumer callback errors from the playback state machine', async () => {
    vi.useFakeTimers()
    const synthesis = createSynthesis([{ lang: 'de-DE', name: 'Anna' }])
    const player = createSpeechPlayer(createHostWindow(synthesis))
    const completed = player.play('eins', 'de-DE', {
      onEnd: () => { throw new Error('consumer end failure') },
      onStart: () => { throw new Error('consumer start failure') },
    }, { voiceWaitMs: 0 })

    await flushPromises()
    synthesis.spoken[0].onstart()
    synthesis.spoken[0].onend({})
    await expect(completed.finished).resolves.toEqual({ status: 'completed' })

    const failed = player.play('zwei', 'de-DE', {
      onError: () => { throw new Error('consumer error failure') },
    }, { maxAttempts: 1, voiceWaitMs: 0 })
    await flushPromises()
    synthesis.spoken[1].onerror({ error: 'synthesis-unavailable' })
    await expect(failed.finished).resolves.toMatchObject({ status: 'failed' })
  })
})
