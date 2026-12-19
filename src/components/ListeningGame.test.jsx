import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ListeningGame } from './ListeningGame.jsx'

const card = { id: 1, german: 'der Hund', english: 'Dog' }
const options = [
  card,
  { id: 2, german: 'die Katze', english: 'Cat' },
]

const createAudioPlayer = () => {
  const requests = []
  const audioPlayer = vi.fn((text, language, callbacks) => {
    const playback = { callbacks, cancel: vi.fn(), language, text }
    requests.push(playback)
    return playback
  })
  return { audioPlayer, requests }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('ListeningGame', () => {
  it('lets a tap replace a stalled first prompt without starting the timer on a stale callback', () => {
    vi.useFakeTimers()
    const { audioPlayer, requests } = createAudioPlayer()
    const onAnswer = vi.fn()
    render(<ListeningGame card={card} options={options} onAnswer={onAnswer} audioPlayer={audioPlayer} langCode="de-DE" />)
    fireEvent.click(screen.getByRole('button', { name: 'Replay pronunciation' }))
    expect(requests[0].cancel).toHaveBeenCalledOnce()
    expect(audioPlayer.mock.lastCall[3]).toMatchObject({ voiceWaitMs: 0 })
    act(() => requests[0].callbacks.onStart())
    act(() => vi.advanceTimersByTime(5000))
    expect(onAnswer).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Dog' })).toBeDisabled()
    act(() => requests[1].callbacks.onStart())
    expect(screen.getByRole('button', { name: 'Dog' })).toBeEnabled()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '4')
  })

  it('starts a four-second timer only after pronunciation starts', () => {
    vi.useFakeTimers()
    const { audioPlayer, requests } = createAudioPlayer()
    const onAnswer = vi.fn()
    render(
      <ListeningGame
        card={card}
        options={options}
        onAnswer={onAnswer}
        feedbackState={null}
        selectedOption={null}
        langCode="de-DE"
        audioPlayer={audioPlayer}
      />,
    )

    act(() => vi.advanceTimersByTime(5000))
    expect(onAnswer).not.toHaveBeenCalled()

    act(() => requests[0].callbacks.onStart())
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '4')
    act(() => vi.advanceTimersByTime(3999))
    expect(onAnswer).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onAnswer).toHaveBeenCalledOnce()
    expect(onAnswer).toHaveBeenCalledWith(null, false, requests.at(-1))
  })

  it('does not restart the timer when the parent supplies a new callback', () => {
    vi.useFakeTimers()
    const { audioPlayer, requests } = createAudioPlayer()
    const firstOnAnswer = vi.fn()
    const latestOnAnswer = vi.fn()
    const view = render(
      <ListeningGame
        card={card}
        options={options}
        onAnswer={firstOnAnswer}
        feedbackState={null}
        selectedOption={null}
        langCode="de-DE"
        audioPlayer={audioPlayer}
      />,
    )

    act(() => requests[0].callbacks.onStart())
    act(() => vi.advanceTimersByTime(2000))
    view.rerender(
      <ListeningGame
        card={card}
        options={options}
        onAnswer={latestOnAnswer}
        feedbackState={null}
        selectedOption={null}
        langCode="de-DE"
        audioPlayer={audioPlayer}
      />,
    )
    act(() => vi.advanceTimersByTime(1999))
    expect(firstOnAnswer).not.toHaveBeenCalled()
    expect(latestOnAnswer).not.toHaveBeenCalled()

    act(() => vi.advanceTimersByTime(1))
    expect(firstOnAnswer).not.toHaveBeenCalled()
    expect(latestOnAnswer).toHaveBeenCalledWith(null, false, requests.at(-1))
  })

  it('keeps the original deadline when pronunciation is replayed', () => {
    vi.useFakeTimers()
    const { audioPlayer, requests } = createAudioPlayer()
    const onAnswer = vi.fn()
    render(
      <ListeningGame
        card={card}
        options={options}
        onAnswer={onAnswer}
        feedbackState={null}
        selectedOption={null}
        langCode="de-DE"
        audioPlayer={audioPlayer}
      />,
    )

    act(() => requests[0].callbacks.onStart())
    act(() => vi.advanceTimersByTime(2000))
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2')

    fireEvent.click(screen.getByRole('button', { name: /replay pronunciation/i }))
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2')
    expect(screen.getByRole('button', { name: 'Dog' })).toBeEnabled()
    act(() => requests[1].callbacks.onStart())

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2')
    act(() => vi.advanceTimersByTime(1999))
    expect(onAnswer).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onAnswer).toHaveBeenCalledWith(null, false, requests.at(-1))
  })

  it('never reveals the target text when every audio attempt fails', () => {
    vi.useFakeTimers()
    const { audioPlayer, requests } = createAudioPlayer()
    const onAnswer = vi.fn()
    render(
      <ListeningGame
        card={card}
        options={options}
        onAnswer={onAnswer}
        feedbackState={null}
        selectedOption={null}
        langCode="de-DE"
        audioPlayer={audioPlayer}
      />,
    )

    act(() => requests[0].callbacks.onError({ error: 'synthesis-unavailable' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Audio didn’t play.')
    expect(screen.queryByText(card.german)).not.toBeInTheDocument()
    expect(screen.queryByText(/text alternative/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dog' })).toBeDisabled()
    act(() => vi.advanceTimersByTime(5000))
    expect(onAnswer).not.toHaveBeenCalled()
  })

  it('stops a running timer on audio failure and gives a retry a fresh four seconds', () => {
    vi.useFakeTimers()
    const { audioPlayer, requests } = createAudioPlayer()
    const onAnswer = vi.fn()
    render(
      <ListeningGame
        card={card}
        options={options}
        onAnswer={onAnswer}
        feedbackState={null}
        selectedOption={null}
        langCode="de-DE"
        audioPlayer={audioPlayer}
      />,
    )

    act(() => requests[0].callbacks.onStart())
    act(() => vi.advanceTimersByTime(2000))
    act(() => requests[0].callbacks.onError({ error: 'synthesis-failed' }))
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.queryByText(card.german)).not.toBeInTheDocument()
    act(() => vi.advanceTimersByTime(5000))
    expect(onAnswer).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /retry audio/i }))
    act(() => requests[1].callbacks.onStart())
    act(() => vi.advanceTimersByTime(3999))
    expect(onAnswer).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onAnswer).toHaveBeenCalledWith(null, false, requests.at(-1))
  })

  it('retries audio without an obsolete request changing the new state', () => {
    const { audioPlayer, requests } = createAudioPlayer()
    render(
      <ListeningGame
        card={card}
        options={options}
        onAnswer={vi.fn()}
        feedbackState={null}
        selectedOption={null}
        langCode="de-DE"
        audioPlayer={audioPlayer}
      />,
    )

    act(() => requests[0].callbacks.onError({ error: 'synthesis-unavailable' }))
    fireEvent.click(screen.getByRole('button', { name: /retry audio/i }))

    expect(requests[0].cancel).toHaveBeenCalledOnce()
    act(() => requests[0].callbacks.onError({ error: 'interrupted' }))
    expect(screen.getByRole('status')).toHaveTextContent('Loading pronunciation')

    act(() => requests[1].callbacks.onStart())
    expect(screen.getByRole('button', { name: 'Dog' })).toBeEnabled()
  })
})
