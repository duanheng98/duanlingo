import { DEFENSE_BATCH_SIZE } from './defenseQueue.js'

const WEAPON_COUNT = 6
const WAVES = [
  { duration: 14000, lanes: [0, 1, 3, 4] },
  { duration: 12000, lanes: [0, 1, 2, 3, 4] },
  { duration: 10000, lanes: [0, 1, 2, 3, 4] },
]

const shuffled = (words, random) => {
  const result = [...words]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const previous = result[i]
    result[i] = result[j]
    result[j] = previous
  }
  return result
}

// Case carries meaning in prompts such as "Sie" and "sie".
const label = text => text.trim().normalize().replace(/\s+/g, ' ')

// Accept any translation of the visible prompt in this batch, including
// homonyms. A player should never have to guess which card ID was intended.
const matches = (state, enemy, weapon) => {
  const german = label(state.wave === 1 ? enemy.word.german : weapon.german)
  const english = label(state.wave === 1 ? weapon.english : enemy.word.english)
  return state.words.some(word => label(word.german) === german && label(word.english) === english)
}

// Preserve the shuffled queue order where possible, preferring distinct
// labels on both sides. Even decks full of synonyms must stay playable.
const takeWord = (queue, shown, wave) => {
  const weapon = wave === 1 ? 'english' : 'german'
  const prompt = wave === 1 ? 'german' : 'english'
  const unique = (word, key) => !shown.some(other => label(other[key]) === label(word[key]))
  let index = queue.findIndex(word => unique(word, weapon) && unique(word, prompt))
  if (index < 0) index = queue.findIndex(word => unique(word, weapon))
  if (index < 0) index = queue.findIndex(word => unique(word, prompt))
  return queue.splice(Math.max(0, index), 1)[0]
}

const reload = (state, enemies, random) => {
  const needed = enemies.map(enemy => enemy.word)
  const spare = shuffled(state.words.filter(word => !needed.some(item => item.id === word.id)), random)
  while (needed.length < WEAPON_COUNT) needed.push(takeWord(spare, needed, state.wave))

  // Keep the weapons of surviving targets in place, even when a player
  // fired one of them at a different target with an equivalent translation.
  const keep = new Set(state.enemies.map(enemy => enemy.id))
  const replacements = shuffled(needed.filter(word => !keep.has(word.id)), random)
  return Array.from({ length: WEAPON_COUNT }, (_, index) => {
    const current = state.weapons[index]
    return keep.has(current?.id) ? current : replacements.pop()
  })
}

export const enemyProgress = (enemy, time) =>
  Math.max(0, Math.min(1, (time - enemy.bornAt) / enemy.duration))

// Stagger arrivals, even during rapid fire. Prefer the top of the field,
// never giving a new target less than four seconds to reach the wall.
const birthTime = (time, duration, enemies) => {
  let best = time
  let widest = -1
  for (let offset = 0; offset <= duration - 4000; offset += 250) {
    const candidate = time - offset
    const spacing = Math.min(...enemies.map(enemy => Math.abs(enemy.bornAt - candidate)))
    if (spacing >= 1500) return candidate
    if (spacing > widest) {
      widest = spacing
      best = candidate
    }
  }
  return best
}

const fillField = (state, random, escaped = null) => {
  const { duration, lanes } = WAVES[state.wave - 1]
  // Don't let a just-escaped word jump ahead of the waiting queue, even
  // when its labels would be less ambiguous than the other choices.
  const retryNow = escaped && !state.queue.length
  const queue = retryNow ? [escaped] : [...state.queue]
  const enemies = [...state.enemies]
  const frenzy = state.wave === WAVES.length && WAVES.length * DEFENSE_BATCH_SIZE - state.hits <= WEAPON_COUNT
  let spawn = state.spawn
  for (const lane of frenzy ? [...lanes, 5] : lanes) {
    if (!queue.length) break
    if (enemies.some(enemy => enemy.lane === lane)) continue
    const word = takeWord(queue, enemies.map(enemy => enemy.word), state.wave)
    const bornAt = birthTime(state.time, duration, enemies)
    enemies.push({ id: word.id, word, lane, bornAt, duration, spawn: ++spawn })
  }
  if (escaped && !retryNow) queue.push(escaped)
  return { ...state, queue, enemies, spawn, frenzy, weapons: reload(state, enemies, random) }
}

const startWave = (state, random) => {
  const queue = shuffled(state.words, random)
  // Let the player see other words before the last few defeated targets return.
  const recent = word => Number(state.recent.includes(word.id))
  queue.sort((a, b) => recent(a) - recent(b))
  return fillField({ ...state, wave: state.wave + 1, phase: 'playing', queue, enemies: [] }, random)
}

export const createBattle = (words, random = Math.random) => {
  const ids = words.map(word => word.id)
  if (words.length !== DEFENSE_BATCH_SIZE || ids.some(id => id == null) || new Set(ids).size !== words.length) {
    throw new RangeError('Word Defense requires ten distinct cards')
  }
  return startWave({
    words: [...words], wave: 0, hearts: 5, combo: 0, bestCombo: 0, hits: 0, misses: 0,
    time: 0, spawn: 0, weapons: [], recent: [],
  }, random)
}

export const nextWave = (state, random = Math.random) =>
  state.phase === 'intermission' ? startWave(state, random) : state

const miss = state => ({ ...state, combo: 0, misses: state.misses + 1 })

export const fireAt = (state, weaponIndex, enemyId, random = Math.random) => {
  if (state.phase !== 'playing' || !Number.isInteger(weaponIndex)) return state
  const enemy = state.enemies.find(item => item.id === enemyId)
  const weapon = state.weapons[weaponIndex]
  if (!enemy || !weapon) return state
  if (!matches(state, enemy, weapon)) return miss(state)

  const combo = state.combo + 1
  const next = {
    ...state,
    combo,
    bestCombo: Math.max(state.bestCombo, combo),
    hits: state.hits + 1,
    recent: [...state.recent.slice(-2), enemyId],
    enemies: state.enemies.filter(item => item !== enemy),
  }
  if (next.enemies.length || next.queue.length) return fillField(next, random)
  return { ...next, frenzy: false, phase: state.wave === WAVES.length ? 'victory' : 'intermission' }
}

export const advanceBattle = (state, elapsedMs, random = Math.random) => {
  if (state.phase !== 'playing' || !state.hearts || !Number.isFinite(elapsedMs) || elapsedMs <= 0) return state
  const until = state.time + elapsedMs
  let next = state
  // Resolve breaches in chronological order, independent of frame rate.
  while (next.hearts > 0) {
    const first = next.enemies.reduce((a, b) => a.bornAt < b.bornAt ? a : b)
    const deadline = first.bornAt + first.duration
    if (deadline > until) return { ...next, time: until }
    next = fillField({
      ...miss(next),
      time: deadline,
      hearts: next.hearts - 1,
      enemies: next.enemies.filter(enemy => enemy !== first),
    }, random, first.word)
  }
  // Out of hearts: freeze the clock, but all remaining words can still be hit.
  return next
}
