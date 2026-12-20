import { describe, expect, it } from 'vitest'
import { advanceBattle, createBattle, enemyProgress, fireAt, MONSTER_SPACING, nextWave } from './wordDefense.js'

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
const withTarget = state => state.enemies.length ? state : advanceBattle(state, 1200, inOrder)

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
      const attackTimes = state.enemies.map(enemy => deadline(enemy) - state.time).sort((a, b) => a - b)
      expect(attackTimes.slice(0, 2)).toEqual([[9500, 11000], [6000, 7500], [4000, 5500]][wave - 1])
      expect(attackTimes.slice(1).every((time, index) => time - attackTimes[index] >= 1500)).toBe(true)
      for (const front of state.enemies.filter(enemy => enemy.lane >= 3)) {
        const rear = state.enemies.find(enemy => enemy.lane === front.lane - 3)
        expect(enemyProgress(front, state.time) - enemyProgress(rear, state.time)).toBeGreaterThanOrEqual(MONSTER_SPACING)
      }
      expect(state.enemies.every(enemy => !state.recent.includes(enemy.id))).toBe(true)
      const defeated = new Set()
      for (let i = 0; i < 10; i++) {
        state = withTarget(state)
        expect(state.phase).toBe('playing')
        expect(state.frenzy).toBe(wave === 3 && i >= 4)
        const capacity = state.frenzy ? 6 : wave === 1 ? 4 : 5
        const count = Math.min(capacity, 10 - i)
        const reserved = [...state.enemies, ...state.waiting]
        expect(reserved).toHaveLength(count)
        expect(new Set(reserved.map(item => item.word.id)).size).toBe(count)
        expect(new Set(state.enemies.map(enemy => enemy.lane)).size).toBe(state.enemies.length)
        expect(new Set(state.weapons.map(word => word.id)).size).toBe(6)
        expect(reserved.every(item => slot(state, item.word.id) >= 0)).toBe(true)
        expect(state.enemies.every(enemy => deadline(enemy) - state.time >= 4000)).toBe(true)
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

  it.each([[0, 800], [0.5, 1000], [0.999, 1200]])('delays a reinforcement until it can start a full approach (%s)', (roll, delay) => {
    const state = advanceBattle(start(), 3100)
    const target = state.enemies[0]
    const shot = fireAt(state, slot(state, target.id), target.id, () => roll)
    const before = advanceBattle(shot, delay - 1)
    expect(before.enemies).toEqual(shot.enemies)
    expect(before.enemies).toHaveLength(3)
    const after = advanceBattle(before, 1)
    expect(after.weapons).toBe(shot.weapons)
    expect(after.enemies.slice(0, -1)).toEqual(shot.enemies)
    const fresh = after.enemies.at(-1)
    expect(fresh).toMatchObject({ bornAt: after.time, duration: 14000, word: shot.waiting[0].word })
    expect(enemyProgress(fresh, after.time)).toBe(0)
  })

  it('keeps the follower moving at constant speed and holds the replacement until it fits', () => {
    const state = advanceBattle(start(), 2000)
    const [, follower, , front] = state.enemies
    const shot = fireAt(state, slot(state, front.id), front.id, () => 0)
    const lead = shot.enemies[1]
    expect(lead).toBe(follower)
    const step = enemyProgress(follower, state.time) - enemyProgress(follower, state.time - 300)
    for (let time = shot.time; time <= shot.time + 2400; time += 300) {
      expect(enemyProgress(lead, time + 300) - enemyProgress(lead, time)).toBeCloseTo(step)
    }
    const entryTime = deadline(lead) - 14000 * (1 - MONSTER_SPACING)
    const before = advanceBattle(shot, entryTime - shot.time - 1)
    expect(before.enemies).toHaveLength(3)
    const after = advanceBattle(before, 1)
    expect(after.enemies).toHaveLength(4)
    const fresh = after.enemies.at(-1)
    expect(fresh.bornAt).toBe(after.time)
    expect(enemyProgress(lead, after.time)).toBeGreaterThanOrEqual(MONSTER_SPACING)
    expect(1 - enemyProgress(fresh, deadline(lead))).toBeCloseTo(MONSTER_SPACING)
  })

  it('does not retime the follower when its lead breaches the wall', () => {
    const state = advanceBattle(start(), 9499)
    const rear = state.enemies[1]
    const breach = advanceBattle(state, 1)
    expect(breach.hearts).toBe(4)
    expect(breach.enemies[1]).toBe(rear)
    expect(advanceBattle(breach, 1300).enemies[1]).toBe(rear)
  })

  it('prefers an empty column, but never uses an earlier hit to refill a just-cleared spot instantly', () => {
    const state = start()
    const [left, right, frontLeft] = state.enemies
    const emptied = hit(hit(hit(state, right), left), frontLeft)
    const entry = advanceBattle(emptied, 1200)
    expect(entry.enemies.at(-1).lane % 3).toBe(0)
    const later = hit(advanceBattle(hit(state, left), 1100), frontLeft)
    expect(advanceBattle(later, 799).enemies).toHaveLength(2)
    expect(advanceBattle(later, 800).enemies).toHaveLength(3)
  })

  it('staggers rapid hits and the sixth Frenzy monster, giving every new spawn a clear entrance', () => {
    let state = start()
    for (let i = 0; i < 20; i++) state = hit(withTarget(nextWave(state, inOrder)))
    state = nextWave(state, inOrder)
    for (let i = 0; i < 4; i++) state = hit(state, state.enemies.at(-1))
    expect(state).toMatchObject({ wave: 3, frenzy: true, hits: 24 })
    expect(state.enemies).toHaveLength(1)
    expect(state.waiting).toHaveLength(5)
    const initial = state.spawn
    const arrivals = []
    for (let i = 0; i < 65; i++) {
      state = advanceBattle(state, 100)
      for (const enemy of state.enemies) {
        if (enemy.spawn > initial && !arrivals.includes(enemy.bornAt)) {
          expect(enemy.duration).toBe(10000)
          expect(enemyProgress(enemy, enemy.bornAt)).toBe(0)
          arrivals.push(enemy.bornAt)
        }
        const front = state.enemies.find(other => other.lane % 3 === enemy.lane % 3 && other.bornAt < enemy.bornAt)
        if (front) {
          const gap = enemyProgress(front, state.time) - enemyProgress(enemy, state.time)
          expect(gap).toBeGreaterThanOrEqual(MONSTER_SPACING - 1e-9)
        }
      }
    }
    expect(state.enemies).toHaveLength(6)
    expect(arrivals).toHaveLength(5)
    expect(arrivals.slice(1).every((time, index) => time - arrivals[index] >= 180)).toBe(true)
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
    expect(enemyProgress(first, first.bornAt + first.duration / 2)).toBe(0.5)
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
    for (let i = 0; i < 9; i++) state = hit(withTarget(state))
    state = withTarget(state)
    const [first] = state.enemies
    const breach = advanceBattle(state, deadline(first) - state.time, inOrder)
    expect(breach.enemies).toHaveLength(0)
    const retry = withTarget(breach)
    expect(retry.enemies[0].spawn).not.toBe(first.spawn)
    expect(retry.enemies[0]).toMatchObject({ id: first.id, bornAt: retry.time })
    expect(hit(retry)).toMatchObject({ phase: 'intermission', hearts: 4, hits: 10 })
  })

  it('lets a waiting word spawn before a retry even if it shares a visible answer', () => {
    const deck = words.map((word, i) => i < 4 ? word : { ...word, english: words[0].english })
    const breach = advanceBattle(createBattle(deck, inOrder), 9500, inOrder)
    expect(breach.queue.at(-1)).toBe(deck[3])
    expect(advanceBattle(breach, 1200).enemies.at(-1).word).toBe(deck[4])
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
      const frozen = fast.frozenAt
      fast = advanceBattle(fast, 30000)
      expect(fast.frozenAt).toBe(frozen)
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
    for (let i = 0; i < 10; i++) {
      state = withTarget(state)
      state = fireAt(state, 0, state.enemies[0].id, inOrder)
    }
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
