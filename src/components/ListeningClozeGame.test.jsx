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

const createPromptPlayer = () => {
  const requests = []
  const promptPlayer = vi.fn((parts, language, callbacks = {}) => {
    const playback = { callbacks, cancel: vi.fn(), finished: Promise.resolve(), language, parts }
    requests.push(playback)
    return playback
  })
  return { promptPlayer, requests }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('ListeningClozeGame', () => {
  it('does not interrupt a tap on the speaker with the scheduled first prompt', () => {
    vi.useFakeTimers()
    const { promptPlayer, requests } = createPromptPlayer()
    render(<ListeningClozeGame vocabList={cards} onBack={vi.fn()} langCode="de-DE"
      primeAudio={vi.fn()} promptPlayer={promptPlayer} random={() => 0} />)
    fireEvent.click(screen.getByRole('button', { name: 'Replay sentence with missing word' }))
    expect(promptPlayer.mock.lastCall[3]).toEqual({ voiceWaitMs: 0 })
    act(() => vi.advanceTimersByTime(500))
    expect(promptPlayer).toHaveBeenCalledOnce()
    expect(requests[0].cancel).not.toHaveBeenCalled()
  })

  it('plays a tone-based prompt without exposing the sentence or answer', () => {
    vi.useFakeTimers()
    const { audioPlayer, requests: audioRequests } = createAudioPlayer()
    const { promptPlayer, requests: promptRequests } = createPromptPlayer()

    render(
      <ListeningClozeGame
        vocabList={cards}
        onBack={vi.fn()}
        onUpdateItem={vi.fn()}
        langCode="de-DE"
        audioPlayer={audioPlayer}
        promptPlayer={promptPlayer}
        random={() => 0}
      />,
    )

    act(() => vi.advanceTimersByTime(500))

    expect(promptRequests[0]).toMatchObject({
      language: 'de-DE',
      parts: [
        { type: 'speech', text: 'Der' },
        { type: 'tone' },
        { type: 'speech', text: 'bellt.' },
      ],
    })
    expect(JSON.stringify(promptRequests[0].parts)).not.toMatch(/Hund|bla/i)
    expect(audioRequests).toHaveLength(0)
    expect(screen.queryByText('Der _____ bellt.')).not.toBeInTheDocument()
    expect(screen.queryByText('Der Hund bellt.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hund' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Dog' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button').filter(button => ['Hund', 'Katze', 'glücklich', 'essen'].includes(button.textContent))).toHaveLength(4)

    act(() => promptRequests[0].callbacks.onStart())
    expect(screen.getByRole('button', { name: 'Hund' })).toBeEnabled()
  })

  it('reveals and reinforces the full sentence after a correct answer', async () => {
    vi.useFakeTimers()
    const { audioPlayer, requests: audioRequests } = createAudioPlayer()
    const { promptPlayer, requests: promptRequests } = createPromptPlayer()
    const onUpdateItem = vi.fn()

    render(
      <ListeningClozeGame
        vocabList={cards}
        onBack={vi.fn()}
        onUpdateItem={onUpdateItem}
        langCode="de-DE"
        audioPlayer={audioPlayer}
        promptPlayer={promptPlayer}
        random={() => 0}
      />,
    )

    act(() => vi.advanceTimersByTime(500))
    act(() => promptRequests[0].callbacks.onStart())
    fireEvent.click(screen.getByRole('button', { name: 'Hund' }))

    expect(screen.getByText('Der Hund bellt.')).toBeInTheDocument()
    expect(screen.getByText('Correct!')).toHaveAttribute('role', 'status')
    expect(onUpdateItem).toHaveBeenCalledWith(expect.objectContaining({ id: 1, familiarity: 2 }))
    await act(async () => vi.advanceTimersByTimeAsync(399))
    expect(audioRequests[0].text).toBe('Der Hund bellt.')
    expect(screen.getByLabelText('0 points')).toBeInTheDocument()

    await act(async () => vi.advanceTimersByTimeAsync(1))
    expect(onUpdateItem).toHaveBeenCalledOnce()
    expect(screen.getByLabelText('10 points')).toBeInTheDocument()
  })

  it('lets an in-progress prompt finish before speaking the solution and keeps mistakes visible', async () => {
    vi.useFakeTimers()
    const { audioPlayer } = createAudioPlayer()
    const { promptPlayer, requests } = createPromptPlayer()
    const onUpdateItem = vi.fn()
    render(
      <ListeningClozeGame
        vocabList={cards}
        onBack={vi.fn()}
        onUpdateItem={onUpdateItem}
        langCode="de-DE"
        audioPlayer={audioPlayer}
        promptPlayer={promptPlayer}
        random={() => 0}
      />,
    )
    act(() => vi.advanceTimersByTime(100))
    let finishPrompt
    requests[0].finished = new Promise(resolve => { finishPrompt = resolve })
    act(() => requests[0].callbacks.onStart())
    fireEvent.click(screen.getByRole('button', { name: 'Katze' }))
    await act(async () => vi.advanceTimersByTimeAsync(700))
    expect(requests[0].cancel).not.toHaveBeenCalled()
    expect(audioPlayer).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Katze' })).toBeDisabled()

    await act(async () => {
      finishPrompt({ status: 'completed' })
      await vi.advanceTimersByTimeAsync(799)
    })
    expect(audioPlayer).toHaveBeenCalledWith('Der Hund bellt.', 'de-DE')
    expect(screen.getByText('Der Hund bellt.')).toBeInTheDocument()
    await act(async () => vi.advanceTimersByTimeAsync(1))
    expect(screen.getByLabelText('2 lives remaining')).toBeInTheDocument()
    expect(onUpdateItem).not.toHaveBeenCalled()
  })

  it('keeps answers locked after an audio failure and ignores stale callbacks on retry', () => {
    vi.useFakeTimers()
    const { audioPlayer } = createAudioPlayer()
    const { promptPlayer, requests: promptRequests } = createPromptPlayer()
    const primeAudio = vi.fn()

    render(
      <ListeningClozeGame
        vocabList={cards}
        onBack={vi.fn()}
        onUpdateItem={vi.fn()}
        langCode="de-DE"
        audioPlayer={audioPlayer}
        promptPlayer={promptPlayer}
        primeAudio={primeAudio}
        random={() => 0}
      />,
    )

    act(() => vi.advanceTimersByTime(500))
    act(() => promptRequests[0].callbacks.onError({ error: 'synthesis-unavailable' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Audio didn’t play.')
    expect(screen.getByRole('button', { name: 'Hund' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: /retry audio/i }))
    expect(primeAudio).toHaveBeenCalledOnce()
    expect(promptRequests[0].cancel).toHaveBeenCalledOnce()
    act(() => promptRequests[0].callbacks.onError({ error: 'interrupted' }))
    expect(screen.getByText('Loading sentence… Tap the speaker to retry.')).toHaveAttribute('role', 'status')

    act(() => promptRequests[1].callbacks.onStart())
    expect(screen.getByRole('button', { name: 'Hund' })).toBeEnabled()
  })

  it('keeps the revealed sentence on screen until its full audio finishes', async () => {
    vi.useFakeTimers()
    const audioRequests = []
    let finishFullSentence
    const audioPlayer = vi.fn((text, language, callbacks = {}) => {
      const finished = new Promise(resolve => { finishFullSentence = resolve })
      const playback = { callbacks, cancel: vi.fn(), finished, language, text }
      audioRequests.push(playback)
      return playback
    })
    const { promptPlayer, requests: promptRequests } = createPromptPlayer()
    const onUpdateItem = vi.fn()

    render(
      <ListeningClozeGame
        vocabList={cards}
        onBack={vi.fn()}
        onUpdateItem={onUpdateItem}
        langCode="de-DE"
        audioPlayer={audioPlayer}
        promptPlayer={promptPlayer}
        random={() => 0}
        feedbackDelay={100}
      />,
    )

    act(() => vi.advanceTimersByTime(500))
    act(() => promptRequests[0].callbacks.onStart())
    fireEvent.click(screen.getByRole('button', { name: 'Hund' }))
    await act(async () => vi.advanceTimersByTimeAsync(5000))

    expect(onUpdateItem).toHaveBeenCalledOnce()
    expect(screen.getByLabelText('0 points')).toBeInTheDocument()
    expect(screen.getByText('Der Hund bellt.')).toBeInTheDocument()

    await act(async () => {
      finishFullSentence({ status: 'completed' })
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(onUpdateItem).toHaveBeenCalledOnce()
    expect(screen.getByLabelText('10 points')).toBeInTheDocument()
  })

  it('keeps the accepted answer but cancels pending prompt and reinforcement when leaving', async () => {
    vi.useFakeTimers()
    const { audioPlayer } = createAudioPlayer()
    const { promptPlayer, requests } = createPromptPlayer()
    const onUpdateItem = vi.fn()
    const view = render(
      <ListeningClozeGame
        vocabList={cards}
        onBack={vi.fn()}
        onUpdateItem={onUpdateItem}
        langCode="de-DE"
        audioPlayer={audioPlayer}
        promptPlayer={promptPlayer}
        random={() => 0}
      />,
    )
    act(() => vi.advanceTimersByTime(100))
    act(() => requests[0].callbacks.onStart())
    fireEvent.click(screen.getByRole('button', { name: 'Hund' }))
    expect(onUpdateItem).toHaveBeenCalledOnce()
    view.unmount()
    await act(async () => vi.advanceTimersByTimeAsync(4000))
    expect(requests[0].cancel).toHaveBeenCalledOnce()
    expect(audioPlayer).not.toHaveBeenCalled()
    expect(onUpdateItem).toHaveBeenCalledOnce()
  })

  it('accepts the correct option for legacy cards without ids', async () => {
    vi.useFakeTimers()
    const { audioPlayer } = createAudioPlayer()
    const { promptPlayer, requests: promptRequests } = createPromptPlayer()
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
        promptPlayer={promptPlayer}
        random={() => 0}
      />,
    )

    act(() => vi.advanceTimersByTime(500))
    act(() => promptRequests[0].callbacks.onStart())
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
