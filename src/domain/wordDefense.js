import { DEFENSE_BATCH_SIZE } from './defenseQueue.js'

const WEAPON_COUNT = 6
const WAVES = [
  { duration: 14000, lanes: [0, 1, 3, 4] },
  { duration: 12000, lanes: [0, 1, 2, 3, 4] },
  { duration: 11000, lanes: [0, 1, 2, 3, 4] },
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

const reload = (state, targets, random) => {
  const needed = targets.map(target => target.word)
  const spare = shuffled(state.words.filter(word => !needed.some(item => item.id === word.id)), random)
  while (needed.length < WEAPON_COUNT) needed.push(takeWord(spare, needed, state.wave))

  // Keep the weapons of surviving targets in place, even when a player
  // fired one of them at a different target with an equivalent translation.
  const keep = new Set(state.weapons.filter(current => needed.includes(current)).map(word => word.id))
  const replacements = shuffled(needed.filter(word => !keep.has(word.id)), random)
  return Array.from({ length: WEAPON_COUNT }, (_, index) => {
    const current = state.weapons[index]
    return keep.has(current?.id) ? current : replacements.pop()
  })
}

export const enemyProgress = (enemy, time) =>
  Math.max(0, Math.min(1, (time - enemy.bornAt) / enemy.duration))

// Fraction of the path reserved for a monster, its label and the gap below it.
export const MONSTER_SPACING = 0.4
const OPENING_STAGGER_MS = 1500
const MIN_DELAY_MS = 800
const MAX_DELAY_MS = 1200
const ENTRY_GAP_MS = 180
const deadline = enemy => enemy.bornAt + enemy.duration

const startWave = (state, random) => {
  const queue = shuffled(state.words, random)
  // Let the player see other words before the last few defeated targets return.
  const recent = word => Number(state.recent.includes(word.id))
  queue.sort((a, b) => recent(a) - recent(b))
  const wave = state.wave + 1
  const { lanes, duration } = WAVES[wave - 1]
  // Keep the first attacks on schedule. Give the opening rows enough time
  // to travel at one steady speed with a full target between their centers.
  const frontIndex = lanes.indexOf(3)
  const firstColumnTime = duration - frontIndex * OPENING_STAGGER_MS
  const openingDuration = Math.max(duration, Math.ceil(firstColumnTime / (1 - MONSTER_SPACING)))
  const enemies = []
  let spawn = state.spawn
  for (const [index, lane] of lanes.entries()) {
    const word = takeWord(queue, enemies.map(enemy => enemy.word), wave)
    const headStart = index >= frontIndex ? openingDuration - duration : 0
    const bornAt = state.time - index * OPENING_STAGGER_MS - headStart
    enemies.push({ id: word.id, word, lane, bornAt, duration: openingDuration, spawn: ++spawn })
  }
  return {
    ...state, wave, phase: 'playing', queue, enemies, spawn, waiting: [], openAt: [], frenzy: false,
    weapons: reload({ ...state, wave, weapons: [] }, enemies, random),
  }
}

export const createBattle = (words, random = Math.random) => {
  const ids = words.map(word => word.id)
  if (words.length !== DEFENSE_BATCH_SIZE || ids.some(id => id == null) || new Set(ids).size !== words.length) {
    throw new RangeError('Word Defense requires ten distinct cards')
  }
  return startWave({
    words: [...words], wave: 0, hearts: 5, combo: 0, bestCombo: 0, hits: 0, misses: 0,
    time: 0, spawn: 0, weapons: [], recent: [], missedIds: [], missCounts: new Map(),
  }, random)
}

export const nextWave = (state, random = Math.random) =>
  state.phase === 'intermission' ? startWave(state, random) : state

// A victory requires three hits per word. Only words with no wrong shots
// or breaches in this attempt can advance, even after a successful retry.
export const passedWordIds = state => state.phase === 'victory'
  ? state.words.map(word => word.id).filter(id => !state.missedIds.includes(id))
  : []

export const battleResult = state => ({
  won: state.phase === 'victory',
  passedIds: passedWordIds(state),
  bestCombo: state.bestCombo,
  elapsedMs: Math.round(state.time),
  misses: Array.from(state.missCounts, ([id, count]) => ({ id, count })),
})

const miss = (state, targetId) => {
  // Count every shot or breach against its target. A Map keeps IDs like 1 and '1' distinct.
  const missCounts = new Map(state.missCounts)
  missCounts.set(targetId, (missCounts.get(targetId) ?? 0) + 1)
  return {
    ...state,
    combo: 0,
    misses: state.misses + 1,
    missedIds: [...missCounts.keys()],
    missCounts,
  }
}

// Reserve the next word and its cannon on impact. The later entrance won't
// change any cannon labels while the player is aiming at another monster.
const removeEnemy = (state, target, random, escaped = false) => {
  const enemies = state.enemies.filter(enemy => enemy !== target)
  const waiting = [...state.waiting]
  const queue = [...state.queue]
  // An older pending reinforcement must not pop into a just-cleared column.
  const openAt = [...state.openAt]
  openAt[target.lane % 3] = state.time + MIN_DELAY_MS
  const frenzy = state.wave === WAVES.length && WAVES.length * DEFENSE_BATCH_SIZE - state.hits <= WEAPON_COUNT
  const capacity = frenzy ? WEAPON_COUNT : WAVES[state.wave - 1].lanes.length
  // Always give waiting words priority over a word that just breached the wall.
  if (escaped && !queue.length) queue.push(target.word)
  while (queue.length && enemies.length + waiting.length < capacity) {
    const word = takeWord(queue, [...enemies, ...waiting].map(item => item.word), state.wave)
    const readyAt = state.time + MIN_DELAY_MS + Math.round(random() * (MAX_DELAY_MS - MIN_DELAY_MS))
    waiting.push({ word, readyAt })
  }
  if (escaped && state.queue.length) queue.push(target.word)
  const weapons = waiting.length > state.waiting.length
    ? reload(state, [...enemies, ...waiting], random) : state.weapons
  return { ...state, enemies, queue, waiting, openAt, frenzy, weapons }
}

export const fireAt = (state, weaponIndex, enemyId, random = Math.random) => {
  if (state.phase !== 'playing' || !Number.isInteger(weaponIndex)) return state
  const enemy = state.enemies.find(item => item.id === enemyId)
  const weapon = state.weapons[weaponIndex]
  if (!enemy || !weapon) return state
  if (!matches(state, enemy, weapon)) return miss(state, enemy.id)

  const combo = state.combo + 1
  const next = removeEnemy({
    ...state,
    combo,
    bestCombo: Math.max(state.bestCombo, combo),
    hits: state.hits + 1,
    recent: [...state.recent.slice(-2), enemyId],
  }, enemy, random)
  if (next.enemies.length || next.waiting.length) return next
  return { ...next, frenzy: false, phase: state.wave === WAVES.length ? 'victory' : 'intermission' }
}

// Choose at entrance time, since another hit may have opened a better column.
// Prefer empty columns, then the one whose remaining monster is furthest away.
const nextEntry = state => {
  if (!state.waiting.length) return null
  const readyAt = Math.max(state.time, state.waiting[0].readyAt)
  const { duration } = WAVES[state.wave - 1]
  let best = null
  for (let column = 0; column < (state.wave === 1 ? 2 : 3); column++) {
    const group = state.enemies.filter(enemy => enemy.lane % 3 === column)
    if (group.length > 1) continue
    const [lead] = group
    // A reinforcement is at least as fast as the lead. They are closest
    // when the lead reaches the wall, so reserve the gap at that instant.
    const clearAt = lead ? deadline(lead) - duration * (1 - MONSTER_SPACING) : 0
    const time = Math.max(readyAt, state.openAt[column] ?? 0, clearAt)
    const distance = lead ? enemyProgress(lead, time) : Infinity
    if (!best || time < best.time || (time === best.time && distance > best.distance)) {
      const lane = lead?.lane === column ? column + 3 : column
      best = { lane, time, distance }
    }
  }
  return best
}

const enter = (state, { lane, time }) => {
  const [{ word }, ...waiting] = state.waiting
  if (waiting.length) {
    waiting[0] = { ...waiting[0], readyAt: Math.max(waiting[0].readyAt, time + ENTRY_GAP_MS) }
  }
  const spawn = state.spawn + 1
  const duration = WAVES[state.wave - 1].duration
  const enemy = { id: word.id, word, lane, bornAt: time, duration, spawn }
  return { ...state, time, waiting, spawn, enemies: [...state.enemies, enemy] }
}

export const advanceBattle = (state, elapsedMs, random = Math.random) => {
  if (state.phase !== 'playing' || !Number.isFinite(elapsedMs) || elapsedMs <= 0) return state
  const until = state.time + elapsedMs
  let next = state
  // Reinforcements can reach the wall before slower opening monsters.
  // Process events by deadline even during slow frames and empty fields.
  while (true) {
    const entry = nextEntry(next)
    const first = next.enemies.reduce((a, b) => !a || deadline(a) > deadline(b) ? b : a, null)
    const breachAt = first ? deadline(first) : Infinity
    if (entry && entry.time < breachAt && entry.time <= until) {
      next = enter(next, entry)
    } else if (breachAt <= until) {
      next = { ...miss(next, first.id), time: breachAt, hearts: next.hearts - 1 }
      if (!next.hearts) {
        return {
          ...next, phase: 'defeat', frenzy: false, waiting: [],
          enemies: next.enemies.filter(enemy => enemy !== first),
        }
      }
      next = removeEnemy(next, first, random, true)
    } else {
      return { ...next, time: until }
    }
  }
}
