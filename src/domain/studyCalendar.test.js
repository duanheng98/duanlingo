import { describe, expect, it } from 'vitest'
import { STATUS } from './reviewSchedule.js'
import { dayKey, dayRange, reviewForecast, shiftDay, studyStreaks } from './studyCalendar.js'

describe('local study days', () => {
  it('uses the local date on both sides of midnight', () => {
    const midnight = new Date(2026, 0, 3)
    expect(dayKey(midnight)).toBe('2026-01-03')
    expect(dayKey(midnight.getTime() - 1)).toBe('2026-01-02')
  })

  it('includes the last day and moves across leap days, year boundaries and clock changes', () => {
    expect(dayRange('2024-03-01', 3)).toEqual(['2024-02-28', '2024-02-29', '2024-03-01'])
    expect(shiftDay('2026-01-01', -1)).toBe('2025-12-31')
    expect(shiftDay('2026-03-30', -1)).toBe('2026-03-29')
    expect(shiftDay('2026-10-25', 1)).toBe('2026-10-26')
    expect(dayRange('2026-10-25', 0)).toEqual([])
  })
})

describe('study streaks', () => {
  const days = {
    '2026-01-04': {},
    '2025-12-31': {},
    '2026-01-01': {},
    '2026-01-03': {},
    '2025-12-30': {},
    '2026-01-07': {},
  }

  it('counts each calendar day once, ignores future records and carries a streak across months', () => {
    expect(studyStreaks(days, '2026-01-01')).toEqual({ current: 3, longest: 3, thisMonth: 1 })
    expect(studyStreaks(days, '2026-01-04')).toEqual({ current: 2, longest: 3, thisMonth: 3 })
  })

  it('allows the whole day to continue a streak, then resets only the current count', () => {
    expect(studyStreaks(days, '2026-01-05')).toEqual({ current: 2, longest: 3, thisMonth: 3 })
    expect(studyStreaks(days, '2026-01-06')).toEqual({ current: 0, longest: 3, thisMonth: 3 })
    expect(studyStreaks({}, '2026-01-06')).toEqual({ current: 0, longest: 0, thisMonth: 0 })
  })
})

describe('review forecast', () => {
  const now = new Date(2026, 11, 29, 12).getTime()
  const review = { status: STATUS.REVIEW, lastReviewed: now }

  it('groups actual scheduled times into the next seven local dates, leaving gaps at zero', () => {
    const words = [
      { ...review, lastReviewed: new Date(2026, 11, 29).getTime() },
      { status: STATUS.REVIEW, lastInteraction: now },
      { ...review, successStreak: 2 },
      { status: STATUS.MASTERED, lastReviewed: now },
      { status: STATUS.MASTERED, successStreak: 4, lastReviewed: now - 86_400_000 },
      { status: STATUS.MASTERED, successStreak: 4, lastReviewed: now },
    ]
    expect(reviewForecast(words, now)).toEqual([
      { date: '2026-12-30', count: 2 },
      { date: '2026-12-31', count: 0 },
      { date: '2027-01-01', count: 1 },
      { date: '2027-01-02', count: 0 },
      { date: '2027-01-03', count: 1 },
      { date: '2027-01-04', count: 0 },
      { date: '2027-01-05', count: 1 },
    ])
  })

  it('excludes today, overdue cards, unscheduled cards and cards awaiting defense', () => {
    const days = reviewForecast([
      { ...review, lastReviewed: new Date(2026, 11, 28, 23).getTime() },
      { ...review, lastReviewed: now - 2 * 86_400_000 },
      { ...review, status: STATUS.LEARNING },
      { ...review, status: STATUS.DRIFTING },
      { ...review, isDeleted: true },
      { ...review, isNigate: true },
      { ...review, pendingDefense: 'review' },
    ], now)
    expect(days.map(entry => entry.count)).toEqual([0, 0, 0, 0, 0, 0, 0])
  })
})
