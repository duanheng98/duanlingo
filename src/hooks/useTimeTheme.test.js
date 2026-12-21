import { fireEvent, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTimeTheme } from './useTimeTheme.js'

const local = (hour, minute = 0, second = 0) => new Date(2026, 11, 21, hour, minute, second)

describe('useTimeTheme', () => {
  let meta
  let hidden

  beforeEach(() => {
    vi.useFakeTimers()
    hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    meta = document.createElement('meta')
    meta.name = 'theme-color'
    meta.content = '#091424'
    document.head.append(meta)
  })

  afterEach(() => {
    meta.remove()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it.each([
    [6, 'night', 'day', '#fbf0da'],
    [18, 'day', 'night', '#091424'],
  ])('switches at %i:00 local time with no rerender', (hour, before, after, color) => {
    vi.setSystemTime(local(hour - 1, 59, 59))
    const render = vi.fn(useTimeTheme)
    renderHook(render)
    vi.advanceTimersByTime(999)
    expect(document.documentElement.dataset.theme).toBe(before)
    vi.advanceTimersByTime(1)
    expect(document.documentElement.dataset.theme).toBe(after)
    expect(meta.content).toBe(color)
    expect(render).toHaveBeenCalledOnce()
  })

  it('resyncs on wake and on clock changes, keeping only one active timer', () => {
    vi.setSystemTime(local(10))
    const { unmount } = renderHook(useTimeTheme)
    hidden.mockReturnValue(true)
    fireEvent(document, new Event('visibilitychange'))
    expect(vi.getTimerCount()).toBe(0)
    vi.setSystemTime(local(23))
    hidden.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    expect(document.documentElement.dataset.theme).toBe('night')
    vi.setSystemTime(local(7))
    fireEvent(window, new Event('pageshow'))
    expect(document.documentElement.dataset.theme).toBe('day')
    vi.setSystemTime(local(4))
    fireEvent.focus(window)
    expect(document.documentElement.dataset.theme).toBe('night')
    vi.setSystemTime(local(12))
    vi.advanceTimersByTime(15 * 60_000)
    expect(document.documentElement.dataset.theme).toBe('day')
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    fireEvent.focus(window)
    expect(document.documentElement.dataset.theme).toBeUndefined()
    expect(meta.content).toBe('#091424')
    expect(vi.getTimerCount()).toBe(0)
  })
})
