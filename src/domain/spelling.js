const normalizeSpellingText = (value) => (
  typeof value === 'string'
    ? value.trim().toLowerCase().replace(/\s/gu, '')
    : ''
)

const ELLIPSIS_PLACEHOLDER = /(?:\.{3}|…)/u

const escapeRegularExpression = (value) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')

const placeholderPatternFor = (target) => target
  .split(ELLIPSIS_PLACEHOLDER)
  .map(escapeRegularExpression)
  .join('(?:\\.{3}|…)?')

/**
 * Compares a typed spelling answer with its vocabulary target.
 *
 * Spaces and capitalization are ignored for every target. When the target
 * is a phrase containing an ellipsis placeholder, the learner may type three
 * dots, a Unicode ellipsis, spaced dots, or omit the placeholder entirely.
 * Other punctuation and ellipses in non-phrase targets remain significant.
 */
export const isSpellingAnswerCorrect = (input, target, { partOfSpeech } = {}) => {
  if (typeof input !== 'string' || typeof target !== 'string' || !target.trim()) {
    return false
  }

  const normalizedInput = normalizeSpellingText(input)
  const normalizedTarget = normalizeSpellingText(target)

  if (partOfSpeech !== 'phrase' || !ELLIPSIS_PLACEHOLDER.test(normalizedTarget)) {
    return normalizedInput === normalizedTarget
  }

  return new RegExp(`^${placeholderPatternFor(normalizedTarget)}$`, 'u').test(normalizedInput)
}
