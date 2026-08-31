const WRITTEN_GAP = '_____'
const AUDIO_GAP_SENTINEL = '\u0000'

const NOUN_ARTICLES = new Set([
  'der', 'die', 'das',
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas',
  'le', 'les', 'une', 'des',
  'il', 'lo', 'i', 'gli',
  'de', 'het', 'een',
  'en', 'ett',
])

const normalizeText = value => (
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
)

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const termPattern = term => escapeRegex(term)
  .replace(/['’]/g, "['’]")
  .replace(/\s+/g, '\\s+')

const removeLeadingArticle = (target, card) => {
  if (card?.partOfSpeech !== 'noun' && card?.partOfSpeech !== 'n') return target

  const explicitArticle = normalizeText(card.article)
  if (explicitArticle) {
    const articlePattern = new RegExp(`^${termPattern(explicitArticle)}(?:\\s+|(?=[^\\p{L}\\p{M}\\p{N}]))`, 'iu')
    const withoutArticle = target.replace(articlePattern, '').trim()
    if (withoutArticle) return withoutArticle
  }

  const spacedMatch = target.match(/^([\p{L}\p{M}]+)\s+(.+)$/u)
  if (spacedMatch && NOUN_ARTICLES.has(spacedMatch[1].toLocaleLowerCase())) {
    return spacedMatch[2].trim()
  }

  const apostropheMatch = target.match(/^(l|un)['’](.+)$/iu)
  if (apostropheMatch) return apostropheMatch[2].trim()

  return target
}

const replaceWholeTerm = (source, term, replacement) => {
  const pattern = new RegExp(
    `(^|[^\\p{L}\\p{M}\\p{N}])(${termPattern(term)})(?=$|[^\\p{L}\\p{M}\\p{N}])`,
    'giu',
  )
  let firstMatch = null
  let occurrences = 0
  const text = source.replace(pattern, (_match, prefix, matchedTerm) => {
    if (firstMatch === null) firstMatch = matchedTerm
    occurrences += 1
    return `${prefix}${replacement}`
  })

  return { firstMatch, occurrences, text }
}

/**
 * Builds a safe listening-cloze prompt from a vocabulary card.
 *
 * Only explicit, whole-term matches are masked. For nouns, a leading article is
 * kept in the sentence so the answer remains grammatically valid (for example,
 * "Der Hund" becomes "Der _____"). Cards whose target cannot be located are
 * intentionally excluded rather than risking an audible answer or a wrong gap.
 */
export const buildListeningCloze = (card, {
  writtenGap = WRITTEN_GAP,
} = {}) => {
  const example = normalizeText(card?.example)
  const target = normalizeText(card?.german)
  if (!example || !target) return null

  const answerTerm = removeLeadingArticle(target, card)
  if (!answerTerm) return null

  const segmented = replaceWholeTerm(example, answerTerm, AUDIO_GAP_SENTINEL)
  if (segmented.occurrences === 0) return null

  const written = replaceWholeTerm(example, answerTerm, writtenGap)
  const audioParts = []
  const speechSegments = segmented.text.split(AUDIO_GAP_SENTINEL)

  speechSegments.forEach((segment, index) => {
    const speechText = segment.trim()
    if (/[\p{L}\p{M}\p{N}]/u.test(speechText)) {
      audioParts.push({ type: 'speech', text: speechText })
    }
    if (index < speechSegments.length - 1) audioParts.push({ type: 'tone' })
  })

  return {
    answerText: segmented.firstMatch,
    audioParts,
    card,
    example,
    maskedText: written.text,
    occurrences: segmented.occurrences,
  }
}

export const getListeningClozeEntries = (vocabList) => (
  Array.isArray(vocabList)
    ? vocabList.filter(card => !card?.isDeleted).map(card => buildListeningCloze(card)).filter(Boolean)
    : []
)

export const getListeningClozeOptionCount = vocabList => new Set(
  getListeningClozeEntries(vocabList).map(entry => entry.answerText.trim().toLocaleLowerCase()),
).size
