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

const DAY = 24 * 60 * 60 * 1000
// Both decks use the same local word ID. Only German-to-English remains in Learning.
const bread = {
  id: 1, german: 'das Brot', english: 'bread', example: 'Das Brot ist frisch.',
  partOfSpeech: 'noun', status: 1, isStarred: true, learningProgress: { select: 2, listening: 2 },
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

const answerReverse = () => click(bread.english)

const answerSpelling = (value = bread.german) => {
  const input = screen.getByRole('textbox', { name: /German/ })
  fireEvent.change(input, { target: { value } })
  click('Check')
}

// Answer the actual prompt so tests exercise the normal task picker and speech timer.
const answerTask = async () => {
  let task
  if (screen.queryByRole('textbox')) {
    task = 'spelling'
    answerSpelling()
  } else if (screen.queryByText('Build the Sentence')) {
    task = 'sentence'
    for (const word of bread.example.split(' ')) click(word)
    click('Check Answer')
  } else if (screen.queryByText('Select Translation')) {
    task = 'select'
    click(bread.german)
  } else {
    task = screen.queryByText('Listening Challenge') ? 'listening' : 'reverseSelect'
    click(bread.english)
  }
  await advance(task === 'sentence' ? 4000 : 1500)
  return task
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

  it('previews a new word once and spreads its five learning tasks over two sessions', async () => {
    snapshot('a', { a: { ...german, words: [{ ...bread, status: 0, learningProgress: {} }] } })
    click(/Learning Mode/)
    click(/learned it/)

    const tasks = []
    for (const remaining of [3, 2, 1]) {
      const turns = screen.getByRole('progressbar', { name: 'Remaining turns for this word' })
      expect(turns).toHaveAttribute('aria-valuemax', '3')
      expect(turns).toHaveAttribute('aria-valuenow', String(remaining))
      tasks.push(await answerTask())
    }
    expect(screen.getByText('Retained (1)')).toBeInTheDocument()
    expect(lastSavedWord().status).toBe(1)
    click('Back to Dashboard')
    click(/Learning Mode/)
    expect(screen.queryByText('New Word')).not.toBeInTheDocument()
    tasks.push(await answerTask(), await answerTask())

    expect(tasks.sort()).toEqual(['listening', 'listening', 'reverseSelect', 'select', 'select'])
    expect(lastSavedWord()).toMatchObject({ status: 2, successStreak: 0 })
  })

  it('opens reviews on schedule and moves spelling from last to first after three completions', async () => {
    let completedAt = Date.now()
    snapshot('a', { a: { ...german, words: [{ ...bread, status: 2, lastReviewed: completedAt }] } })
    for (const [level, days] of [1, 2, 3, 5, 8, 13, 21, 30, 30].entries()) {
      await advance(completedAt + days * DAY - Date.now() - 1)
      expect(screen.getByRole('button', { name: /Review Mode/ })).toBeDisabled()
      await advance(1)
      click(/Review Mode/)

      const tasks = [await answerTask(), await answerTask(), await answerTask()]
      expect(new Set(tasks).size).toBe(3)
      expect(tasks[level < 3 ? 2 : 0]).toBe('spelling')
      expect(lastSavedWord()).toMatchObject({ status: level < 2 ? 2 : 4, successStreak: level + 1 })
      completedAt = lastSavedWord().lastReviewed
      await advance(2000)
      click('Back to Dashboard')
    }
  })

  it('checks for overdue words when the tab wakes without running its timer', async () => {
    const lastReviewed = Date.now()
    snapshot('a', { a: { ...german, words: [{ ...bread, status: 2, lastReviewed }] } })
    vi.setSystemTime(lastReviewed + DAY)
    fireEvent.focus(window)
    await advance(0)
    expect(screen.getByRole('button', { name: /Review Mode/ })).toBeEnabled()
    expect(lastSavedWord()).toMatchObject({ status: 3, successStreak: 0 })
  })

  it('keeps unfinished review progress when reloading more than a day later', async () => {
    snapshot('a', { a: { ...german, words: [{ ...bread, status: 3 }] } })
    click(/Review Mode/)
    const first = await answerTask()
    click('Exit session')
    const partial = lastSavedWord()
    await advance(DAY + 1)
    snapshot('a', { a: { ...german, words: [partial] } })

    click(/Review Mode/)
    expect(await answerTask()).not.toBe(first)
    expect(await answerTask()).toBe('spelling')
    expect(lastSavedWord()).toMatchObject({ status: 2, successStreak: 1 })
  })

  it('counts a miss towards the three-turn review limit and carries over the remaining task', async () => {
    snapshot('a', { a: { ...german, words: [{ ...bread, status: 3, successStreak: 3 }] } })
    click(/Review Mode/)
    answerSpelling('wrong')
    await advance(1500)
    await answerTask()
    await answerTask()
    expect(screen.getByText('Retained (1)')).toBeInTheDocument()
    expect(lastSavedWord()).toMatchObject({ status: 3, successStreak: 3, cumulativeFailures: 1 })

    click('Back to Dashboard')
    click(/Review Mode/)
    await answerTask()
    expect(lastSavedWord()).toMatchObject({ status: 4, successStreak: 4 })
  })

  it.each([
    ['Learning Mode', answerReverse, { learningProgress: { reverseSelect: 1 } }],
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
    answerReverse()
    await advance(4000)

    expect(cloud.setDoc).not.toHaveBeenCalled()
    expect(screen.getByText('Session Complete!')).toBeInTheDocument()
  })

  it('does not advance the schedule twice when another tab finishes the same review', async () => {
    const pending = { ...bread, status: 3, reviewProgress: { reverseSelect: 1, listening: 1 } }
    snapshot('a', { a: { ...german, words: [pending] } })
    click(/Review Mode/)
    const completed = {
      ...pending, status: 2, successStreak: 1, lastReviewed: Date.now(),
      reviewProgress: { ...pending.reviewProgress, spelling: 1 },
    }
    snapshot('a', { a: { ...german, words: [completed] } })
    answerSpelling()
    await advance(1500)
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

  it('keeps learning progress and a deletion made immediately after leaving the session', async () => {
    let finishSave
    cloud.setDoc.mockReturnValueOnce(new Promise(resolve => { finishSave = resolve }))
    click(/Learning Mode/)
    answerReverse()
    await advance(0)
    expect(lastSavedWord()).toMatchObject({ learningProgress: { reverseSelect: 1 } })
    click('Exit session')
    click('Vocabulary Manager')
    click('Delete das Brot')
    click('Confirm')
    // The listener echoes the answer while the newer deletion is still queued.
    snapshot('a', { a: { ...german, words: [lastSavedWord()] }, b: spanish })
    await act(async () => finishSave())
    await advance(4000)

    expect(lastSavedWord()).toMatchObject({ isDeleted: true, learningProgress: { reverseSelect: 1 } })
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
