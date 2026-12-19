import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.jsx'

const cloud = vi.hoisted(() => ({
  user: { uid: 'player', isAnonymous: true },
  setDoc: vi.fn().mockResolvedValue(undefined),
  listener: null,
}))

vi.mock('firebase/app', () => ({ initializeApp: () => ({}) }))
vi.mock('firebase/auth', () => ({
  getAuth: () => ({ currentUser: cloud.user }),
  onAuthStateChanged: (_, listener) => {
    listener(cloud.user)
    return () => {}
  },
}))
vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({}),
  doc: () => ({}),
  serverTimestamp: () => 0,
  FieldPath: class {},
  setDoc: cloud.setDoc,
  onSnapshot: (_, listener) => {
    cloud.listener = listener
    return () => { cloud.listener = null }
  },
}))
vi.mock('./services/speech.js', () => ({
  speak: (_word, _language, callbacks) => callbacks?.onStart?.(),
}))

// Both decks use the same local word ID. Completing select first forces a sentence task.
const bread = {
  id: 1, german: 'das Brot', english: 'bread', example: 'Das Brot ist frisch.',
  partOfSpeech: 'noun', status: 1, isStarred: true, learningProgress: { select: 2 },
}
const german = { title: 'Deck A', language: 'German', words: [bread] }
const spanish = {
  title: 'Deck B', language: 'Spanish',
  words: [{ id: 1, german: 'el pan', english: 'bread', example: 'Me gusta el pan.' }],
}
const snapshot = (currentDeckId, decks) => act(() => {
  cloud.listener({ exists: () => true, data: () => ({ currentDeckId, decks }) })
})
const click = name => fireEvent.click(screen.getByRole('button', { name }))
const advance = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const lastSavedWord = () => cloud.setDoc.mock.lastCall[1].decks.a.words[0]

const answerSentence = () => {
  for (const word of bread.example.split(' ')) click(word)
  click('Check Answer')
}

const answerSpelling = () => {
  const input = screen.getByRole('textbox', { name: /German/ })
  fireEvent.change(input, { target: { value: bread.german } })
  click('Check')
}

describe('game progress', () => {
  beforeEach(async () => {
    vi.useFakeTimers()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    render(<App />)
    snapshot('a', { a: german, b: spanish })
    fireEvent.click(screen.getByText('Deck A'))
    await advance(0)
    cloud.setDoc.mockClear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it.each([
    ['Learning Mode', answerSentence, { learningProgress: { sentence: 1 } }],
    ['Spelling', answerSpelling, { familiarity: 1 }],
  ])('keeps %s in the original deck when another tab selects a different deck', async (mode, answer, progress) => {
    fireEvent.click(screen.getByText(mode))
    if (mode === 'Spelling') click('Start Game')
    snapshot('b', { a: { ...german, words: [{ ...bread, isStarred: false }] }, b: spanish })

    answer()
    await advance(4000)

    expect(cloud.setDoc).toHaveBeenCalledOnce()
    expect(cloud.setDoc.mock.lastCall[1].decks).not.toHaveProperty('b')
    expect(lastSavedWord()).toMatchObject({ ...progress, german: 'das Brot', isStarred: false })
  })

  it('returns to the library if the original deck disappears during play', async () => {
    click(/Learning Mode/)
    snapshot('b', { b: spanish })
    await advance(4000)

    expect(screen.getByRole('heading', { name: 'Your Library' })).toBeInTheDocument()
    expect(screen.getByText('Deck B')).toBeInTheDocument()
    expect(cloud.setDoc).not.toHaveBeenCalled()
  })

  it('keeps the original deck when a switch arrives during a pending save', async () => {
    let finishSave
    cloud.setDoc.mockReturnValueOnce(new Promise(resolve => { finishSave = resolve }))
    click('Spelling')
    click('Start Game')
    answerSpelling()
    await advance(0)
    expect(lastSavedWord()).toMatchObject({ familiarity: 1 })
    snapshot('b', { a: { ...german, words: [lastSavedWord()] }, b: spanish })
    await act(async () => finishSave())
    await advance(2000)

    answerSpelling()
    await advance(2000)
    expect(lastSavedWord()).toMatchObject({ german: bread.german, familiarity: 2 })
    expect(cloud.setDoc.mock.calls.every(([, data]) => !data.decks.b)).toBe(true)
  })

  it('ignores a question if the word was deleted in another tab before answering', async () => {
    click(/Learning Mode/)
    snapshot('a', { a: { ...german, words: [{ ...bread, isDeleted: true }] } })
    answerSentence()
    await advance(4000)

    expect(cloud.setDoc).not.toHaveBeenCalled()
    expect(screen.getByText('Session Complete!')).toBeInTheDocument()
  })

  it.each([
    ['deck', { b: spanish }],
    ['word', { a: { ...german, words: [{ ...bread, isDeleted: true }] }, b: spanish }],
  ])('drops a queued answer if a different tab deleted its %s', async (_target, decks) => {
    let finishSave
    cloud.setDoc.mockReturnValueOnce(new Promise(resolve => { finishSave = resolve }))
    click('Spelling')
    click('Start Game')
    answerSpelling()
    await advance(2000)
    answerSpelling()
    snapshot('b', decks)
    await act(async () => finishSave())
    await advance(2000)

    expect(cloud.setDoc).toHaveBeenCalledOnce()
    expect(lastSavedWord()).toMatchObject({ familiarity: 1 })
  })

  it('keeps sentence progress and a deletion made immediately after leaving the session', async () => {
    let finishSave
    cloud.setDoc.mockReturnValueOnce(new Promise(resolve => { finishSave = resolve }))
    click(/Learning Mode/)
    answerSentence()
    await advance(0)
    expect(lastSavedWord()).toMatchObject({ learningProgress: { sentence: 1 } })
    click('Exit session')
    click('Vocabulary Manager')
    click('Delete das Brot')
    click('Confirm')
    // The listener echoes the answer while the newer deletion is still queued.
    snapshot('a', { a: { ...german, words: [lastSavedWord()] }, b: spanish })
    await act(async () => finishSave())
    await advance(4000)

    expect(lastSavedWord()).toMatchObject({ isDeleted: true, learningProgress: { sentence: 1 } })
    expect(screen.queryByRole('button', { name: 'Delete das Brot' })).not.toBeInTheDocument()
  })

  it('keeps spelling progress and a favorite change made immediately after leaving the arcade', async () => {
    click('Spelling')
    click('Start Game')
    answerSpelling()
    click('Back to arcade menu')
    click('Vocabulary Manager')
    click('Remove das Brot from favorites')
    await advance(2000)

    expect(lastSavedWord()).toMatchObject({ isStarred: false, familiarity: 1 })
    expect(screen.getByRole('button', { name: 'Add das Brot to favorites' })).toBeInTheDocument()
  })

  it.each([
    ['Blitz', 'bread'],
    ['Rev. Blitz', 'das Brot'],
    ['Listening', 'bread'],
  ])('does not write another answer after leaving %s during feedback', async (mode, answer) => {
    click(mode)
    click('Start Game')
    await advance(500)
    click(answer)
    click('Back to arcade menu')
    click('Vocabulary Manager')
    click('Delete das Brot')
    click('Confirm')
    await advance(2000)

    expect(cloud.setDoc).toHaveBeenCalledTimes(2)
    expect(lastSavedWord()).toMatchObject({ isDeleted: true, familiarity: 1 })
  })
})
