import { describe, expect, it } from 'vitest'
import { isSpellingAnswerCorrect } from './spelling.js'

const phraseOptions = { partOfSpeech: 'phrase' }

describe('isSpellingAnswerCorrect', () => {
  it('keeps the existing case-insensitive and whitespace-insensitive matching', () => {
    expect(isSpellingAnswerCorrect('  SOWOHL   ALS AUCH ', 'sowohl als auch')).toBe(true)
    expect(isSpellingAnswerCorrect('Arbeits vertrag', 'Arbeitsvertrag')).toBe(true)
  })

  it.each([
    'sowohl ... als auch',
    'sowohl...als auch',
    'sowohl . . . als auch',
    'sowohl … als auch',
    'sowohl als auch',
  ])('accepts %j for an ellipsis-placeholder phrase', (input) => {
    expect(isSpellingAnswerCorrect(input, 'sowohl ... als auch', phraseOptions)).toBe(true)
  })

  it('treats ASCII and Unicode ellipses in the target as the same placeholder', () => {
    expect(isSpellingAnswerCorrect('sowohl ... als auch', 'sowohl … als auch', phraseOptions)).toBe(true)
    expect(isSpellingAnswerCorrect('sowohl als auch', 'sowohl … als auch', phraseOptions)).toBe(true)
  })

  it('supports every placeholder in phrases that contain more than one', () => {
    expect(isSpellingAnswerCorrect('je, desto', 'je ..., desto ...', phraseOptions)).toBe(true)
    expect(isSpellingAnswerCorrect('je …, desto …', 'je ..., desto ...', phraseOptions)).toBe(true)
  })

  it('still requires non-placeholder punctuation', () => {
    expect(isSpellingAnswerCorrect('nicht nur, sondern auch', 'nicht nur ..., sondern auch', phraseOptions)).toBe(true)
    expect(isSpellingAnswerCorrect('nicht nur sondern auch', 'nicht nur ..., sondern auch', phraseOptions)).toBe(false)
  })

  it('rejects misspellings, changed word order, and non-placeholder dot counts', () => {
    expect(isSpellingAnswerCorrect('sowol als auch', 'sowohl ... als auch', phraseOptions)).toBe(false)
    expect(isSpellingAnswerCorrect('als auch sowohl', 'sowohl ... als auch', phraseOptions)).toBe(false)
    expect(isSpellingAnswerCorrect('sowohl .. als auch', 'sowohl ... als auch', phraseOptions)).toBe(false)
    expect(isSpellingAnswerCorrect('... sowohl als auch', 'sowohl ... als auch', phraseOptions)).toBe(false)
    expect(isSpellingAnswerCorrect('sowohl ... als ... auch', 'sowohl ... als auch', phraseOptions)).toBe(false)
    expect(isSpellingAnswerCorrect('sowohl ...... als auch', 'sowohl ... als auch', phraseOptions)).toBe(false)
    expect(isSpellingAnswerCorrect('sowohl ⋯ als auch', 'sowohl ... als auch', phraseOptions)).toBe(false)
    expect(isSpellingAnswerCorrect('sowohl etwas als auch', 'sowohl ... als auch', phraseOptions)).toBe(false)
  })

  it('does not make an ellipsis optional for non-phrase vocabulary', () => {
    expect(isSpellingAnswerCorrect('weiter', 'weiter ...', { partOfSpeech: 'adverb' })).toBe(false)
  })

  it('does not make punctuation optional for ordinary vocabulary targets', () => {
    expect(isSpellingAnswerCorrect('E Mail', 'E-Mail')).toBe(false)
    expect(isSpellingAnswerCorrect('Email', 'E-Mail')).toBe(false)
  })

  it('safely rejects empty or non-string targets and inputs', () => {
    expect(isSpellingAnswerCorrect('', '')).toBe(false)
    expect(isSpellingAnswerCorrect(null, 'lernen')).toBe(false)
    expect(isSpellingAnswerCorrect('lernen', null)).toBe(false)
  })
})
