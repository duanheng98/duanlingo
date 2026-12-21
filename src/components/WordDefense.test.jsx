import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WordDefense } from './WordDefense.jsx'
import * as sound from '../services/gameSounds.js'

const words = [
  ['das Brot', 'bread'], ['der Hund', 'dog'], ['die Katze', 'cat'], ['der Apfel', 'apple'],
  ['das Haus', 'house'], ['das Wasser', 'water'], ['die Milch', 'milk'], ['das Buch', 'book'],
  ['die Sonne', 'sun'], ['der Mond', 'moon'],
].map(([german, english], index) => ({ id: index + 1, german, english }))

const advance = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const button = name => screen.getByRole('button', { name })
const monsters = () => screen.getAllByRole('button', { name: /^Monster: / })
const cannons = () => screen.getAllByRole('button', { name: /^Cannon: / })
const expectHits = hits => {
  expect(screen.getByRole('progressbar', { name: 'Battle progress' })).toHaveAttribute('aria-valuenow', String(hits))
}

const match = (wave = 1) => {
  const monster = monsters()[0]
  const prompt = wave === 1 ? 'german' : 'english'
  const answer = wave === 1 ? 'english' : 'german'
  const word = words.find(item => monster.getAttribute('aria-label') === `Monster: ${item[prompt]}`)
  return { monster, word, cannon: button(`Cannon: ${word[answer]}`) }
}

const hitTarget = (wave = 1, monsterFirst = true) => {
  const { monster, cannon, word } = match(wave)
  fireEvent.click(monsterFirst ? monster : cannon)
  fireEvent.click(monsterFirst ? cannon : monster)
  return word
}

const start = async (cards = words, mode = 'learning', onResult) => {
  vi.useFakeTimers()
  const onVictory = vi.fn()
  const onExit = vi.fn()
  render(<WordDefense words={cards} mode={mode} onResult={onResult} onVictory={onVictory} onExit={onExit} />)
  for (let second = 0; second < 4; second++) await advance(1000)
  return { onVictory, onExit }
}

const clearBattle = async (missFirstWave = false) => {
  for (let wave = 1; wave <= 3; wave++) {
    for (let i = 0; i < 10; i++) {
      if (!screen.queryAllByLabelText(/^Monster: /).length) await advance(1250)
      const { monster, cannon } = match(wave)
      if (missFirstWave && wave === 1) {
        fireEvent.click(cannons().find(item => item !== cannon))
        fireEvent.click(monster)
      }
      fireEvent.click(cannon)
      fireEvent.click(monster)
    }
    if (wave < 3) await advance(2000)
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('Word Defense', () => {
  it('prevents scoring during the countdown, then starts with four targets and six cannons', async () => {
    vi.useFakeTimers()
    render(<WordDefense words={words} onVictory={vi.fn()} onExit={vi.fn()} />)
    for (const number of ['3', '2', '1']) {
      expect(screen.getByText(number)).toBeInTheDocument()
      for (const control of screen.queryAllByRole('button', { name: /^(Monster|Cannon): / })) {
        expect(control).toBeDisabled()
      }
      await advance(1000)
    }
    expect(screen.getByText('GO!')).toBeInTheDocument()
    await advance(1000)
    expect(monsters()).toHaveLength(4)
    expect(cannons()).toHaveLength(6)
    expectHits(0)
  })

  it('warns about approaching monsters without displaying a countdown on them', async () => {
    const sounds = vi.spyOn(sound, 'playGameSound')
    await start()
    await advance(5000)
    const lead = monsters().find(monster => monster.classList.contains('wd-warn'))
    expect(lead).toBeInTheDocument()
    expect(within(lead).queryByText(/^[0-9]+$/)).not.toBeInTheDocument()
    await advance(2000)
    expect(lead).toHaveClass('wd-danger')
    expect(within(lead).queryByText(/^[0-9]+$/)).not.toBeInTheDocument()
    expect(sounds).toHaveBeenCalledWith('warning')
  })

  it('credits no damage for a wrong match and keeps that monster available for correction', async () => {
    const cannonSound = vi.spyOn(sound, 'playCannonShot')
    const { onVictory } = await start()
    const { monster, cannon } = match()
    fireEvent.click(cannons().find(item => item !== cannon))
    fireEvent.click(monster)
    expectHits(0)
    expect(cannonSound).toHaveBeenCalledExactlyOnceWith(false, 0)
    expect(onVictory).not.toHaveBeenCalled()
    await advance(1200)
    fireEvent.click(monster)
    fireEvent.click(cannon)
    expectHits(1)
    expect(cannonSound).toHaveBeenLastCalledWith(true, 1)
  })

  it('fires once on drag, ignoring the synthetic click after release', async () => {
    await start()
    const { monster, cannon } = match()
    const previous = document.elementFromPoint
    try {
      document.elementFromPoint = () => monster
      const pointer = { pointerId: 7, isPrimary: true, button: 0, pointerType: 'touch' }
      fireEvent.pointerDown(cannon, { ...pointer, clientX: 20, clientY: 400 })
      fireEvent.pointerMove(cannon, { ...pointer, clientX: 95, clientY: 120 })
      expect(monster).toHaveAttribute('aria-pressed', 'true')
      fireEvent.pointerUp(cannon, { ...pointer, clientX: 95, clientY: 120 })
      fireEvent.click(cannon, { detail: 1 })
      expectHits(1)
      expect(cannons().every(item => item.getAttribute('aria-pressed') === 'false')).toBe(true)
    } finally {
      if (previous) document.elementFromPoint = previous
      else delete document.elementFromPoint
    }
  })

  it('moves a target both left and right on its approach and keeps a tap locked to it', async () => {
    await start()
    const { monster, cannon } = match()
    const x = () => Number.parseFloat(monster.style.left)
    const steps = []
    for (let sample = 0; sample < 16; sample++) {
      const before = x()
      await advance(500)
      steps.push(x() - before)
    }
    expect(Math.min(...steps)).toBeLessThan(0)
    expect(Math.max(...steps)).toBeGreaterThan(0)
    fireEvent.click(monster)
    await advance(500)
    expect(monster).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(cannon)
    expectHits(1)
  })

  it('keeps the follower on the same path and pace after the front monster is hit', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const field = () => render(<WordDefense words={words} onVictory={vi.fn()} onExit={vi.fn()} />).container
    const control = field()
    const battle = field()
    await advance(4000)
    await advance(1000)

    // In the first column, spawn 3 leads spawn 1. Only shoot in the second game.
    const position = game => {
      const { left, top } = game.querySelector('[data-spawn="1"]').style
      return { left, top }
    }
    const before = position(battle)
    expect(before).toEqual(position(control))
    const front = battle.querySelector('[data-spawn="3"]')
    const word = words.find(item => front.getAttribute('aria-label') === `Monster: ${item.german}`)
    fireEvent.click(front)
    fireEvent.click(within(battle).getByLabelText(`Cannon: ${word.english}`))
    expect(front).not.toBeInTheDocument()

    // Sample throughout the old 1.2-second catch-up animation and beyond it.
    for (let sample = 0; sample < 8; sample++) {
      await advance(300)
      expect(position(battle)).toEqual(position(control))
    }
    expect(position(battle).top).not.toBe(before.top)
  })

  it('keeps survivors in place on impact and freezes pending reinforcements during pause', async () => {
    await start()
    await advance(700)
    const survivors = monsters().slice(1).map(node => ({ node, left: node.style.left, top: node.style.top }))
    hitTarget()
    expect(monsters()).toHaveLength(3)
    for (const { node, left, top } of survivors) {
      expect(node).toBeInTheDocument()
      expect([node.style.left, node.style.top]).toEqual([left, top])
    }

    // Clear the field before any replacement is due. Only active play counts toward the delay.
    for (let i = 0; i < survivors.length; i++) hitTarget()
    await advance(450)
    fireEvent.click(button('Pause'))
    await advance(60000)
    fireEvent.click(button('Resume'))
    await advance(300)
    expect(screen.queryAllByLabelText(/^Monster: /)).toHaveLength(0)
    await advance(550)
    expect(monsters()[0]).toBeEnabled()
    expectHits(4)
  })

  it('ends the battle at zero hearts and lets the player leave without credit', async () => {
    const music = vi.spyOn(sound, 'setDefenseMusic')
    const { onVictory, onExit } = await start()
    hitTarget()
    await advance(60000)
    expect(screen.getByRole('dialog', { name: 'Battle lost' })).toHaveTextContent('All 10 words stay in your queue.')
    expect(screen.getByLabelText('0 hearts left')).toBeInTheDocument()
    expect(music).toHaveBeenLastCalledWith(0, false)
    expect(button('Pause')).toBeDisabled()
    expect(cannons().every(item => item.disabled)).toBe(true)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    fireEvent(document, new Event('visibilitychange'))
    hidden.mockReturnValue(false)
    await advance(60000)
    expect(screen.queryByRole('dialog', { name: 'Battle paused' })).not.toBeInTheDocument()
    expectHits(1)
    fireEvent.click(button('Leave battle'))
    expect(onVictory).not.toHaveBeenCalled()
    expect(onExit).toHaveBeenCalledOnce()
  })

  it('restarts the same ten words from the countdown with fresh hearts and no previous mistakes', async () => {
    const { onVictory, onExit } = await start()
    const { monster, cannon } = match()
    fireEvent.click(cannons().find(item => item !== cannon))
    fireEvent.click(monster)
    hitTarget()
    await advance(60000)
    fireEvent.click(button('Try again'))
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByLabelText('5 hearts left')).toBeInTheDocument()
    expectHits(0)
    expect(onVictory).not.toHaveBeenCalled()
    expect(onExit).not.toHaveBeenCalled()
    await advance(4000)
    await clearBattle()
    expect(screen.getByText('10 passed')).toBeInTheDocument()
    expect(screen.getByText('0 kept')).toBeInTheDocument()
    expect(onVictory).toHaveBeenCalledExactlyOnceWith(words.map(word => word.id))
  })

  it('reports one result per completed attempt and excludes pauses, retries and result screens from its timer', async () => {
    const onResult = vi.fn()
    const { onVictory } = await start(words, 'learning', onResult)
    hitTarget()
    fireEvent.click(button('Pause'))
    await advance(60000)
    expect(onResult).not.toHaveBeenCalled()
    fireEvent.click(button('Resume'))
    await advance(60000)
    expect(onResult).toHaveBeenCalledOnce()
    const [loss] = onResult.mock.calls[0]
    expect(loss).toMatchObject({ won: false, bestCombo: 1, passedIds: [] })
    expect(loss.misses.reduce((total, item) => total + item.count, 0)).toBe(5)
    expect(loss.elapsedMs).toBeGreaterThan(0)
    expect(loss.elapsedMs).toBeLessThan(60000)
    fireEvent.click(button('Try again'))
    await advance(4000)
    await clearBattle()
    await advance(60000)
    fireEvent.click(button('Continue'))
    expect(onResult).toHaveBeenCalledTimes(2)
    expect(onResult.mock.calls[1][0]).toMatchObject({
      won: true, passedIds: words.map(word => word.id), bestCombo: 30, misses: [],
    })
    expect(onResult.mock.calls[1][0].elapsedMs).toBeLessThan(20000)
    expect(onVictory).not.toHaveBeenCalled()
  })

  it('keeps only the missed target after a correction and counts mastery among clean passes', async () => {
    const sounds = vi.spyOn(sound, 'playGameSound')
    const cards = words.map(word => ({ ...word, pendingDefense: 'review', successStreak: 2 }))
    const { onVictory } = await start(cards, 'review')
    const { monster, cannon, word } = match()
    fireEvent.click(cannons().find(item => item !== cannon))
    fireEvent.click(monster)
    expect(sounds).not.toHaveBeenCalledWith('mastered')
    await clearBattle()
    expect(sounds).toHaveBeenLastCalledWith('mastered')
    expect(onVictory).toHaveBeenCalledExactlyOnceWith(cards.filter(item => item.id !== word.id).map(item => item.id))
    const result = within(screen.getByRole('dialog', { name: 'Battle won' }))
    expect(result.getByText('9 passed')).toBeInTheDocument()
    expect(result.getByText('9 newly mastered')).toBeInTheDocument()
    expect(result.getByText('1 kept')).toBeInTheDocument()
    expect(result.getByRole('listitem')).toHaveTextContent(word.german)
  })

  it('can defend the wall but keep every word if none were answered cleanly', async () => {
    const { onVictory } = await start()
    await clearBattle(true)
    expect(screen.getByText('0 passed')).toBeInTheDocument()
    expect(screen.getByText('10 kept')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(10)
    expect(onVictory).toHaveBeenCalledExactlyOnceWith([])
  })

  it('freezes the battlefield while paused and allows leaving without credit', async () => {
    const music = vi.spyOn(sound, 'setDefenseMusic')
    const onResult = vi.fn()
    const { onVictory, onExit } = await start(words, 'learning', onResult)
    expect(music).toHaveBeenLastCalledWith(1, false)
    const target = monsters()[0]
    const { left, top } = target.style
    const initialTargets = monsters().map(item => item.getAttribute('aria-label'))
    fireEvent.click(button('Pause'))
    expect(music).toHaveBeenLastCalledWith(0, false)
    expect(screen.getByRole('switch', { name: 'Battle music' })).toBeChecked()
    await advance(60000)
    expect([target.style.left, target.style.top]).toEqual([left, top])
    fireEvent.click(button('Resume'))
    expect(music).toHaveBeenLastCalledWith(1, false)
    expect(monsters().map(item => item.getAttribute('aria-label'))).toEqual(initialTargets)
    await advance(1200)
    expect(target.style.left).not.toBe(left)
    expect(target.style.top).not.toBe(top)
    expectHits(0)
    fireEvent.click(button('Pause'))
    fireEvent.click(button('Leave battle'))
    expect(onExit).toHaveBeenCalledOnce()
    expect(onVictory).not.toHaveBeenCalled()
    expect(onResult).not.toHaveBeenCalled()
  })

  it('waits for the player to resume after switching away from the tab', async () => {
    await start()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    fireEvent(document, new Event('visibilitychange'))
    await advance(20000)
    hidden.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    fireEvent.click(button('Resume'))
    expectHits(0)
    expect(monsters()).toHaveLength(4)
  })

  it('accepts rapid taps in either order and awards victory once after all ten words in all three waves', async () => {
    const cannonSound = vi.spyOn(sound, 'playCannonShot')
    const music = vi.spyOn(sound, 'setDefenseMusic')
    const { onVictory, onExit } = await start()
    for (let wave = 1; wave <= 3; wave++) {
      const seen = new Set()
      for (let hit = 0; hit < 10; hit++) {
        expect(onVictory).not.toHaveBeenCalled()
        expectHits((wave - 1) * 10 + hit)
        if (wave === 3 && hit === 4) {
          expect(screen.getByText('Frenzy time!')).toBeInTheDocument()
          expect(monsters()).toHaveLength(1)
          await advance(1250)
          expect(monsters().length).toBeGreaterThan(1)
        }
        if (!screen.queryAllByLabelText(/^Monster: /).length) await advance(1250)
        seen.add(hitTarget(wave, hit % 2 === 1).id)
      }
      expect(seen.size).toBe(10)
      await advance(2000)
    }
    expect(onVictory).toHaveBeenCalledExactlyOnceWith(words.map(word => word.id))
    expect(cannonSound).toHaveBeenCalledTimes(30)
    expect(cannonSound).toHaveBeenLastCalledWith(true, 30)
    expect(music).toHaveBeenCalledWith(3, true)
    expect(music).toHaveBeenLastCalledWith(0, false)
    expect(onExit).not.toHaveBeenCalled()
    fireEvent.click(button('Continue'))
    expect(onExit).toHaveBeenCalledOnce()
    expect(onVictory).toHaveBeenCalledOnce()
  })
})
