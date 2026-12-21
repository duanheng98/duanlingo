import { useLayoutEffect } from 'react'

const colors = { day: '#fbf0da', night: '#091424' }
const checkInterval = 15 * 60_000

export const useTimeTheme = () => {
  useLayoutEffect(() => {
    const root = document.documentElement
    const meta = document.querySelector('meta[name="theme-color"]')
    const initialTheme = root.dataset.theme
    const initialColor = meta?.content
    let timer

    const sync = () => {
      window.clearTimeout(timer)
      const now = new Date()
      const hour = now.getHours()
      const theme = hour >= 6 && hour < 18 ? 'day' : 'night'
      if (root.dataset.theme !== theme) root.dataset.theme = theme
      if (meta && meta.content !== colors[theme]) meta.content = colors[theme]

      // Check on local quarter hours, including exactly 06:00 and 18:00.
      // A clock change during play is picked up even without a focus event.
      if (!document.hidden) {
        const localMs = now.getTime() - now.getTimezoneOffset() * 60_000
        timer = window.setTimeout(sync, checkInterval - localMs % checkInterval)
      }
    }

    sync()
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('focus', sync)
    window.addEventListener('pageshow', sync)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('focus', sync)
      window.removeEventListener('pageshow', sync)
      if (initialTheme === undefined) delete root.dataset.theme
      else root.dataset.theme = initialTheme
      if (meta) meta.content = initialColor
    }
  }, [])
}
