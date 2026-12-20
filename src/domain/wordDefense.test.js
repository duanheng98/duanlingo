import { describe, expect, it } from 'vitest'
import { advanceBattle, createBattle, enemyProgress, fireAt, nextWave } from './wordDefense.js'

const words = Array.from({ length: 10 }, (_, i) => ({
  id: i % 2 ? String(i) : i,
  german: `Wort ${i}`,
  english: `word ${i}`,
}))
const inOrder = () => 0.999
const start = () => createBattle(words, inOrder)
const slot = (state, id) => state.weapons.findIndex(word => word.id === id)
const hit = (state, enemy = state.enemies[0]) => fireAt(state, slot(state, enemy.id), enemy.id, inOrder)
const deadline = enemy => enemy.bornAt + enemy.duration

describe('Word Defense', () => {
  it('requires a full batch of distinct cards', () => {
    expect(() => createBattle(words.slice(1))).toThrow(RangeError)
    expect(() => createBattle([...words.slice(1), words[1]])).toThrow(RangeError)
  })

  it('requires every word once per wave and keeps six weapons, stable active matches and unique spawns', () => {
    let state = start()
    const seen = new Set()
    for (let wave = 1; wave <= 3; wave++) {
      expect(state.wave).toBe(wave)
      expect(state.enemies.map(enemy => enemy.lane)).toEqual(wave === 1 ? [0, 1, 3, 4] : [0, 1, 2, 3, 4])
      expect(state.enemies.map(deadline).sort((a, b) => b - a)).toEqual(
        state.enemies.map((_, i) => [14000, 12000, 10000][wave - 1] - i * 1500),
      )
      expect(state.enemies.every(enemy => !state.recent.includes(enemy.id))).toBe(true)
      const defeated = new Set()
      for (let i = 0; i < 10; i++) {
        expect(state.phase).toBe('playing')
        expect(state.frenzy).toBe(wave === 3 && i >= 4)
        const capacity = state.frenzy ? 6 : wave === 1 ? 4 : 5
        const count = Math.min(capacity, 10 - i)
        expect(state.enemies).toHaveLength(count)
        expect(new Set(state.enemies.map(enemy => enemy.lane)).size).toBe(count)
        expect(new Set(state.weapons.map(word => word.id)).size).toBe(6)
        expect(state.enemies.every(enemy => slot(state, enemy.id) >= 0)).toBe(true)
        expect(state.enemies.every(enemy => deadline(enemy) >= 4000)).toBe(true)
        const [target, ...survivors] = state.enemies
        defeated.add(target.id)
        seen.add(target.spawn)
        const after = hit(state)
        for (const other of survivors) expect(slot(after, other.id)).toBe(slot(state, other.id))
        state = after
      }
      expect(defeated).toEqual(new Set(words.map(word => word.id)))
      expect(state.hits).toBe(10 * wave)
      expect(state.phase).toBe(wave === 3 ? 'victory' : 'intermission')
      expect(advanceBattle(state, 30000)).toBe(state)
      expect(fireAt(state, 0, words[0].id)).toBe(state)
      state = nextWave(state, inOrder)
    }
    expect(seen.size).toBe(30)
    expect(state).toMatchObject({ phase: 'victory', hearts: 5, hits: 30, misses: 0, bestCombo: 30 })
  })

  it('leaves a missed target available, ignores stale input and never edits the previous battle', () => {
    const initial = start()
    const before = structuredClone(initial)
    const state = hit(initial)
    expect(initial).toEqual(before)
    const [target, other] = state.enemies
    expect(nextWave(state)).toBe(state)
    expect(fireAt(state, 6, target.id)).toBe(state)
    expect(fireAt(state, 0, initial.enemies[0].id)).toBe(state)
    const wrong = fireAt(state, slot(state, other.id), target.id)
    expect(wrong).toEqual({ ...state, combo: 0, misses: 1 })
    expect(hit(wrong)).toMatchObject({ hits: 2, combo: 1, bestCombo: 1, hearts: 5 })
  })

  it('drops one heart exactly at the deadline and sends the escaped word to the back', () => {
    const state = hit(start())
    const first = state.enemies.find(enemy => deadline(enemy) === 9500)
    expect(enemyProgress(first, first.bornAt - 1)).toBe(0)
    expect(enemyProgress(first, first.bornAt + 7000)).toBe(0.5)
    expect(enemyProgress(first, 9501)).toBe(1)
    const safe = advanceBattle(state, 9499, inOrder)
    expect(safe.hearts).toBe(5)
    const breach = advanceBattle(safe, 1, inOrder)
    expect(breach).toMatchObject({ time: 9500, hearts: 4, hits: 1, combo: 0, bestCombo: 1, misses: 1 })
    expect(breach.queue.at(-1)).toBe(first.word)
    expect(breach.enemies.some(enemy => enemy.id === first.id)).toBe(false)
  })

  it('respawns a lone escaped word with a fresh identity and a full timer', () => {
    let state = start()
    for (let i = 0; i < 9; i++) state = hit(state)
    const [first] = state.enemies
    const breach = advanceBattle(state, deadline(first), inOrder)
    expect(breach.enemies[0].spawn).not.toBe(first.spawn)
    expect(breach.enemies[0]).toMatchObject({ id: first.id, bornAt: breach.time })
    expect(hit(breach)).toMatchObject({ phase: 'intermission', hearts: 4, hits: 10 })
  })

  it('lets a waiting word spawn before a retry even if it shares a visible answer', () => {
    const deck = words.map((word, i) => i < 4 ? word : { ...word, english: words[0].english })
    const breach = advanceBattle(createBattle(deck, inOrder), 9500, inOrder)
    expect(breach.queue.at(-1)).toBe(deck[3])
    expect(breach.enemies.at(-1).word).toBe(deck[4])
  })

  it('handles slow frames consistently and allows finishing in untimed practice after five breaches', () => {
    const state = hit(start())
    const slow = advanceBattle(state, 120000, inOrder)
    let fast = state
    for (let frame = 0; frame < 120; frame++) fast = advanceBattle(fast, 1000, inOrder)
    expect(slow).toEqual(fast)
    expect(slow).toMatchObject({ hearts: 0, hits: 1, misses: 5 })
    for (let i = 1; i < 30; i++) {
      fast = nextWave(fast, inOrder)
      expect(advanceBattle(fast, 30000)).toBe(fast)
      fast = hit(fast)
    }
    expect(fast).toMatchObject({ phase: 'victory', hearts: 0, hits: 30, misses: 5 })
  })

  it('prefers distinct labels and accepts a valid alternate translation without moving another active answer', () => {
    const deck = [
      { id: 0, german: 'die Bank', english: 'bank' },
      { id: 1, german: 'die Sitzbank', english: 'bench' },
      { id: 2, german: 'die Bank', english: 'bench' },
      ...words.slice(3),
    ]
    const state = createBattle(deck, inOrder)
    expect(state.enemies.map(enemy => enemy.id)).toEqual([0, 1, '3', 4])
    expect(new Set(state.weapons.map(word => word.english)).size).toBe(6)
    const bench = slot(state, 1)
    const after = fireAt(state, bench, 0, inOrder)
    expect(after.hits).toBe(1)
    expect(slot(after, 1)).toBe(bench)
  })

  it('allows every identical visible answer or prompt, even if labels cannot be made unique', () => {
    const deck = words.map(word => ({ ...word, english: 'the same' }))
    let state = createBattle(deck, inOrder)
    for (let i = 0; i < 10; i++) state = fireAt(state, 0, state.enemies[0].id, inOrder)
    state = nextWave(state, inOrder)
    const alternate = slot(state, state.enemies[1].id)
    expect(fireAt(state, alternate, state.enemies[0].id, inOrder)).toMatchObject({ hits: 11, misses: 0 })
  })

  it('distinguishes capitalized and lowercase German prompts', () => {
    const state = createBattle([
      { id: 0, german: 'Sie', english: 'you (formal)' },
      { id: 1, german: 'sie', english: 'she' },
      ...words.slice(2),
    ], inOrder)
    expect(fireAt(state, slot(state, 1), 0)).toMatchObject({ hits: 0, misses: 1 })
  })
})
