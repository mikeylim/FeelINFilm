import { inLanguage } from '../shared/locale.js'

export function offTopicReply(locale, criteria, answer = '') {
  const reminder = inLanguage(locale, {
    en: 'FeelINFilm is here to help you explore movies. Please keep future questions focused on films, recommendations, or filmmaking.',
    ko: 'FeelINFilm은 영화 전문 서비스예요. 앞으로는 영화 추천이나 작품, 배우, 감독에 관한 질문을 부탁드려요.',
    fr: 'FeelINFilm est dédié au cinéma. Pour la suite, merci de vous en tenir aux films, aux recommandations et aux personnes qui font le cinéma.'
  })
  const text = answer ? `${answer} ${reminder}` : reminder
  return { source: 'off-topic', locale, text, criteria, movies: [], followUps: [] }
}

// Only handle self-contained arithmetic. Bare numbers can be counts, years or film titles.
function arithmeticAnswer(text) {
  const expression = text.trim().toLowerCase()
    .replace(/^(?:what is|what’s|what's|calculate|combien font|calcule|계산해 주세요)\s+/, '')
    .replace(/(?:[=?？.]|은 얼마야|계산해줘)\s*$/, '').trim()
  if (expression.length > 100 || !/[+*×÷/^√-]|sqrt/.test(expression)) return null
  const tokens = expression.match(/\d+(?:\.\d+)?|sqrt|[^\s]/g) || []
  if (!tokens.some(token => /^\d/.test(token))) return null
  let index = 0
  function take(token) {
    if (tokens[index] !== token) return false
    index++
    return true
  }
  function factor() {
    if (take('-')) return -factor()
    let value
    if (take('(')) {
      value = sum()
      if (!take(')')) return NaN
    } else if (take('sqrt')) {
      if (!take('(')) return NaN
      value = Math.sqrt(sum())
      if (!take(')')) return NaN
    } else if (take('√')) {
      value = Math.sqrt(factor())
    } else {
      value = Number(tokens[index++])
    }
    return take('^') ? value ** factor() : value
  }
  function product() {
    let value = factor()
    while (true) {
      if (take('*') || take('×')) value *= factor()
      else if (take('/') || take('÷')) value /= factor()
      else return value
    }
  }
  function sum() {
    let value = product()
    while (true) {
      if (take('+')) value += product()
      else if (take('-')) value -= product()
      else return value
    }
  }
  const result = sum()
  return index === tokens.length && Number.isSafeInteger(result) ? result : null
}

export function localMathReply(latest, options) {
  if (!latest?.text || latest.films?.length || options.lockFilters) return null
  const result = arithmeticAnswer(latest.text)
  if (result === null) return null
  const { locale, filters, alreadyRedirected } = options
  const answer = inLanguage(locale, {
    en: `The answer is ${result}.`, ko: `정답은 ${result}입니다.`, fr: `Le résultat est ${result}.`
  })
  return offTopicReply(locale, filters, alreadyRedirected ? '' : answer)
}
