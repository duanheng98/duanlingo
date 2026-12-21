import { nextReviewTime } from './reviewSchedule.js'

export const dayKey = timestampOrDate => {
  const date = new Date(timestampOrDate)
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

// Local noon keeps the date stable across daylight-saving changes. Bare
// YYYY-MM-DD strings would be parsed at UTC midnight instead.
export const shiftDay = (key, delta) => {
  const date = new Date(`${key}T12:00:00`)
  date.setDate(date.getDate() + delta)
  return dayKey(date)
}

export const dayRange = (endKey, count) =>
  Array.from({ length: count }, (_, index) => shiftDay(endKey, index + 1 - count))

export const studyStreaks = (days = {}, todayKey) => {
  const month = todayKey.slice(0, 7)
  let previous
  let current = 0
  let longest = 0
  let thisMonth = 0
  for (const date of Object.keys(days).sort()) {
    if (date > todayKey) break
    current = previous && shiftDay(previous, 1) === date ? current + 1 : 1
    longest = Math.max(longest, current)
    if (date.slice(0, 7) === month) thisMonth++
    previous = date
  }
  // Give the learner all of today to extend yesterday's streak.
  if (previous !== todayKey && previous !== shiftDay(todayKey, -1)) current = 0
  return { current, longest, thisMonth }
}

export const reviewForecast = (words, now) => {
  const end = shiftDay(dayKey(now), 7)
  const dates = new Map(dayRange(end, 7).map(date => [date, { date, count: 0 }]))
  for (const word of words) {
    const due = nextReviewTime(word)
    if (!Number.isFinite(due)) continue
    const entry = dates.get(dayKey(due))
    if (entry) entry.count++
  }
  return [...dates.values()]
}
