import { useCallback, useEffect, useRef } from 'react'

const IDLE_MS = 60_000
const EVENTS = ['visibilitychange', 'pointerdown', 'touchstart', 'keydown', 'input']

// Drain time into the same save as each answer. No background timer or writes.
export const useStudyTimer = active => {
  const takeElapsed = useRef(null)

  useEffect(() => {
    if (!active) return

    let last = performance.now()
    let deadline = document.hidden ? last : last + IDLE_MS
    let elapsed = 0

    const collect = () => {
      const now = performance.now()
      elapsed += Math.max(0, Math.min(now, deadline) - last)
      last = now
    }

    const onActivity = () => {
      collect()
      deadline = document.hidden ? last : last + IDLE_MS
    }

    takeElapsed.current = () => {
      // An automatic timeout can submit an answer without any user activity.
      collect()
      const ms = Math.round(elapsed)
      elapsed = 0
      return ms
    }

    for (const event of EVENTS) {
      document.addEventListener(event, onActivity, { capture: true, passive: true })
    }
    return () => {
      takeElapsed.current = null
      for (const event of EVENTS) document.removeEventListener(event, onActivity, true)
    }
  }, [active])

  return useCallback(() => takeElapsed.current?.() ?? 0, [])
}
