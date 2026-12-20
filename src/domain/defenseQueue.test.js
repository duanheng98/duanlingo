import { describe, expect, it } from 'vitest'
import { collectDefenseWord, defenseWords, finishDefenseBatch } from './defenseQueue.js'

const words = Array.from({ length: 14 }, (_, id) => ({ id, german: 'Wort ' + id, english: 'Word ' + id }))
const ids = words.map(word => word.id)

describe('Word Defense collection', () => {
  it('keeps distinct completed words in order by mode and does not backfill old words', () => {
    const deck = { words }
    expect(defenseWords(deck, 'learning')).toEqual([])
    const collected = [8, 3, 8, 0].reduce((d, id) => collectDefenseWord(d, 'learning', id), deck)
    const mixed = collectDefenseWord(collected, 'review', 3)
    expect(defenseWords(mixed, 'learning')).toEqual([words[8], words[3], words[0]])
    expect(defenseWords(mixed, 'review')).toEqual([words[3]])
    expect(collectDefenseWord(mixed, 'hell', 1)).toBe(mixed)
    expect(deck).toEqual({ words })
  })

  it('uses the latest translations, skips removed or incomplete words, and preserves overflow', () => {
    const edited = { ...words[3], english: 'edited' }
    const deck = {
      words: [edited, { ...words[1], isDeleted: true }, { ...words[2], english: '' }, ...words.slice(4)],
      defense: { learning: [...ids, 3], review: [1, 3] },
    }
    const eligible = defenseWords(deck, 'learning')
    expect(eligible).toEqual([edited, ...words.slice(4)])
    const result = finishDefenseBatch(deck, 'learning', eligible.slice(0, 10).map(word => word.id))
    expect(result.defense).toEqual({ learning: [13], review: [1, 3] })
    expect(result.words).toBe(deck.words)
  })
})
