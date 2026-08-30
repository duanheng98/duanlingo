import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ListeningClozeGame } from './ListeningClozeGame.jsx'

const cards = [
  {
    id: 1,
    german: 'der Hund',
    english: 'Dog',
    article: 'der',
    partOfSpeech: 'noun',
    example: 'Der Hund bellt.',
    familiarity: 1,
  },
  {
    id: 2,
    german: 'die Katze',
    english: 'Cat',
    article: 'die',
    partOfSpeech: 'noun',
    example: 'Die Katze schläft.',
  },
  {
    id: 3,
    german: 'glücklich',
    english: 'Happy',
    partOfSpeech: 'adjective',
    example: 'Ich bin glücklich.',
  },
  {
    id: 4,
    german: 'essen',
    english: 'to eat',
    partOfSpeech: 'verb',
    example: 'Wir essen Pizza.',
  },
]

const createAudioPlayer = () => {
  const requests = []
  const audioPlayer = vi.fn((text, language, callbacks = {}) => {
    const playback = { callbacks, cancel: vi.fn(), finished: Promise.resolve(), language, text }
    requests.push(playback)
    return playback
  })
  return { audioPlayer, requests }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('ListeningClozeGame', () => {
  it('speaks the masked example and offers target-language gap answers', () => {
    vi.useFakeTimers()
    const { audioPlayer, requests } = createAudioPlayer()

    render(
      <ListeningClozeGame
        vocabList={cards}
        onBack={vi.fn()}
        onUpdateItem={vi.fn()}
        langCode="de-DE"
        audioPlayer={audioPlayer}
        random={() => 0}
      />,
    )

    act(() => vi.advanceTimersByTime(500))

    expect(requests[0]).toMatchObject({
      language: 'de-DE',
      text: 'Der bla bla bla bellt.',
    })
    expect(screen.queryByText('Der _____ bellt.')).not.toBeInTheDocument()
    expect(screen.queryByText('Der Hund bellt.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hund' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Dog' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button').filter(button => ['Hund', 'Katze', 'glücklich', 'essen'].includes(button.textContent))).toHaveLength(4)

    act(() => requests[0].callbacks.onStart())
    expect(screen.getByRole('button', { name: 'Hund' })).toBeEnabled()
  })

  it('reveals and reinforces the full sentence after a correct answer', async () => {
    vi.useFakeTimers()
    const { audioPlayer, requests } = createAudioPlayer()
    const onUpdateItem = vi.fn()

    render(
      <ListeningClozeGame
        vocabList={cards}
        onBack={vi.fn()}
        onUpdateItem={onUpdateItem}
        langCode="de-DE"
        audioPlayer={audioPlayer}
        random={() => 0}
      />,
    )

    act(() => vi.advanceTimersByTime(500))
    act(() => requests[0].callbacks.onStart())
    fireEvent.click(screen.getByRole('button', { name: 'Hund' }))

    expect(screen.getByText('Der Hund bellt.')).toBeInTheDocument()
    expect(screen.getByText('Correct!')).toHaveAttribute('role', 'status')
    expect(requests[1].text).toBe('Der Hund bellt.')

    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(onUpdateItem).toHaveBeenCalledWith(expect.objectContaining({ id: 1, familiarity: 2 }))
    expect(screen.getByLabelText('10 points')).toBeInTheDocument()
  })

  it('keeps answers locked after an audio failure and ignores stale callbacks on retry', () => {
    vi.useFakeTimers()
    const { audioPlayer, requests } = createAudioPlayer()

    render(
      <ListeningClozeGame
        vocabList={cards}
        onBack={vi.fn()}
        onUpdateItem={vi.fn()}
        langCode="de-DE"
        audioPlayer={audioPlayer}
        random={() => 0}
      />,
    )

    act(() => vi.advanceTimersByTime(500))
    act(() => requests[0].callbacks.onError({ error: 'synthesis-unavailable' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Audio didn’t play.')
    expect(screen.getByRole('button', { name: 'Hund' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: /retry audio/i }))
    expect(requests[0].cancel).toHaveBeenCalledOnce()
    act(() => requests[0].callbacks.onError({ error: 'interrupted' }))
    expect(screen.getByText('Loading sentence…')).toHaveAttribute('role', 'status')

    act(() => requests[1].callbacks.onStart())
    expect(screen.getByRole('button', { name: 'Hund' })).toBeEnabled()
  })

  it('keeps the revealed sentence on screen until its full audio finishes', async () => {
    vi.useFakeTimers()
    const requests = []
    let finishFullSentence
    const audioPlayer = vi.fn((text, language, callbacks = {}) => {
      const finished = requests.length === 1
        ? new Promise(resolve => { finishFullSentence = resolve })
        : Promise.resolve()
      const playback = { callbacks, cancel: vi.fn(), finished, language, text }
      requests.push(playback)
      return playback
    })
    const onUpdateItem = vi.fn()

    render(
      <ListeningClozeGame
        vocabList={cards}
        onBack={vi.fn()}
        onUpdateItem={onUpdateItem}
        langCode="de-DE"
        audioPlayer={audioPlayer}
        random={() => 0}
        feedbackDelay={100}
      />,
    )

    act(() => vi.advanceTimersByTime(500))
    act(() => requests[0].callbacks.onStart())
    fireEvent.click(screen.getByRole('button', { name: 'Hund' }))
    await act(async () => vi.advanceTimersByTimeAsync(5000))

    expect(onUpdateItem).not.toHaveBeenCalled()
    expect(screen.getByText('Der Hund bellt.')).toBeInTheDocument()

    await act(async () => {
      finishFullSentence({ status: 'completed' })
      await Promise.resolve()
    })
    expect(onUpdateItem).toHaveBeenCalledOnce()
  })

  it('accepts the correct option for legacy cards without ids', async () => {
    vi.useFakeTimers()
    const { audioPlayer, requests } = createAudioPlayer()
    const onUpdateItem = vi.fn()
    const idlessCards = cards.map(card => Object.fromEntries(
      Object.entries(card).filter(([key]) => key !== 'id'),
    ))

    render(
      <ListeningClozeGame
        vocabList={idlessCards}
        onBack={vi.fn()}
        onUpdateItem={onUpdateItem}
        langCode="de-DE"
        audioPlayer={audioPlayer}
        random={() => 0}
      />,
    )

    act(() => vi.advanceTimersByTime(500))
    act(() => requests[0].callbacks.onStart())
    fireEvent.click(screen.getByRole('button', { name: 'Hund' }))
    await act(async () => vi.advanceTimersByTimeAsync(1000))

    expect(onUpdateItem).toHaveBeenCalledWith(expect.objectContaining({ german: 'der Hund', familiarity: 2 }))
  })

  it('shows a useful empty state when no answer can be safely located', () => {
    render(
      <ListeningClozeGame
        vocabList={[{ id: 1, german: 'trinken', example: 'Ich trinke Kaffee.' }]}
        onBack={vi.fn()}
        onUpdateItem={vi.fn()}
        langCode="de-DE"
      />,
    )

    expect(screen.getByRole('heading', { name: 'Four fill-in sentences needed' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back to Menu' })).toBeInTheDocument()
  })
})
