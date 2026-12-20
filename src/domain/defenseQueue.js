// Only store word IDs in the deck. A card can belong to both queues, and
// edits to its spelling or translation should be reflected on the next launch.
export const DEFENSE_BATCH_SIZE = 10

export const defenseWords = (deck, mode) => {
  const ids = deck?.defense?.[mode]
  if (!Array.isArray(ids) || !ids.length) return []
  const available = new Map(deck.words.filter(word =>
    !word.isDeleted && word.id != null && word.german?.trim() && word.english?.trim()
  ).map(word => [word.id, word]))
  return [...new Set(ids)].map(id => available.get(id)).filter(Boolean)
}

const replaceQueue = (deck, mode, ids) => ({
  ...deck, defense: { ...deck.defense, [mode]: ids },
})

export const collectDefenseWord = (deck, mode, id) => {
  if (mode !== 'learning' && mode !== 'review') return deck
  const queue = defenseWords(deck, mode).map(word => word.id)
  if (queue.includes(id)) return deck
  return replaceQueue(deck, mode, [...queue, id])
}

// Remove only the ten IDs actually played, even if a cloud update changed
// the order or added more completed words while the battle was in progress.
export const finishDefenseBatch = (deck, mode, ids) => {
  const remaining = defenseWords(deck, mode).map(word => word.id).filter(id => !ids.includes(id))
  return replaceQueue(deck, mode, remaining)
}
