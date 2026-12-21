import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRoundFeedback } from './useRoundFeedback.js'
import { gameSoundDuration, playGameSound } from '../services/gameSounds.js'

vi.mock('../services/gameSounds.js', async importOriginal => ({
  ...await importOriginal(),
  playGameSound: vi.fn(() => true),
}))

const tick = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const turn = { correct: true, minMs: 600, text: 'das Brot', langCode: 'de-DE' }

describe('round feedback', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
  })
  afterEach(() => vi.useRealTimers())

  it('starts the seal with recovered audio and finishes the mechanism before pronunciation', async () => {
    const { promise, resolve } = Promise.withResolvers()
    playGameSound.mockReturnValueOnce(promise)
    const { result } = renderHook(useRoundFeedback)
    const onCueStart = vi.fn()
    const advance = vi.fn()
    const speakFn = vi.fn()
    act(() => result.current.answer({ ...turn, sound: 'queueReview', onCueStart, speakFn }, advance))
    await tick(55)
    expect(onCueStart).not.toHaveBeenCalled()
    resolve(true)
    await tick(gameSoundDuration('queueReview') - 1)
    expect(onCueStart).toHaveBeenCalledOnce()
    expect(speakFn).not.toHaveBeenCalled()
    expect(advance).not.toHaveBeenCalled()
    await tick(1)
    expect(speakFn).toHaveBeenCalledOnce()
    expect(advance).toHaveBeenCalledOnce()
  })

  it.each([
    [true, 'correct', 120, 600],
    [false, 'wrong', 150, 1500],
  ])('plays the %s cue before speech, with the delay included in the minimum', async (correct, cue, delay, minMs) => {
    const { result } = renderHook(useRoundFeedback)
    const advance = vi.fn()
    const speakFn = vi.fn(() => ({ finished: Promise.resolve() }))
    act(() => {
      expect(result.current.answer({ ...turn, correct, minMs, speakFn }, advance)).toBe(true)
      expect(result.current.answer(turn, advance)).toBe(false)
    })
    expect(playGameSound).toHaveBeenCalledExactlyOnceWith(cue, Number(correct))
    await tick(delay - 1)
    expect(speakFn).not.toHaveBeenCalled()
    await tick(1)
    expect(speakFn).toHaveBeenCalledExactlyOnceWith(turn.text, turn.langCode)
    await tick(minMs - delay - 1)
    expect(advance).not.toHaveBeenCalled()
    await tick(1)
    expect(advance).toHaveBeenCalledOnce()
  })

  it('finishes the prompt before a timeout cue, then waits for the full correction', async () => {
    const { result } = renderHook(useRoundFeedback)
    const { promise, resolve } = Promise.withResolvers()
    const advance = vi.fn()
    act(() => {
      result.current.answer({ correct: false, timeout: true, minMs: 1500, playback: { finished: promise } }, advance)
    })
    await tick(1340)
    expect(playGameSound).not.toHaveBeenCalled()
    resolve()
    await tick(229)
    expect(playGameSound).toHaveBeenCalledExactlyOnceWith('timeout', 0)
    expect(advance).not.toHaveBeenCalled()
    await tick(1)
    expect(advance).toHaveBeenCalledOnce()
  })

  it('skips the cue delay on mute and recovers if the speech engine never signals an end', async () => {
    playGameSound.mockReturnValueOnce(false)
    const { result } = renderHook(useRoundFeedback)
    const { promise, resolve } = Promise.withResolvers()
    const cancel = vi.fn()
    const speakFn = vi.fn(() => ({ cancel, finished: promise }))
    const advance = vi.fn()
    act(() => { result.current.answer({ ...turn, speakFn }, advance) })
    expect(speakFn).toHaveBeenCalledOnce()
    await tick(5999)
    expect(advance).not.toHaveBeenCalled()
    await tick(1)
    expect(cancel).toHaveBeenCalledOnce()
    expect(advance).toHaveBeenCalledOnce()
    resolve()
    await tick(1000)
    expect(advance).toHaveBeenCalledOnce()
  })

  it('does not start delayed speech after exit or advance on a cancelled turn', async () => {
    const { result, unmount } = renderHook(useRoundFeedback)
    const advance = vi.fn()
    const speakFn = vi.fn()
    act(() => { result.current.answer({ ...turn, speakFn }, advance) })
    unmount()
    await tick(1000)
    expect(speakFn).not.toHaveBeenCalled()
    expect(advance).not.toHaveBeenCalled()
  })

  it('lets a recovering sound finish before speech without adding time to the turn', async () => {
    const { promise, resolve } = Promise.withResolvers()
    playGameSound.mockReturnValueOnce(promise)
    const { result } = renderHook(useRoundFeedback)
    const advance = vi.fn()
    const speakFn = vi.fn()
    act(() => { result.current.answer({ ...turn, speakFn }, advance) })
    await tick(40)
    resolve(true)
    await tick(119)
    expect(speakFn).not.toHaveBeenCalled()
    await tick(1)
    expect(speakFn).toHaveBeenCalledOnce()
    await tick(440)
    expect(advance).toHaveBeenCalledOnce()
  })

  it('ignores a pending audio recovery after navigating away', async () => {
    const { promise, resolve } = Promise.withResolvers()
    playGameSound.mockReturnValueOnce(promise)
    const { result, unmount } = renderHook(useRoundFeedback)
    const advance = vi.fn()
    const speakFn = vi.fn()
    act(() => { result.current.answer({ ...turn, speakFn }, advance) })
    unmount()
    resolve(false)
    await tick(1000)
    expect(speakFn).not.toHaveBeenCalled()
    expect(advance).not.toHaveBeenCalled()
  })

  it('keeps combo local to the round and plays a single distinct finish cue', async () => {
    const { result } = renderHook(useRoundFeedback)
    const advance = vi.fn()
    const hit = async correct => {
      act(() => { result.current.answer({ correct, minMs: 400 }, advance) })
      await tick(400)
    }
    await hit(true)
    await hit(true)
    expect(playGameSound).toHaveBeenLastCalledWith('correct', 2)
    result.current.finish()
    expect(playGameSound).toHaveBeenLastCalledWith('perfect')
    act(() => result.current.reset())
    await hit(false)
    await hit(true)
    expect(result.current).toMatchObject({ bestCombo: 1, total: 2, combo: 1, perfect: false })
    result.current.finish()
    expect(playGameSound).toHaveBeenLastCalledWith('complete')
  })
})
