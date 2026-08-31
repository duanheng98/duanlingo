import { describe, expect, it, vi } from 'vitest'
import { createClozePromptPlayer } from './clozeAudio.js'

const createDeferred = () => {
  let resolve
  const promise = new Promise(next => {
    resolve = next
  })
  return { promise, resolve }
}

const createPlayback = deferred => ({
  cancel: vi.fn(),
  finished: deferred.promise,
})

const flushMicrotasks = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

describe('createClozePromptPlayer', () => {
  it('plays speech and tone parts in order and skips the voice wait after the first speech segment', async () => {
    const firstSpeech = createDeferred()
    const tone = createDeferred()
    const secondSpeech = createDeferred()
    const events = []
    const speechPlayer = vi.fn((text) => {
      events.push(`speech:${text}`)
      return createPlayback(speechPlayer.mock.calls.length === 1 ? firstSpeech : secondSpeech)
    })
    const tonePlayer = vi.fn(() => {
      events.push('tone')
      return createPlayback(tone)
    })
    const onEnd = vi.fn()
    const playPrompt = createClozePromptPlayer({ speechPlayer, tonePlayer })

    const playback = playPrompt([
      { type: 'speech', text: 'Der ' },
      { type: 'tone' },
      { type: 'speech', text: ' bellt.' },
    ], 'de-DE', { onEnd }, { rate: 0.85, voiceWaitMs: 1200 })

    expect(events).toEqual(['speech:Der'])
    expect(tonePlayer).not.toHaveBeenCalled()
    expect(speechPlayer.mock.calls[0][3]).toEqual({ rate: 0.85, voiceWaitMs: 1200 })

    firstSpeech.resolve({ status: 'completed' })
    await flushMicrotasks()
    expect(events).toEqual(['speech:Der', 'tone'])
    expect(speechPlayer).toHaveBeenCalledTimes(1)

    tone.resolve({ status: 'completed' })
    await flushMicrotasks()
    expect(events).toEqual(['speech:Der', 'tone', 'speech:bellt.'])
    expect(speechPlayer.mock.calls[1][3]).toEqual({ rate: 0.85, voiceWaitMs: 0 })
    expect(onEnd).not.toHaveBeenCalled()

    secondSpeech.resolve({ status: 'completed' })

    await expect(playback.finished).resolves.toEqual({ status: 'completed' })
    expect(onEnd).toHaveBeenCalledOnce()
  })

  it('cancels the active part and never starts the remaining parts', async () => {
    const firstSpeech = createDeferred()
    const tone = createDeferred()
    const speechPlayback = createPlayback(firstSpeech)
    const tonePlayback = createPlayback(tone)
    const speechPlayer = vi.fn(() => speechPlayback)
    const tonePlayer = vi.fn(() => tonePlayback)
    const playPrompt = createClozePromptPlayer({ speechPlayer, tonePlayer })

    const playback = playPrompt([
      { type: 'speech', text: 'Der' },
      { type: 'tone' },
      { type: 'speech', text: 'bellt.' },
    ])

    firstSpeech.resolve({ status: 'completed' })
    await flushMicrotasks()
    expect(tonePlayer).toHaveBeenCalledOnce()

    playback.cancel()

    expect(tonePlayback.cancel).toHaveBeenCalledOnce()
    await expect(playback.finished).resolves.toEqual({ status: 'cancelled' })

    tone.resolve({ status: 'completed' })
    await flushMicrotasks()
    expect(speechPlayer).toHaveBeenCalledTimes(1)
  })
})
