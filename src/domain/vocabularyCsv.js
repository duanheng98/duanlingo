import {
  normalizeVocabItem,
  parseNounEntry,
  validateVocabInput,
} from './vocabulary.js'

export const VOCABULARY_CSV_HEADERS = Object.freeze([
  'german',
  'english',
  'partOfSpeech',
  'example',
])

export const MAX_CSV_ROWS = 1000

const PARTS_OF_SPEECH = new Set([
  'noun',
  'verb',
  'adjective',
  'adverb',
  'phrase',
  'other',
])

const errorFor = (row, field, code, message) => ({
  row,
  field,
  code,
  message,
})

const isBlankRecord = (record) => (
  record.values.every((value) => value.trim() === '')
)

/**
 * Parses RFC 4180-style records without changing field contents. Newlines in
 * quoted fields are normalized to `\n`, which keeps files made on Windows and
 * macOS consistent. Syntax errors are attached to the affected CSV record so
 * callers can show a useful row number.
 */
const parseCsvRecords = (source, delimiter, firstRecordNumber = 1) => {
  const records = []
  let values = []
  let field = ''
  let inQuotedField = false
  let afterQuotedField = false
  let recordNumber = firstRecordNumber
  let recordErrors = []
  let sawCharacter = false

  const addSyntaxError = (code, message) => {
    if (!recordErrors.some((error) => error.code === code)) {
      recordErrors.push(errorFor(recordNumber, null, code, message))
    }
  }

  const finishRecord = () => {
    values.push(field)
    records.push({
      row: recordNumber,
      values,
      errors: recordErrors,
    })
    recordNumber += 1
    values = []
    field = ''
    recordErrors = []
    afterQuotedField = false
  }

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]
    sawCharacter = true

    if (inQuotedField) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          inQuotedField = false
          afterQuotedField = true
        }
      } else if (character === '\r' || character === '\n') {
        field += '\n'
        if (character === '\r' && source[index + 1] === '\n') index += 1
      } else {
        field += character
      }
      continue
    }

    if (afterQuotedField) {
      if (character === delimiter) {
        values.push(field)
        field = ''
        afterQuotedField = false
      } else if (character === '\r' || character === '\n') {
        finishRecord()
        if (character === '\r' && source[index + 1] === '\n') index += 1
      } else {
        addSyntaxError(
          'invalid_character_after_quote',
          `Only a ${delimiter === ',' ? 'comma' : 'semicolon'} or line ending may follow a closing quote.`,
        )
        field += character
        afterQuotedField = false
      }
      continue
    }

    if (character === delimiter) {
      values.push(field)
      field = ''
    } else if (character === '"') {
      if (field === '') {
        inQuotedField = true
      } else {
        addSyntaxError(
          'unexpected_quote',
          'A quote inside an unquoted field must be escaped and the field must be quoted.',
        )
        field += character
      }
    } else if (character === '\r' || character === '\n') {
      finishRecord()
      if (character === '\r' && source[index + 1] === '\n') index += 1
    } else {
      field += character
    }
  }

  if (inQuotedField) {
    addSyntaxError('unterminated_quote', 'The quoted field is missing a closing quote.')
  }

  if (sawCharacter && (field !== '' || values.length > 0 || afterQuotedField || inQuotedField)) {
    finishRecord()
  }

  return records
}

const headerMatchCount = (record) => {
  if (!record) return 0
  return new Set(record.values.filter((value) => VOCABULARY_CSV_HEADERS.includes(value))).size
}

const parseWithDetectedDelimiter = (source) => {
  const separatorDirective = source.match(/^sep=([,;])(?:\r\n|\n|\r)/i)

  if (separatorDirective) {
    return parseCsvRecords(
      source.slice(separatorDirective[0].length),
      separatorDirective[1],
      2,
    )
  }

  const commaRecords = parseCsvRecords(source, ',')
  const semicolonRecords = parseCsvRecords(source, ';')
  const commaScore = headerMatchCount(commaRecords[0])
  const semicolonScore = headerMatchCount(semicolonRecords[0])

  return semicolonScore > commaScore ? semicolonRecords : commaRecords
}

const validateHeaders = (headerRecord) => {
  if (!headerRecord) {
    return {
      errors: [errorFor(
        1,
        null,
        'missing_header_row',
        `The CSV must start with these headers: ${VOCABULARY_CSV_HEADERS.join(', ')}.`,
      )],
      indexes: null,
    }
  }

  const errors = [...headerRecord.errors]
  const indexes = new Map()

  headerRecord.values.forEach((header, index) => {
    if (!VOCABULARY_CSV_HEADERS.includes(header)) {
      errors.push(errorFor(
        headerRecord.row,
        header || null,
        'unknown_header',
        header
          ? `Unknown header "${header}". Expected only: ${VOCABULARY_CSV_HEADERS.join(', ')}.`
          : `Header column ${index + 1} is empty.`,
      ))
      return
    }

    if (indexes.has(header)) {
      errors.push(errorFor(
        headerRecord.row,
        header,
        'duplicate_header',
        `Header "${header}" appears more than once.`,
      ))
      return
    }

    indexes.set(header, index)
  })

  for (const header of VOCABULARY_CSV_HEADERS) {
    if (!indexes.has(header)) {
      errors.push(errorFor(
        headerRecord.row,
        header,
        'missing_header',
        `Missing required header "${header}".`,
      ))
    }
  }

  return {
    errors,
    indexes: errors.length === 0 ? indexes : null,
  }
}

const normalizePartOfSpeech = (value) => {
  const normalized = value.trim().toLowerCase()
  return normalized || 'other'
}

const validateDataRecord = (record, headerIndexes, language) => {
  const errors = [...record.errors]

  if (record.values.length !== VOCABULARY_CSV_HEADERS.length) {
    errors.push(errorFor(
      record.row,
      null,
      'column_count',
      `Expected ${VOCABULARY_CSV_HEADERS.length} columns but found ${record.values.length}.`,
    ))
    return { errors, item: null }
  }

  const cell = (header) => record.values[headerIndexes.get(header)]
  const partOfSpeech = normalizePartOfSpeech(cell('partOfSpeech'))
  const validation = validateVocabInput({
    target: cell('german'),
    translation: cell('english'),
    example: cell('example'),
  })

  for (const [field, message] of Object.entries(validation.errors)) {
    const csvField = field === 'target'
      ? 'german'
      : field === 'translation'
        ? 'english'
        : field
    errors.push(errorFor(record.row, csvField, 'required_field', message))
  }

  if (!PARTS_OF_SPEECH.has(partOfSpeech)) {
    errors.push(errorFor(
      record.row,
      'partOfSpeech',
      'invalid_part_of_speech',
      `Part of speech must be one of: ${[...PARTS_OF_SPEECH].join(', ')}.`,
    ))
  }

  let parsedNoun = null
  if (partOfSpeech === 'noun' && !validation.errors.target) {
    parsedNoun = parseNounEntry(validation.value.target, language)
    const nounError = parsedNoun.errors.article
      || parsedNoun.errors.noun
      || parsedNoun.errors.target

    if (nounError) {
      errors.push(errorFor(record.row, 'german', 'invalid_noun', nounError))
    }
  }

  if (errors.length > 0) return { errors, item: null }

  return {
    errors,
    item: normalizeVocabItem({
      german: parsedNoun?.value.target ?? validation.value.target,
      english: validation.value.translation,
      example: validation.value.example,
      article: parsedNoun?.value.article || '',
      grammaticalGender: parsedNoun?.value.grammaticalGender || null,
      partOfSpeech,
      isCustomized: true,
    }),
  }
}

/**
 * Converts a vocabulary CSV into the app's normalized vocabulary shape.
 *
 * IDs are intentionally omitted: the owning deck must allocate collision-free
 * IDs when it commits the whole import. Valid rows are returned even when other
 * rows fail, so the UI can display a complete preview; callers that need atomic
 * imports should commit only when `errors` is empty.
 */
export const parseVocabularyCsv = (csvText, { language = 'German' } = {}) => {
  if (typeof csvText !== 'string') {
    return {
      items: [],
      errors: [errorFor(1, null, 'invalid_input', 'CSV content must be text.')],
      rowCount: 0,
    }
  }

  const source = csvText.startsWith('\uFEFF') ? csvText.slice(1) : csvText
  const records = parseWithDetectedDelimiter(source)
  const headerRecord = records[0]
  const dataRecords = records.slice(1).filter((record) => !isBlankRecord(record))
  const headerValidation = validateHeaders(headerRecord)

  if (dataRecords.length > MAX_CSV_ROWS) {
    return {
      items: [],
      errors: [
        ...headerValidation.errors,
        errorFor(
          dataRecords[MAX_CSV_ROWS].row,
          null,
          'row_limit_exceeded',
          `CSV files can contain at most ${MAX_CSV_ROWS.toLocaleString('en-US')} nonblank vocabulary rows.`,
        ),
      ],
      rowCount: dataRecords.length,
    }
  }

  if (!headerValidation.indexes) {
    return {
      items: [],
      errors: headerValidation.errors,
      rowCount: dataRecords.length,
    }
  }

  if (dataRecords.length === 0) {
    return {
      items: [],
      errors: [errorFor(
        headerRecord.row,
        null,
        'no_data_rows',
        'The CSV must contain at least one nonblank vocabulary row.',
      )],
      rowCount: 0,
    }
  }

  const items = []
  const errors = []

  for (const record of dataRecords) {
    const result = validateDataRecord(record, headerValidation.indexes, language)
    errors.push(...result.errors)
    if (result.item) items.push(result.item)
  }

  return {
    items,
    errors,
    rowCount: dataRecords.length,
  }
}

const nextImportedId = (existingWords) => {
  const maximum = existingWords.reduce((currentMaximum, item) => {
    const numericId = Number(item?.id)
    return Number.isFinite(numericId)
      ? Math.max(currentMaximum, numericId)
      : currentMaximum
  }, 1000)

  return Math.floor(maximum) + 1
}

/**
 * Prepares an atomic deck update from already parsed CSV items. Imported data
 * is whitelisted back to the editable/derived vocabulary fields, receives new
 * IDs, and starts with fresh learning state. Duplicate rows remain duplicates,
 * matching the app's manual-add behavior.
 */
export const mergeImportedVocabulary = (existingWords, importedItems) => {
  const currentWords = Array.isArray(existingWords) ? existingWords : []
  const incomingWords = Array.isArray(importedItems) ? importedItems : []
  const firstId = nextImportedId(currentWords)
  const importedWords = incomingWords.map((item, index) => normalizeVocabItem({
    id: firstId + index,
    german: item?.german,
    english: item?.english,
    partOfSpeech: item?.partOfSpeech,
    example: item?.example,
    article: item?.article,
    grammaticalGender: item?.grammaticalGender,
    isCustomized: true,
  }))

  return [...importedWords, ...currentWords]
}
