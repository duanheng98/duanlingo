import { describe, expect, it } from 'vitest'
import {
  MAX_CSV_ROWS,
  mergeImportedVocabulary,
  parseVocabularyCsv,
  VOCABULARY_CSV_HEADERS,
} from './vocabularyCsv.js'

const header = VOCABULARY_CSV_HEADERS.join(',')

describe('parseVocabularyCsv', () => {
  it('converts canonical CSV rows to the current normalized vocabulary shape without IDs', () => {
    const result = parseVocabularyCsv([
      header,
      'lernen,to learn,verb,Ich lerne Deutsch.',
      'freundlich,friendly,adjective,Sie ist freundlich.',
    ].join('\r\n'))

    expect(result.errors).toEqual([])
    expect(result.rowCount).toBe(2)
    expect(result.items).toHaveLength(2)
    expect(result.items[0]).toMatchObject({
      german: 'lernen',
      english: 'to learn',
      example: 'Ich lerne Deutsch.',
      partOfSpeech: 'verb',
      status: 0,
      familiarity: 0,
      isCustomized: true,
      isDeleted: false,
      learningProgress: { sentence: 0, select: 0, listening: 0, spelling: 0 },
      reviewProgress: { spelling: 0, select: 0, reverseSelect: 0, sentence: 0 },
      hellProgress: { spelling: 0, listening: 0 },
    })
    expect(result.items[0]).not.toHaveProperty('id')
  })

  it('supports a UTF-8 BOM, arbitrary header order, CRLF, and a missing final newline', () => {
    const result = parseVocabularyCsv(
      '\uFEFFexample,partOfSpeech,english,german\r\nDas Haus ist alt.,noun,house,das Haus',
    )

    expect(result.errors).toEqual([])
    expect(result.items[0]).toMatchObject({
      german: 'das Haus',
      english: 'house',
      example: 'Das Haus ist alt.',
      article: 'das',
      grammaticalGender: 'neuter',
      partOfSpeech: 'noun',
    })
  })

  it('handles quoted commas, escaped quotes, and embedded newlines', () => {
    const result = parseVocabularyCsv([
      header,
      'Hallo,Hello,phrase,"Er sagt, ""Hallo"".\nDann geht er."',
    ].join('\n'))

    expect(result.errors).toEqual([])
    expect(result.items[0]).toMatchObject({
      german: 'Hallo',
      english: 'Hello',
      partOfSpeech: 'phrase',
      example: 'Er sagt, "Hallo".\nDann geht er.',
    })
  })

  it('auto-detects semicolon-delimited files while treating commas as field content', () => {
    const result = parseVocabularyCsv([
      'german;english;partOfSpeech;example',
      'Hallo;Hello;phrase;Hallo, wie geht es dir?',
      'gehen;to go;verb;"Er sagt; dann gehe ich."',
    ].join('\r\n'))

    expect(result.errors).toEqual([])
    expect(result.items).toHaveLength(2)
    expect(result.items[0].example).toBe('Hallo, wie geht es dir?')
    expect(result.items[1].example).toBe('Er sagt; dann gehe ich.')
  })

  it('supports the Excel sep directive and keeps original CSV row numbers', () => {
    const result = parseVocabularyCsv(['\uFEFFsep=;',
      'example;german;english;partOfSpeech',
      'Ich gehe.;gehen;to go;verb',
      'Missing target.; ;translation;other',
    ].join('\n'))

    expect(result.items).toHaveLength(1)
    expect(result.errors).toContainEqual(expect.objectContaining({
      row: 4,
      field: 'german',
      code: 'required_field',
    }))
  })

  it('keeps RFC quoting behavior with semicolon-delimited multiline fields', () => {
    const result = parseVocabularyCsv([
      'german;english;partOfSpeech;example',
      'Hallo;Hello;phrase;"Er sagt; ""Hallo"".\r\nDann geht er."',
    ].join('\r\n'))

    expect(result.errors).toEqual([])
    expect(result.items[0].example).toBe('Er sagt; "Hallo".\nDann geht er.')
  })

  it('uses other for a blank part of speech and normalizes case and surrounding whitespace', () => {
    const result = parseVocabularyCsv([
      header,
      'Hallo,Hello,   ,Hallo!',
      'gehen,to go, VERB ,Ich gehe.',
    ].join('\n'))

    expect(result.errors).toEqual([])
    expect(result.items.map((item) => item.partOfSpeech)).toEqual(['other', 'verb'])
  })

  it('uses the same German article and gender rules as manual noun entry', () => {
    const result = parseVocabularyCsv([
      header,
      'Die   Straße,street,noun,Die Straße ist lang.',
      'Haus,house,noun,Das ist mein Haus.',
      'la casa,house,noun,La casa es grande.',
    ].join('\n'), { language: 'German' })

    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({
      german: 'die Straße',
      article: 'die',
      grammaticalGender: 'feminine',
    })
    expect(result.errors).toEqual([
      expect.objectContaining({ row: 3, field: 'german', code: 'invalid_noun' }),
      expect.objectContaining({ row: 4, field: 'german', code: 'invalid_noun' }),
    ])
  })

  it('allows article-less nouns for languages whose manual entry rules allow them', () => {
    const result = parseVocabularyCsv([
      header,
      'casa,house,noun,La casa es grande.',
    ].join('\n'), { language: 'Spanish' })

    expect(result.errors).toEqual([])
    expect(result.items[0]).toMatchObject({
      german: 'casa',
      article: '',
      grammaticalGender: 'unknown',
      partOfSpeech: 'noun',
    })
  })

  it('returns every required-field and part-of-speech error with its CSV row and field', () => {
    const result = parseVocabularyCsv([
      header,
      '   , ,typo,\t',
      'gehen,to go,activity,Ich gehe.',
    ].join('\n'))

    expect(result.items).toEqual([])
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ row: 2, field: 'german', code: 'required_field' }),
      expect.objectContaining({ row: 2, field: 'english', code: 'required_field' }),
      expect.objectContaining({ row: 2, field: 'example', code: 'required_field' }),
      expect.objectContaining({ row: 2, field: 'partOfSpeech', code: 'invalid_part_of_speech' }),
      expect.objectContaining({ row: 3, field: 'partOfSpeech', code: 'invalid_part_of_speech' }),
    ]))
  })

  it('rejects unknown, duplicate, and missing headers while reporting each problem', () => {
    const result = parseVocabularyCsv(
      'german,english,german,notes\ngehen,to go,verb,Ich gehe.',
    )

    expect(result.items).toEqual([])
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'german', code: 'duplicate_header' }),
      expect.objectContaining({ field: 'notes', code: 'unknown_header' }),
      expect.objectContaining({ field: 'partOfSpeech', code: 'missing_header' }),
      expect.objectContaining({ field: 'example', code: 'missing_header' }),
    ]))
  })

  it('requires exact canonical header spelling but not canonical order', () => {
    const result = parseVocabularyCsv(
      'German,english,part_of_speech,example\ngehen,to go,verb,Ich gehe.',
    )

    expect(result.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'German', code: 'unknown_header' }),
      expect.objectContaining({ field: 'part_of_speech', code: 'unknown_header' }),
      expect.objectContaining({ field: 'german', code: 'missing_header' }),
      expect.objectContaining({ field: 'partOfSpeech', code: 'missing_header' }),
    ]))
  })

  it('reports wrong column counts and skips only the invalid row in its preview result', () => {
    const result = parseVocabularyCsv([
      header,
      'gehen,to go,verb',
      'kommen,to come,verb,Ich komme.',
    ].join('\n'))

    expect(result.items).toHaveLength(1)
    expect(result.items[0].german).toBe('kommen')
    expect(result.errors).toEqual([
      expect.objectContaining({ row: 2, code: 'column_count' }),
    ])
  })

  it.each([
    [
      'unquoted "quote",translation,verb,example',
      'unexpected_quote',
    ],
    [
      '"closed"x,translation,verb,example',
      'invalid_character_after_quote',
    ],
    [
      '"unterminated,translation,verb,example',
      'unterminated_quote',
    ],
  ])('reports malformed quote syntax as a row error', (row, code) => {
    const result = parseVocabularyCsv(`${header}\n${row}`)

    expect(result.items).toEqual([])
    expect(result.errors).toContainEqual(expect.objectContaining({ row: 2, code }))
  })

  it('ignores empty data rows without changing the reported row number of later errors', () => {
    const result = parseVocabularyCsv([
      header,
      '',
      '   ',
      'gehen,to go,verb,Ich gehe.',
      ',missing,verb,Example.',
      '',
    ].join('\n'))

    expect(result.rowCount).toBe(2)
    expect(result.items).toHaveLength(1)
    expect(result.errors).toContainEqual(expect.objectContaining({
      row: 5,
      field: 'german',
      code: 'required_field',
    }))
  })

  it('rejects files above the nonblank vocabulary row limit', () => {
    const dataRows = Array.from(
      { length: MAX_CSV_ROWS + 1 },
      (_, index) => `Wort ${index},word ${index},other,Example ${index}.`,
    )
    const result = parseVocabularyCsv([header, ...dataRows].join('\n'))

    expect(result.items).toEqual([])
    expect(result.rowCount).toBe(MAX_CSV_ROWS + 1)
    expect(result.errors).toEqual([
      expect.objectContaining({
        row: MAX_CSV_ROWS + 2,
        code: 'row_limit_exceeded',
      }),
    ])
  })

  it('returns clear file-level errors for empty and non-text input', () => {
    expect(parseVocabularyCsv('').errors).toContainEqual(expect.objectContaining({
      row: 1,
      code: 'missing_header_row',
    }))
    expect(parseVocabularyCsv(null).errors).toContainEqual(expect.objectContaining({
      row: 1,
      code: 'invalid_input',
    }))
  })

  it('rejects a valid header followed only by blank rows', () => {
    const result = parseVocabularyCsv(`${header}\n\n   \n`)

    expect(result).toEqual({
      items: [],
      errors: [expect.objectContaining({ row: 1, code: 'no_data_rows' })],
      rowCount: 0,
    })
  })

  it('does not share nested default progress objects between imported rows', () => {
    const result = parseVocabularyCsv([
      header,
      'gehen,to go,verb,Ich gehe.',
      'kommen,to come,verb,Ich komme.',
    ].join('\n'))

    result.items[0].learningProgress.select = 5

    expect(result.items[1].learningProgress.select).toBe(0)
  })
})

describe('mergeImportedVocabulary', () => {
  it('assigns sequential numeric IDs above the existing maximum and prepends CSV order', () => {
    const existingWords = [
      { id: 4, german: 'alt', english: 'old' },
      { id: '1007', german: 'neu', english: 'new' },
      { id: 'not-numeric', german: 'Wort', english: 'word' },
    ]
    const importedItems = [
      { german: 'gehen', english: 'to go', partOfSpeech: 'verb', example: 'Ich gehe.' },
      { german: 'gehen', english: 'to go', partOfSpeech: 'verb', example: 'Ich gehe.' },
    ]

    const merged = mergeImportedVocabulary(existingWords, importedItems)

    expect(merged.slice(0, 2).map((item) => [item.id, item.german])).toEqual([
      [1008, 'gehen'],
      [1009, 'gehen'],
    ])
    expect(merged.slice(2)).toEqual(existingWords)
  })

  it('uses baseline 1000 when a deck has no higher numeric ID', () => {
    const merged = mergeImportedVocabulary(
      [{ id: 20, german: 'alt' }],
      [{ german: 'neu', english: 'new', partOfSpeech: 'other', example: 'Neu.' }],
    )

    expect(merged[0].id).toBe(1001)
  })

  it('whitelists imported data and resets all injected learning metadata', () => {
    const imported = {
      id: 99999,
      german: 'gehen',
      english: 'to go',
      partOfSpeech: 'verb',
      example: 'Ich gehe.',
      status: 4,
      familiarity: 99,
      isStarred: true,
      isDeleted: true,
      isNigate: true,
      learningProgress: { select: 99 },
      arbitrary: 'not allowed',
    }

    const [item] = mergeImportedVocabulary([], [imported])

    expect(item).toMatchObject({
      id: 1001,
      german: 'gehen',
      english: 'to go',
      partOfSpeech: 'verb',
      example: 'Ich gehe.',
      status: 0,
      familiarity: 0,
      isStarred: false,
      isDeleted: false,
      isNigate: false,
      learningProgress: { sentence: 0, select: 0, listening: 0, spelling: 0 },
      isCustomized: true,
    })
    expect(item).not.toHaveProperty('arbitrary')
  })

  it('preserves safe parser-derived noun fields for non-German languages', () => {
    const [item] = mergeImportedVocabulary([], [{
      german: 'la casa',
      english: 'house',
      partOfSpeech: 'noun',
      example: 'La casa es grande.',
      article: 'la',
      grammaticalGender: 'feminine',
      status: 4,
    }])

    expect(item).toMatchObject({
      article: 'la',
      grammaticalGender: 'feminine',
      status: 0,
    })
  })

  it('does not mutate either input and safely handles malformed collections', () => {
    const existing = [{ id: 1, german: 'alt' }]
    const imported = [{
      german: 'neu',
      english: 'new',
      partOfSpeech: 'other',
      example: 'Neu.',
      learningProgress: { select: 8 },
    }]
    const existingSnapshot = structuredClone(existing)
    const importedSnapshot = structuredClone(imported)

    expect(mergeImportedVocabulary(existing, imported)).toHaveLength(2)
    expect(existing).toEqual(existingSnapshot)
    expect(imported).toEqual(importedSnapshot)
    expect(mergeImportedVocabulary(null, null)).toEqual([])
  })
})
