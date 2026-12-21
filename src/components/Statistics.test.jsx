import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordDefenseResult, recordStudyAnswer } from '../domain/studyStatistics.js'
import { STATUS } from '../domain/reviewSchedule.js'
import { ProgressCard, Statistics } from './Statistics.jsx'

const today = '2027-01-03'
const deck = { title: 'Viajes', language: 'Spanish', words: [] }
const answer = { date: today, mode: 'learning', task: 'select', correct: true, elapsedMs: 2000, combo: 1 }
const complete = (stats, date, mode = 'learning') => {
  const word = { id: date }
  return recordStudyAnswer(stats, word, { ...word, pendingDefense: mode }, { ...answer, date, mode })
}
const history = () => {
  const stats = ['2026-11-15', '2026-12-10', '2026-12-31', '2027-01-02'].reduce(
    (prior, date) => complete(prior, date), undefined
  )
  return complete(stats, today, 'review')
}
const button = name => screen.getByRole('button', { name })
const region = name => screen.getByRole('region', { name })

describe('Statistics', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2027, 0, 3, 12))
  })
  afterEach(() => vi.useRealTimers())

  it('shows scheduled reviews without inventing past activity for an existing deck', () => {
    const word = { id: 1, status: STATUS.REVIEW, lastReviewed: Date.now(), lastInteraction: Date.now() }
    render(<Statistics deck={{ ...deck, words: [word] }} />)
    expect(region('Today’s progress')).toHaveTextContent('—Accuracy')
    expect(region('Activity calendar')).toHaveTextContent('No study recorded')
    expect(button('Previous month')).toBeDisabled()
    expect(button('Next month')).toBeDisabled()
    expect(within(region('Review forecast')).getByText('1')).toBeInTheDocument()
    fireEvent.click(button('Memory'))
    expect(screen.queryByText(/\d+%/)).not.toBeInTheDocument()
    fireEvent.click(button('Defense'))
    expect(screen.getByText('No misses recorded yet.')).toBeInTheDocument()
    expect(screen.queryByText(/\d+%/)).not.toBeInTheDocument()
  })

  it('compares periods and lets the slider inspect a single day in each range', () => {
    render(<Statistics deck={{ ...deck, statistics: history() }} />)
    const chart = region('Word trends')
    const slider = within(chart).getByRole('slider', { name: 'Inspect a day' })
    for (const [days, total, previous, index, label] of [
      [7, 3, 0, 3, 'Dec 31'],
      [30, 4, 1, 5, 'Dec 10'],
      [90, 5, 0, 40, 'Nov 15'],
    ]) {
      const range = button(days + ' days')
      fireEvent.click(range)
      expect(range).toHaveAttribute('aria-pressed', 'true')
      expect(chart).toHaveTextContent(`${total} words vs ${previous} in the previous ${days} days`)
      expect(slider).toHaveAttribute('aria-valuetext', 'Jan 3 · 0 new · 1 reviewed')
      fireEvent.change(slider, { target: { value: String(index) } })
      expect(slider).toHaveAttribute('aria-valuetext', label + ' · 1 new · 0 reviewed')
    }
  })

  it('navigates months across a year boundary and inspects dates without changing today', () => {
    render(<Statistics deck={{ ...deck, statistics: history() }} />)
    expect(button('January 4, 2027')).toBeDisabled()
    expect(button('January 3, 2027')).toHaveAttribute('aria-current', 'date')
    fireEvent.click(button('Previous month'))
    expect(button('December 31, 2026')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button('December 10, 2026'))
    expect(region('Daily progress')).toHaveTextContent('Dec 10, 2026')
    expect(region('Daily progress')).toHaveTextContent('1/1 correct')
    expect(region('Today’s progress')).toHaveTextContent('Jan 3, 2027')
    fireEvent.click(button('December 11, 2026'))
    expect(region('Activity calendar')).toHaveTextContent('No study recorded')
    fireEvent.click(button('Previous month'))
    expect(button('Previous month')).toBeDisabled()
    fireEvent.click(button('Next month'))
    fireEvent.click(button('Next month'))
    expect(button('January 3, 2027')).toHaveAttribute('aria-pressed', 'true')
  })

  it('compares Monday-based calendar weeks separately from the rolling seven days', () => {
    vi.setSystemTime(new Date(2027, 0, 4, 12))
    render(<Statistics deck={{ ...deck, statistics: complete(history(), '2027-01-04') }} />)
    expect(region('Activity calendar')).toHaveTextContent('This week 1 word')
    expect(region('Activity calendar')).toHaveTextContent('Last week 3 words')
    expect(region('Word trends')).toHaveTextContent('4 words vs 0 in the previous 7 days')
  })

  it('separates first tries from retries and shows missed words in the Defense section', () => {
    const word = { id: 1, german: 'el pan', english: 'bread', status: STATUS.DRIFTING }
    const review = { ...answer, mode: 'review', task: 'listening' }
    const retry = { ...word, reviewPlan: ['reverseSelect', 'listening', 'spelling'] }
    const first = recordStudyAnswer({}, word, retry, { ...review, correct: false, combo: 0 })
    const statistics = recordStudyAnswer(first, retry, { ...retry, reviewProgress: { listening: 1 } }, review)
    const played = recordDefenseResult({ ...deck, words: [word], statistics }, {
      date: today, mode: 'review', won: false, bestCombo: 3, elapsedMs: 4000,
      passedIds: [], misses: [{ id: word.id, count: 2 }],
    })
    const back = vi.fn()
    render(<Statistics deck={played} onBack={back} />)
    fireEvent.click(button('Memory'))
    expect(button('Memory')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Spanish → English')).toBeInTheDocument()
    expect(screen.getByText('1/2')).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()
    expect(screen.getByText('0/1')).toBeInTheDocument()
    expect(screen.getByText('0%')).toBeInTheDocument()
    fireEvent.click(button('Defense'))
    expect(screen.getByRole('listitem')).toHaveTextContent('el pan')
    expect(screen.getByRole('listitem')).toHaveTextContent('2 misses')
    fireEvent.click(button('Activity'))
    expect(region('Today’s progress')).toHaveTextContent('0/1 battles won')
    fireEvent.click(button('Back to dashboard'))
    expect(back).toHaveBeenCalledOnce()
  })

  it('refreshes the progress card at local midnight and after a suspended tab wakes', () => {
    vi.setSystemTime(new Date(2027, 0, 3, 23, 59, 59))
    const open = vi.fn()
    render(<ProgressCard stats={history()} onOpen={open} />)
    const card = button('View statistics')
    expect(card).toHaveTextContent('2 days')
    expect(card).toHaveTextContent('1Reviewed')
    act(() => vi.advanceTimersByTime(1000))
    expect(card).toHaveTextContent('0Reviewed')
    expect(card).toHaveTextContent('2 days')
    vi.setSystemTime(new Date(2027, 0, 5, 10))
    fireEvent.focus(window)
    expect(card).not.toHaveTextContent('2 days')
    fireEvent.click(card)
    expect(open).toHaveBeenCalledOnce()
  })
})
