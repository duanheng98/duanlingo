import { fireEvent, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStudyTimer } from './useStudyTimer.js'

describe('useStudyTimer', () => {
  let hidden

  beforeEach(() => {
    vi.useFakeTimers()
    hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('drains only new time, across renders and independent of clock changes', () => {
    const { result, rerender } = renderHook(() => useStudyTimer(true))
    vi.advanceTimersByTime(600)
    rerender()
    vi.setSystemTime(Date.now() + 3_600_000)
    vi.advanceTimersByTime(450)
    expect(result.current()).toBe(1050)
    expect(result.current()).toBe(0)
    vi.advanceTimersByTime(700)
    expect(result.current()).toBe(700)
  })

  it('excludes hidden periods, even if a timeout answers while the app is hidden', () => {
    hidden.mockReturnValue(true)
    const change = value => {
      hidden.mockReturnValue(value)
      fireEvent(document, new Event('visibilitychange'))
    }
    const { result } = renderHook(() => useStudyTimer(true))
    vi.advanceTimersByTime(1000)
    change(false)
    vi.advanceTimersByTime(2000)
    change(true)
    vi.advanceTimersByTime(3000)
    change(true)
    vi.advanceTimersByTime(4000)
    expect(result.current()).toBe(2000)
    vi.advanceTimersByTime(5000)
    change(false)
    vi.advanceTimersByTime(6000)
    change(true)
    vi.advanceTimersByTime(7000)
    change(false)
    vi.advanceTimersByTime(8000)
    expect(result.current()).toBe(14000)
  })

  it('caps idle time and only extends the deadline on real interactions', () => {
    const { result } = renderHook(() => useStudyTimer(true))
    vi.advanceTimersByTime(90_000)
    expect(result.current()).toBe(60_000)
    vi.advanceTimersByTime(5000)
    expect(result.current()).toBe(0)
    fireEvent.touchStart(document)
    vi.advanceTimersByTime(45_000)
    fireEvent.keyDown(document)
    vi.advanceTimersByTime(45_000)
    fireEvent.pointerDown(document)
    vi.advanceTimersByTime(45_000)
    expect(result.current()).toBe(135_000)
  })

  it('starts fresh after activation and stops at session end or unmount', () => {
    const { result, rerender, unmount } = renderHook(active => useStudyTimer(active), { initialProps: false })
    const take = result.current
    vi.advanceTimersByTime(1000)
    expect(take()).toBe(0)
    rerender(true)
    vi.advanceTimersByTime(2000)
    rerender(false)
    vi.advanceTimersByTime(3000)
    expect(take()).toBe(0)
    rerender(true)
    vi.advanceTimersByTime(4000)
    expect(take()).toBe(4000)
    unmount()
    vi.advanceTimersByTime(5000)
    expect(take()).toBe(0)
  })
})
