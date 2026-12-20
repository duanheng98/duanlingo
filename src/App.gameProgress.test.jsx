import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.jsx'
import { primeSpeech, speak } from './services/speech.js'
import * as gameSounds from './services/gameSounds.js'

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
  primeSpeech: vi.fn(),
  speak: vi.fn((_word, _language, callbacks) => {
    callbacks?.onStart?.()
    callbacks?.onEnd?.()
    return { cancel: vi.fn(), finished: Promise.resolve({ status: 'completed' }) }
  }),
}))

const DAY = 24 * 60 * 60 * 1000
// Both decks use the same local word ID. Only German-to-English remains in Learning.
const bread = {
  id: 1, german: 'das Brot', english: 'bread', example: 'Das Brot ist frisch.',
  partOfSpeech: 'noun', status: 1, isStarred: true, learningProgress: { select: 3, reverseSelect: 1, listening: 3 },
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

const holdNextPronunciation = () => {
  const { promise, resolve } = Promise.withResolvers()
  const cancel = vi.fn()
  speak.mockImplementationOnce((_word, _language, callbacks) => {
    callbacks?.onStart?.()
    return { cancel, finished: promise }
  })
  return { cancel, end: () => act(async () => resolve({ status: 'completed' })) }
}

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
  await advance(task === 'listening' ? 400 : 600)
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
    speak.mockReset()
    primeSpeech.mockClear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('records a double tap once and skips the full-screen promotion after 600 ms', async () => {
    click(/Learning Mode/)
    answerReverse()
    answerReverse()
    await advance(599)
    expect(screen.queryByText('Session Complete!')).not.toBeInTheDocument()
    await advance(1)
    expect(screen.getByText('Session Complete!')).toBeInTheDocument()
    expect(cloud.setDoc).toHaveBeenCalledOnce()
    expect(speak).toHaveBeenCalledOnce()
    expect(lastSavedWord()).toMatchObject({ status: 2, successStreak: 0 })
  })

  it('lets the next question accept an answer while a promotion is visible', async () => {
    const words = [bread, { ...bread, id: 2, german: 'das Haus', english: 'house' }]
    snapshot('a', { a: { ...german, words } })
    click(/Learning Mode/)
    const currentWord = () => words.find(word => screen.queryByRole('heading', { name: word.german }))
    const first = currentWord()
    click(first.english)
    await advance(600)
    expect(screen.getByText('→ Review')).toBeInTheDocument()
    const second = currentWord()
    expect(second.id).not.toBe(first.id)
    click(second.english)
    await advance(600)
    expect(screen.getByText('2/2 correct')).toBeInTheDocument()
    expect(screen.getByText('Promoted / Cleared (2)')).toBeInTheDocument()
  })

  describe('Word Defense batches', () => {
    const ids = Array.from({ length: 9 }, (_, i) => i + 2)
    const collected = () => ids.map(id => ({
      id, german: `Wort ${id}`, english: `word ${id}`, status: 2, lastReviewed: Date.now(),
    }))
    const savedDeck = () => cloud.setDoc.mock.lastCall[1].decks.a
    const playCountdown = async () => {
      expect(screen.queryByText('Session Complete!')).not.toBeInTheDocument()
      expect(screen.getByText('3')).toBeInTheDocument()
      for (let second = 0; second < 4; second++) await advance(1000)
    }

    it('does not count a partially learned word or combine the two modes to reach ten', async () => {
      const partial = { ...bread, learningProgress: { select: 1, reverseSelect: 1, listening: 2 } }
      const defense = { learning: ids, review: [2] }
      snapshot('a', { a: { ...german, words: [partial, ...collected()], defense } })
      click(/Learning Mode/)
      for (let turn = 0; turn < 3; turn++) await answerTask()

      expect(screen.getByText('Retained (1)')).toBeInTheDocument()
      expect(savedDeck().defense).toEqual(defense)
      click('Back to Dashboard')
      expect(screen.queryByRole('button', { name: /Start (Learning|Review) Word Defense/ })).not.toBeInTheDocument()
    })

    it.each([
      ['Learning', 'learning', 'review', bread, answerReverse],
      ['Review', 'review', 'learning', { ...bread, status: 3, reviewProgress: { reverseSelect: 1, listening: 1 } }, answerSpelling],
    ])('saves the tenth %s completion with the answer and allows replay after leaving', async (title, mode, other, word, answer) => {
      const defense = { [mode]: ids, [other]: [2, 4] }
      snapshot('a', { a: { ...german, words: [word, ...collected()], defense } })
      click(new RegExp(`${title} Mode`))
      answer()
      await advance(600)
      expect(cloud.setDoc).toHaveBeenCalledOnce()
      expect(lastSavedWord()).toMatchObject({ status: 2 })
      expect(savedDeck().defense).toEqual({ [mode]: [...ids, word.id], [other]: [2, 4] })
      await playCountdown()
      click('Pause')
      click('Leave battle')
      expect(screen.getByText('Session Complete!')).toBeInTheDocument()
      click('Back to Dashboard')

      // Reload the saved batch. There are no regular tasks left to unlock it again.
      snapshot('a', { a: savedDeck() })
      expect(screen.getByRole('button', { name: new RegExp(`${title} Mode`) })).toBeDisabled()
      click(`Start ${title} Word Defense`)
      await playCountdown()
      expect(cloud.setDoc).toHaveBeenCalledOnce()
    })

    it('waits for the end of the session and consumes only the ten played IDs from the latest deck on victory', async () => {
      const pending = [bread, { ...bread, id: 11, german: 'das Haus', english: 'house' }]
      const words = [...pending, ...collected()]
      snapshot('a', { a: { ...german, words, defense: { learning: ids, review: [4] } } })
      click(/Learning Mode/)
      const first = pending.find(word => screen.queryByRole('heading', { name: word.german }))
      const overflow = pending.find(word => word !== first)
      click(first.english)
      await advance(600)
      click(overflow.english)
      await advance(600)
      const batch = [...ids, first.id]
      expect(savedDeck().defense.learning).toEqual([...batch, overflow.id])
      await playCountdown()

      // A newer snapshot adds a review and switches the cloud default during the battle.
      const latest = savedDeck()
      snapshot('b', { a: { ...latest, defense: { ...latest.defense, review: [4, 5] } }, b: spanish })
      for (let wave = 1; wave <= 3; wave++) {
        const prompt = wave === 1 ? 'german' : 'english'
        const answer = wave === 1 ? 'english' : 'german'
        for (let hit = 0; hit < 10; hit++) {
          if (!screen.queryAllByLabelText(/^Monster: /).length) await advance(1250)
          const monster = screen.getAllByLabelText(/^Monster: /)[0]
          const word = words.find(item => monster.getAttribute('aria-label') === `Monster: ${item[prompt]}`)
          expect(batch).toContain(word.id)
          fireEvent.click(monster)
          fireEvent.click(screen.getByLabelText(`Cannon: ${word[answer]}`))
        }
        await advance(2000)
      }

      expect(cloud.setDoc).toHaveBeenCalledTimes(3)
      expect(cloud.setDoc.mock.lastCall[1].decks).not.toHaveProperty('b')
      expect(savedDeck().defense).toEqual({ learning: [overflow.id], review: [4, 5] })
      expect(savedDeck().words).toEqual(latest.words)
      click('Continue')
      expect(screen.getByText('Session Complete!')).toBeInTheDocument()
      click('Back to Dashboard')
      expect(screen.queryByRole('button', { name: 'Start Learning Word Defense' })).not.toBeInTheDocument()
    })
  })

  it('waits for the listening prompt to finish after a quick answer without replaying it', async () => {
    const word = { ...bread, learningProgress: { select: 3, reverseSelect: 2, listening: 2 } }
    snapshot('a', { a: { ...german, words: [word] } })
    const prompt = holdNextPronunciation()
    click(/Learning Mode/)
    expect(primeSpeech).toHaveBeenCalledExactlyOnceWith('de-DE')
    expect(primeSpeech).toHaveBeenCalledBefore(speak)
    click(bread.english)
    await advance(900)
    expect(screen.getByText('Listening Challenge')).toBeInTheDocument()
    expect(prompt.cancel).not.toHaveBeenCalled()
    await prompt.end()
    expect(screen.getByText('Session Complete!')).toBeInTheDocument()
    expect(speak).toHaveBeenCalledOnce()
  })

  it('initializes speech at Arcade start and accepts a tap while the first voice is loading', () => {
    click('Listening')
    expect(primeSpeech).not.toHaveBeenCalled()
    const cancel = vi.fn()
    speak.mockReturnValueOnce({ cancel })
    click('Start Game')
    expect(primeSpeech).toHaveBeenCalledExactlyOnceWith('de-DE')
    expect(primeSpeech).toHaveBeenCalledBefore(speak)
    const option = screen.getByRole('button', { name: bread.english })
    expect(option).toBeDisabled()
    click('Replay pronunciation')
    expect(cancel).toHaveBeenCalledOnce()
    expect(speak.mock.lastCall[3]).toMatchObject({ voiceWaitMs: 0 })
    expect(option).toBeEnabled()
    expect(cloud.setDoc).not.toHaveBeenCalled()
  })

  it('stops pronunciation on exit and ignores a late completion without losing the answer', async () => {
    const speech = holdNextPronunciation()
    click(/Learning Mode/)
    answerReverse()
    await advance(700)
    expect(lastSavedWord()).toMatchObject({ status: 2 })
    click('Exit session')
    expect(speech.cancel).toHaveBeenCalled()
    await speech.end()
    await advance(4000)
    expect(screen.getByText('Learning Mode')).toBeInTheDocument()
    expect(cloud.setDoc).toHaveBeenCalledOnce()
    expect(speak).toHaveBeenCalledOnce()
  })

  it('leaves the correction visible for three seconds when a sentence is wrong', async () => {
    const word = { ...bread, status: 3, reviewPlan: ['sentence', 'select', 'spelling'] }
    snapshot('a', { a: { ...german, words: [word] } })
    click(/Review Mode/)
    for (const word of ['Brot', 'Das', 'ist', 'frisch.']) click(word)
    click('Check Answer')
    await advance(2999)
    expect(screen.getByText('Correct: Das Brot ist frisch.')).toBeInTheDocument()
    expect(speak.mock.calls[0][0]).toBe(bread.example)
    await advance(1)
    expect(screen.getByText('Select Translation')).toBeInTheDocument()
  })

  describe.each([
    { task: 'select', target: 3, answer: bread.german },
    { task: 'reverseSelect', target: 2, answer: bread.english },
  ])('Learning $task', ({ task, target, answer }) => {
    const start = count => {
      const learningProgress = { select: 3, reverseSelect: 2, listening: 3, [task]: count }
      snapshot('a', { a: { ...german, words: [{ ...bread, learningProgress }] } })
      click(/Learning Mode/)
    }

    it('times only the final translation and accepts an answer at 3999 ms', async () => {
      start(0)
      for (let count = 0; count < target - 1; count++) {
        expect(screen.queryByRole('progressbar', { name: 'Time remaining' })).not.toBeInTheDocument()
        await advance(5000)
        expect(cloud.setDoc).toHaveBeenCalledTimes(count)
        click(answer)
        await advance(600)
      }

      expect(screen.getByRole('progressbar', { name: 'Time remaining' })).toHaveAttribute('aria-valuemax', '4')
      await advance(3999)
      click(answer)
      await advance(600)
      expect(screen.getByText('Session Complete!')).toBeInTheDocument()
      expect(cloud.setDoc).toHaveBeenCalledTimes(target)
      expect(lastSavedWord()).toMatchObject({ status: 2, learningProgress: { [task]: target } })
    })

    it('records one miss at 4000 ms, times the retry and cancels it on exit', async () => {
      start(target - 1)
      await advance(3999)
      expect(cloud.setDoc).not.toHaveBeenCalled()
      await advance(1)
      expect(screen.getByText('Time’s up!')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: answer })).toBeDisabled()
      expect(lastSavedWord()).toMatchObject({
        status: 1, cumulativeFailures: 1, learningProgress: { [task]: target - 1 },
      })

      await advance(1500)
      expect(screen.getByRole('progressbar', { name: 'Time remaining' })).toHaveAttribute('aria-valuenow', '4')
      expect(screen.getByRole('button', { name: answer })).toBeEnabled()
      click('Exit session')
      await advance(5000)
      expect(cloud.setDoc).toHaveBeenCalledOnce()
    })
  })

  it('leaves both translation directions untimed in Review even with pending Learning counts', async () => {
    const word = {
      ...bread, status: 3, reviewPlan: ['select', 'reverseSelect', 'spelling'],
      learningProgress: { select: 2, reverseSelect: 1, listening: 3 },
    }
    snapshot('a', { a: { ...german, words: [word] } })
    click(/Review Mode/)
    for (const answer of [bread.german, bread.english]) {
      expect(screen.queryByRole('progressbar', { name: 'Time remaining' })).not.toBeInTheDocument()
      await advance(5000)
      click(answer)
      await advance(600)
    }
    expect(lastSavedWord().reviewProgress).toMatchObject({ select: 1, reverseSelect: 1 })
  })

  it('keeps the original four-second listening deadline and pauses 1.5 seconds after a timeout', async () => {
    const word = { ...bread, status: 3, reviewPlan: ['listening', 'select', 'spelling'] }
    snapshot('a', { a: { ...german, words: [word] } })
    click(/Review Mode/)
    await advance(3999)
    expect(cloud.setDoc).not.toHaveBeenCalled()
    await advance(1)
    expect(lastSavedWord()).toMatchObject({ cumulativeFailures: 1 })
    await advance(1499)
    expect(screen.getByText('Listening Challenge')).toBeInTheDocument()
    await advance(1)
    expect(screen.getByText('Select Translation')).toBeInTheDocument()
    expect(cloud.setDoc).toHaveBeenCalledOnce()
  })

  it('shows a live combo and a perfect result without adding delays to a three-question review', async () => {
    snapshot('a', { a: { ...german, words: [{ ...bread, status: 3 }] } })
    click(/Review Mode/)
    answerReverse()
    await advance(600)
    click(bread.english)
    await advance(399)
    expect(screen.getByText('Listening Challenge')).toBeInTheDocument()
    await advance(1)
    answerSpelling()
    expect(screen.getByText('3 Combo')).toBeInTheDocument()
    await advance(600)
    expect(screen.getByText('Perfect!')).toBeInTheDocument()
    expect(screen.getByText('Promoted / Cleared (1)')).toBeInTheDocument()
    expect(screen.queryByText(/Retained/)).not.toBeInTheDocument()
    expect(cloud.setDoc).toHaveBeenCalledTimes(3)
    expect(lastSavedWord()).toMatchObject({ status: 2, successStreak: 1 })
  })

  it('keeps answer sounds enabled when returning to Learning after a Hell Training clear', async ({ onTestFinished }) => {
    const play = vi.spyOn(gameSounds, 'playGameSound').mockReturnValue(true)
    const stop = vi.spyOn(gameSounds, 'stopGameSounds')
    onTestFinished(() => {
      play.mockRestore()
      stop.mockRestore()
    })
    const word = {
      ...bread, learningProgress: { select: 1, reverseSelect: 1, listening: 1 },
      isNigate: true, hellProgress: { spelling: 2, listening: 2 },
    }
    snapshot('a', { a: { ...german, words: [word] } })

    click(/Learning Mode/)
    for (let turn = 0; turn < 3; turn++) await answerTask()
    expect(play.mock.calls.map(([cue]) => cue)).toEqual(['correct', 'correct', 'correct', 'perfect'])
    click('Back to Dashboard')

    play.mockClear()
    click(/Hell Training/)
    answerSpelling()
    await advance(1800)
    expect(play.mock.calls.map(([cue]) => cue)).toEqual(['correct', 'cleared', 'perfect'])
    // Leave while the finish cue is still playing. Its cleanup must not mute the next round.
    click('Back to Dashboard')
    play.mockClear()
    stop.mockClear()

    click(/Learning Mode/)
    await answerTask()
    await answerTask()
    expect(gameSounds.getSoundSettings()).toMatchObject({ enabled: true, volume: 40 })
    expect(play.mock.calls.map(([cue]) => cue)).toEqual(['correct', 'promoted', 'perfect'])
    expect(stop).not.toHaveBeenCalled()
  })

  it('celebrates a NIGATE clear for 1.2 seconds without dropping a pending review', async () => {
    const word = { ...bread, status: 3, isNigate: true, hellProgress: { spelling: 2, listening: 2 } }
    snapshot('a', { a: { ...german, words: [word] } })
    click(/Hell Training/)
    answerSpelling()
    await advance(600)
    expect(screen.getByText('NIGATE Cleared!')).toBeInTheDocument()
    await advance(1199)
    expect(screen.getByText('NIGATE Cleared!')).toBeInTheDocument()
    await advance(1)
    expect(screen.getByText('Session Complete!')).toBeInTheDocument()
    expect(lastSavedWord()).toMatchObject({ status: 3, isNigate: false })
  })

  it('previews a new word once and promotes only after eight successes across three sessions', async () => {
    snapshot('a', { a: { ...german, words: [{ ...bread, status: 0, learningProgress: {} }] } })
    click(/Learning Mode/)
    click(/learned it/)

    const tasks = []
    for (const count of [3, 6]) {
      for (const remaining of [3, 2, 1]) {
        const turns = screen.getByRole('progressbar', { name: 'Remaining turns for this word' })
        expect(turns).toHaveAttribute('aria-valuemax', '3')
        expect(turns).toHaveAttribute('aria-valuenow', String(remaining))
        tasks.push(await answerTask())
      }
      expect(screen.getByText('Retained (1)')).toBeInTheDocument()
      expect(lastSavedWord().status).toBe(1)
      expect(cloud.setDoc).toHaveBeenCalledTimes(count)
      click('Back to Dashboard')
      click(/Learning Mode/)
      expect(screen.queryByText('New Word')).not.toBeInTheDocument()
    }
    tasks.push(await answerTask())
    expect(lastSavedWord().status).toBe(1)
    tasks.push(await answerTask())

    expect(tasks.sort()).toEqual(['listening', 'listening', 'listening', 'reverseSelect', 'reverseSelect', 'select', 'select', 'select'])
    expect(screen.getByText('2/2 correct')).toBeInTheDocument()
    expect(screen.getByText('Promoted / Cleared (1)')).toBeInTheDocument()
    expect(cloud.setDoc).toHaveBeenCalledTimes(8)
    expect(lastSavedWord()).toMatchObject({
      status: 2, successStreak: 0,
      learningProgress: { select: 3, reverseSelect: 2, listening: 3 },
    })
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
      if (level === 2) {
        expect(screen.getByText('MASTERED!')).toBeInTheDocument()
        await advance(1199)
        expect(screen.getByText('MASTERED!')).toBeInTheDocument()
        await advance(1)
      }
      expect(screen.getByText('Session Complete!')).toBeInTheDocument()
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
    await advance(1999)
    expect(screen.getByText('Correct: das Brot')).toBeInTheDocument()
    await advance(1)
    await answerTask()
    await answerTask()
    expect(screen.getByText('Retained (1)')).toBeInTheDocument()
    expect(screen.queryByText('Perfect!')).not.toBeInTheDocument()
    expect(lastSavedWord()).toMatchObject({ status: 3, successStreak: 3, cumulativeFailures: 1 })

    click('Back to Dashboard')
    click(/Review Mode/)
    await answerTask()
    expect(lastSavedWord()).toMatchObject({ status: 4, successStreak: 4 })
  })

  it.each([
    ['Learning Mode', answerReverse, { learningProgress: { reverseSelect: 2 } }],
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
    expect(lastSavedWord()).toMatchObject({ learningProgress: { reverseSelect: 2 } })
    click('Exit session')
    click('Vocabulary Manager')
    click('Delete das Brot')
    click('Confirm')
    // The listener echoes the answer while the newer deletion is still queued.
    snapshot('a', { a: { ...german, words: [lastSavedWord()] }, b: spanish })
    await act(async () => finishSave())
    await advance(4000)

    expect(lastSavedWord()).toMatchObject({ isDeleted: true, learningProgress: { reverseSelect: 2 } })
    expect(screen.queryByRole('button', { name: 'Delete das Brot' })).not.toBeInTheDocument()
  })

  it('paces Blitz at 400 ms for a hit and 1500 ms after a four-second timeout', async () => {
    click('Blitz')
    click('Start Game')
    const option = () => screen.getByRole('button', { name: bread.english })
    fireEvent.click(option())
    await advance(399)
    expect(option()).toBeDisabled()
    await advance(1)
    expect(option()).toBeEnabled()
    await advance(3999)
    expect(option()).toBeEnabled()
    await advance(1)
    expect(option()).toBeDisabled()
    await advance(1499)
    expect(option()).toBeDisabled()
    await advance(1)
    expect(option()).toBeEnabled()
    expect(screen.getByLabelText('2 lives remaining')).toBeInTheDocument()
    expect(cloud.setDoc).toHaveBeenCalledOnce()
  })

  it('gives Memory one combo hit per match and resets the streak on play again', async () => {
    const words = [
      bread,
      { ...bread, id: 2, german: 'das Haus', english: 'house' },
      { ...bread, id: 3, german: 'die Katze', english: 'cat' },
    ]
    snapshot('a', { a: { ...german, words } })
    click('Memory')
    click('Start Game')
    // Memorize each button's position during the preview, independent of shuffling.
    const pairs = words.map(word => [word.german, word.english].map(name => screen.getByRole('button', { name })))
    await advance(10000)
    expect(screen.getAllByRole('button', { name: /Hidden memory card/ })).toHaveLength(6)
    for (const [index, [first, second]] of pairs.entries()) {
      fireEvent.click(first)
      fireEvent.click(second)
      await advance(399)
      if (index === 2) expect(screen.getByText('3 Combo')).toBeInTheDocument()
      else expect(screen.queryByText(/\d+ Combo/)).not.toBeInTheDocument()
      await advance(1)
    }
    expect(screen.getByText('Total Flips: 6')).toBeInTheDocument()
    click('Play Again')
    expect(screen.queryByText('3 Combo')).not.toBeInTheDocument()
    expect(screen.getByText('Memorize! 10s')).toBeInTheDocument()
    expect(cloud.setDoc).not.toHaveBeenCalled()
  })

  it('allows a sentence retry, then waits for pronunciation and advances without an extra click', async () => {
    click('Sentence')
    click('Start Game')
    const words = bread.example.split(' ')
    for (const word of [...words].reverse()) click(word)
    click('Check Answer')
    await advance(2999)
    expect(screen.getByText('Incorrect order')).toBeInTheDocument()
    expect(screen.getByText(bread.example)).toBeInTheDocument()
    expect(speak).toHaveBeenCalledExactlyOnceWith(bread.example, 'de-DE')
    await advance(1)
    for (const word of words) click(word) // Undo the incorrect arrangement.
    for (const word of words) click(word)
    const pronunciation = holdNextPronunciation()
    click('Check Answer')
    await advance(3000)
    expect(speak).toHaveBeenCalledWith(bread.example, 'de-DE')
    expect(screen.getByText('Correct! Well done!')).toBeInTheDocument()
    await pronunciation.end()
    expect(screen.getByText('Tap words below to build')).toBeInTheDocument()
    expect(cloud.setDoc).not.toHaveBeenCalled()
  })

  it('resets the spelling combo on a miss and leaves the correction visible for two seconds', async () => {
    click('Spelling')
    click('Start Game')
    for (let streak = 1; streak <= 3; streak++) {
      answerSpelling()
      await advance(399)
      expect(screen.getByRole('textbox')).toBeDisabled()
      await advance(1)
      expect(screen.getByRole('textbox')).toBeEnabled()
    }
    expect(screen.getByText('3 Combo')).toBeInTheDocument()
    answerSpelling('wrong')
    expect(screen.queryByText('3 Combo')).not.toBeInTheDocument()
    await advance(1999)
    expect(screen.getByText('Correct: das Brot')).toBeInTheDocument()
    await advance(1)
    expect(screen.getByRole('textbox')).toBeEnabled()
    expect(cloud.setDoc).toHaveBeenCalledTimes(3)
    expect(lastSavedWord()).toMatchObject({ familiarity: 3 })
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
