import { describe, expect, it } from 'vitest'
import {
  buildListeningCloze,
  getListeningClozeEntries,
  getListeningClozeOptionCount,
} from './listeningCloze.js'

describe('buildListeningCloze', () => {
  it('masks a whole target regardless of casing while preserving punctuation', () => {
    const card = { id: 1, german: 'Hallo', example: 'Hallo, wie geht es dir?' }

    expect(buildListeningCloze(card)).toMatchObject({
      answerText: 'Hallo',
      audioParts: [
        { type: 'tone' },
        { type: 'speech', text: ', wie geht es dir?' },
      ],
      example: 'Hallo, wie geht es dir?',
      maskedText: '_____, wie geht es dir?',
      occurrences: 1,
    })
  })

  it('keeps a noun article and masks only the noun', () => {
    const card = {
      id: 2,
      german: 'der Hund',
      article: 'der',
      partOfSpeech: 'noun',
      example: 'Der Hund bellt.',
    }

    expect(buildListeningCloze(card)).toMatchObject({
      answerText: 'Hund',
      audioParts: [
        { type: 'speech', text: 'Der' },
        { type: 'tone' },
        { type: 'speech', text: 'bellt.' },
      ],
      maskedText: 'Der _____ bellt.',
    })
  })

  it('uses a recognized leading noun article when legacy data has no article field', () => {
    const card = {
      id: 3,
      german: 'das Wasser',
      partOfSpeech: 'n',
      example: 'Ein Glas Wasser, bitte.',
    }

    expect(buildListeningCloze(card)?.answerText).toBe('Wasser')
  })

  it('masks every occurrence so a repeated answer is never spoken', () => {
    const result = buildListeningCloze({
      id: 4,
      german: 'Casa',
      example: 'Mi casa es tu casa.',
    })

    expect(result).toMatchObject({
      audioParts: [
        { type: 'speech', text: 'Mi' },
        { type: 'tone' },
        { type: 'speech', text: 'es tu' },
        { type: 'tone' },
      ],
      maskedText: 'Mi _____ es tu _____.',
      occurrences: 2,
    })
    expect(JSON.stringify(result.audioParts)).not.toMatch(/casa|bla/i)
  })

  it('does not match a target hidden inside a longer word', () => {
    expect(buildListeningCloze({ german: 'rot', example: 'Das Brot ist frisch.' })).toBeNull()
  })

  it('safely matches punctuation that has meaning in a regular expression', () => {
    const result = buildListeningCloze({ german: 'C++', example: 'Ich lerne C++.' })

    expect(result?.maskedText).toBe('Ich lerne _____.')
  })

  it('returns null instead of guessing an inflected or missing target', () => {
    expect(buildListeningCloze({ german: 'trinken', example: 'Ich trinke Kaffee.' })).toBeNull()
    expect(buildListeningCloze({ german: 'Hund', example: '' })).toBeNull()
  })

  it('filters unusable cards without mutating the vocabulary list', () => {
    const usable = { id: 1, german: 'Hund', example: 'Der Hund bellt.' }
    const unusable = { id: 2, german: 'trinken', example: 'Ich trinke Kaffee.' }
    const vocab = [usable, unusable]

    expect(getListeningClozeEntries(vocab).map(entry => entry.card.id)).toEqual([1])
    expect(vocab).toEqual([usable, unusable])
  })

  it('counts unique usable answers for a four-option round', () => {
    const vocab = [
      { german: 'Hund', example: 'Der Hund bellt.' },
      { german: 'hund', example: 'Ein hund läuft.' },
      { german: 'Katze', example: 'Die Katze schläft.' },
      { german: 'essen', example: 'Wir essen.' },
      { german: 'trinken', example: 'Ich trinke.' },
      { german: 'Haus', example: 'Das Haus ist alt.', isDeleted: true },
    ]

    expect(getListeningClozeOptionCount(vocab)).toBe(3)
  })
})
