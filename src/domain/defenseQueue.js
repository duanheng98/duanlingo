import { completeReview, completeStage } from './reviewSchedule.js'

export const DEFENSE_BATCH_SIZE = 10

// Resolve saved IDs against the current deck so edits and removals are live.
// Include newly migrated pending words after the existing queue, in deck order.
export const defenseWords = (deck, mode) => {
  if (mode !== 'learning' && mode !== 'review') return []
  const saved = deck?.defense?.[mode]
  const ids = new Set(Array.isArray(saved) ? saved : [])
  const available = new Map()
  for (const word of deck?.words ?? []) {
    if (word.pendingDefense !== mode && !ids.has(word.id)) continue
    if (word.isDeleted || word.id == null || !word.german?.trim() || !word.english?.trim()) continue
    available.set(word.id, word)
    ids.add(word.id)
  }
  return [...ids].map(id => available.get(id)).filter(Boolean)
}

const replaceQueue = (deck, mode, ids) => ({
  ...deck, defense: { ...deck.defense, [mode]: ids },
})

export const collectDefenseWord = (deck, mode, id) => {
  if (mode !== 'learning' && mode !== 'review') return deck
  const saved = deck.defense?.[mode]
  if (Array.isArray(saved) && saved.includes(id)) return deck
  const queue = defenseWords(deck, mode).map(word => word.id).filter(other => other !== id)
  return replaceQueue(deck, mode, [...queue, id])
}

// Consume only the IDs that passed all three waves and are still queued.
// Older versions already promoted their queued cards. Only a matching pending
// marker authorizes a level change, even if a card occurs in both queues.
export const finishDefenseBatch = (deck, mode, passedIds, now = Date.now()) => {
  const passed = new Set(passedIds)
  const queue = defenseWords(deck, mode)
  const remaining = []
  const promote = new Set()
  for (const word of queue) {
    if (!passed.has(word.id)) remaining.push(word.id)
    else if (word.pendingDefense === mode) promote.add(word.id)
  }
  if (remaining.length === queue.length) return deck
  const next = replaceQueue(deck, mode, remaining)
  if (!promote.size) return next
  const words = deck.words.map(word => {
    if (!promote.has(word.id)) return word
    const { pendingDefense, ...base } = word
    const changes = pendingDefense === 'learning' ? completeStage(0, now) : completeReview(word, now)
    return { ...base, ...changes }
  })
  return { ...next, words }
}
