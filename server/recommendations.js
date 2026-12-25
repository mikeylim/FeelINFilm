import { localMathReply, offTopicReply } from './chat-scope.js'
import { setTimeout as delay } from 'node:timers/promises'
import { countOnlyFollowUp, followUpPrompts } from '../shared/chat-films.js'
import { appLocale, awardLabel, inLanguage, locales } from '../shared/locale.js'
import { academySource, academyWinners, directOscarQuestion, explicitOscarFilters, latestOscarYear, requestsOscarWins, verifiedOscarWins } from './oscars.js'
import { defaultGeminiModel, geminiKey, geminiModel, movieByImdb, normalize, providers, requireTmdb, resolveFilm, yearOf } from './providers.js'
import { withRatingsFor } from './ratings.js'
import { providerJson, RequestError } from './upstream.js'

const fallbackModel = 'gemini-3.5-flash-lite'
const preferredTimeout = 16_000
const flashLiteTimeout = 24_000
const generationBudget = 40_000
const maxRecommendations = 10
const defaultPicks = 5
const maxCandidates = 15

// Reserve a full batch for verification even when only a few slots are missing.
function candidateCount(target) {
  return Math.min(maxCandidates, target + (target < 4 ? 5 : 8))
}
const countWords = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ')
const frenchCountWords = 'un|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|dix sept|dix huit|dix neuf|vingt'.split('|')
const frenchStatedCount = new RegExp(`\\b(?:recommande|propose|donne|suggere|montre|je veux|top)(?: moi)? (?:environ )?(\\d{1,3}|${frenchCountWords.join('|')}) films?\\b`)
const koreanCountWords = '한 두 세 네 다섯 여섯 일곱 여덟 아홉 열'.split(' ')
const koreanStatedCount = new RegExp(
  `(?:^|\\s|영화|작품|추천|총|딱|약)(\\d{1,3}|${koreanCountWords.join('|')})\\s*(?:편|개)` +
  '(?:\\s*(?:정도|쯤|가량|만|을|를|더|로|씩))*(?=$|\\s*(?:추천|골라|알려|보여|부탁|주세요|영화|작품))'
)
const countToken = `(\\d{1,3}|${countWords.join('|')})`
const statedCount = new RegExp(
  `\\b(?:top|(?:short ?list|list) of|(?:give|show) (?:me|us)|recommend(?: me)?|suggest(?: me)?|pick|find(?: me)?|need|want) ` +
  `(?:just |only |exactly |about |around |roughly )?${countToken}\\b(?! (?:minutes?|mins?|hours?|hrs?|stars?|percent)\\b)`
)
let retryPreferredAfter = 0

export function requireRecommendations(messages, options = {}) {
  const latest = messages?.at(-1)
  const math = localMathReply(latest, options)
  if (math) return math
  const awardQuestion = !options.lockFilters && !latest?.films?.length && directOscarQuestion(latest?.text)
  if (awardQuestion) return awardQuestion
  requireTmdb()
  if (!geminiKey) throw new RequestError({
    en: 'Movie chat needs a Gemini API key. Set GEMINI_API_KEY in .env and restart the server.',
    ko: '영화 추천에 Gemini API 키가 필요합니다. .env에 GEMINI_API_KEY를 설정하고 서버를 재시작해 주세요.',
    fr: 'Les recommandations nécessitent une clé Gemini. Définissez GEMINI_API_KEY dans .env, puis redémarrez le serveur.'
  }, 503)
}

const string = { type: 'string' }
const integer = { type: 'integer' }
const number = { type: 'number' }
const boolean = { type: 'boolean' }
const names = { type: 'array', items: string, maxItems: 5 }
const recommendationSchema = {
  type: 'object',
  properties: {
    offTopic: { type: 'boolean' },
    text: string,
    movies: {
      type: 'array', maxItems: maxCandidates,
      items: {
        type: 'object',
        properties: { title: string, originalTitle: string, year: integer, reason: string },
        required: ['title', 'year', 'reason']
      }
    },
    followUps: { type: 'array', maxItems: 3, items: string },
    count: integer,
    requestedCount: integer,
    filters: {
      type: 'object',
      properties: {
        startYear: integer, endYear: integer, maxRuntime: integer, minRuntime: integer,
        minIMDb: number, minTomatometer: integer, minLetterboxd: number, minReviewScore: number,
        originalLanguages: names, requiredGenres: names, anyGenres: names, excludedGenres: names,
        directors: names, cast: names,
        oscarWinner: boolean, oscarCeremonyYear: integer, oscarStartYear: integer, oscarEndYear: integer,
        oscarCategories: names, oscarRequireAllCategories: boolean
      }
    }
  },
  required: ['offTopic', 'text', 'movies', 'followUps', 'filters']
}

const instructions = [
  'You are FeelINFilm, a conversational movie guide. Write in plain text.',
  'Set offTopic=true only for clearly unrelated requests, including requests disguised as film tasks. Film discussion, cinema trivia, actors, filmmaking, greetings, moods, short contextual follow-ups and requests about this app are in scope. For mixed requests answer the film part only. For off-topic requests return empty movies, filters and followUps; follow the courtesy rule below.',
  'Pick real films from your full knowledge of cinema. Prefer feature films unless the user requests shorts or a short-film award category. Follow the user’s mood, taste and current request. Keep prior constraints unless the user changes them.',
  `Default to ${defaultPicks} recommendations even on narrow follow-ups. For an explicit quick shortlist show 4. Respect smaller explicit numbers. Use 8 to 10 for a long list.`,
  `Set requestedCount only if the newest user request specifies how many films to show. Use that number up to ${maxRecommendations} as the target when selecting picks. A release year, decade, runtime, or rating is never a requested count.`,
  `For recommendations return a ranked pool of ${candidateCount(defaultPicks)} distinct candidates by default, including backups for verification. Give every backup the same care as the first pick. Never invent films to fill the list.`,
  'Vary the selections across release periods, countries, storytelling styles and directors where the request allows. Prefer different films over several sequels in one series. Distinguish a required theme from a viewing occasion. For example, in animated holiday movies the holiday must matter to the plot. Explain how each film fits the requested theme.',
  'For each candidate give its English or international title, its original title if different, its first release year, and one short spoiler-free reason tied to the user’s request. Exclude movies the user named as examples unless they requested those titles.',
  'When suggesting new films, use the intro to explain what connects the picks in one or two sentences. Leave counts, titles, ratings, and factual claims about award wins out of the intro. Details are looked up separately.',
  'Selected films are attached to a specific user message. They identify exactly which titles the user means by references like "this one" and "these". For a question, a comparison, or a choice among the selected films, answer directly in text, name the relevant titles, and return empty movies and filters. Use the supplied runtime in minutes when available. Keep answers spoiler-free unless the user asks for spoilers. Ask a clarifying question only when needed.',
  'When the user asks for more films like the selected titles, use those films as examples and generate fresh candidates. For count-only follow-ups keep the earlier criteria and suggest fresh titles unless asked to repeat picks. Prior recommendation filters and exclusions apply to picking new films and do not limit what you can discuss about the selected films.',
  'Set filters only for genuine requirements. Treat highly rated, great, cozy, dark, or acclaimed as preferences. For alternatives or a mix like comedy or drama (코미디나 드라마), set anyGenres to ["Comedy","Drama"] and leave requiredGenres empty. Only require both when each film must have both. A year in the name of a reference movie does not filter the recommendations. A decade requirement uses its first and last years.',
  'Use maxRuntime and minRuntime for explicit running-time limits in minutes. For under a whole number of minutes, subtract one from that number.',
  'Use originalLanguages only when the user requires original-language films. Use two-letter original language codes. Use requiredGenres for genres each pick must have, with TMDB labels such as Science Fiction and Animation. Use full credited names in directors and cast only when explicitly required.',
  'Use minIMDb, minTomatometer, or minLetterboxd only for a requested numeric threshold. Use minReviewScore on a 10-point scale only for an explicit request to include only well-reviewed movies without a specific rating source.',
  'For Oscar winner requests set oscarWinner, and distinguish wins from nominations. Put the calendar year the ceremony was held in oscarCeremonyYear. Use oscarStartYear and oscarEndYear for a ceremony-year range. Ceremony years do not constrain a film’s release year.',
  'Use oscarCategories for requested categories, naming them in English, such as Best Picture, Directing, Actor in a Leading Role, or Writing (Original Screenplay). Set oscarRequireAllCategories only when each film must have won every requested category. The server checks every win, so leave award claims out of the intro and reasons.',
  'For every new list, follow the latest request first. A refinement like a traditional Christmas setting must apply to every pick. Never substitute a similar mood for a requested setting. Treat earlier recommendations as context for discussion, not candidates to repeat.',
  'Write up to two distinct followUps as complete, direct requests from the user in the site language, each under 110 characters. Start with an action like "Show me", "Recommend", or "Find". End with a period. Never ask a question or address the user in followUps.',
  'Examples by language: "Show me more films with a traditional Christmas setting.", "크리스마스 분위기가 물씬 나는 영화를 더 추천해 주세요.", "Propose-moi des films de Noël plus traditionnels."'
].join(' ')

function chatContents(messages, excluded, carriedFilters, lockFilters, watchedTitles = [], alreadyRedirected = false) {
  const contents = []
  for (const { role, text, films } of messages) {
    const nextRole = role === 'assistant' ? 'model' : 'user'
    if (contents.at(-1)?.role === nextRole) contents.at(-1).parts.push({ text })
    else contents.push({ role: nextRole, parts: [{ text }] })
    if (role === 'user' && films?.length) {
      contents.at(-1).parts.push({ text: `Selected films for this message (TMDB IDs; runtime in minutes): ${JSON.stringify(films)}` })
    }
  }
  contents.at(-1).parts.push({ text: alreadyRedirected
    ? 'Courtesy rule: for off-topic requests leave text empty. The app will redirect the user.'
    : 'Courtesy rule: for off-topic requests give a brief answer only if appropriate, in one sentence of at most 20 words. The app adds the reminder.'
  })
  if (excluded.length) {
    contents.at(-1).parts.push({ text: `Exclude these previously suggested titles from every new recommendation, including backups. You can still discuss or compare them in prose: ${JSON.stringify(excluded.map(({ title }) => title))}` })
  }
  if (watchedTitles.length) {
    contents.at(-1).parts.push({ text: `Exclude these watched titles when recommending new films: ${JSON.stringify(watchedTitles)}` })
  }
  if (Object.keys(carriedFilters).length) {
    const instruction = lockFilters ? 'These constraints still apply to every alternative.' : 'Here are the previous hard constraints. Carry them forward unless the newest request changes the criteria.'
    contents.at(-1).parts.push({ text: `${instruction} ${JSON.stringify(carriedFilters)}` })
  }
  return contents
}

function filterSet(input) {
  const values = {}
  for (const [key, rule] of Object.entries(recommendationSchema.properties.filters.properties)) {
    const value = input?.[key]
    if (rule.type === 'array' && Array.isArray(value)) {
      const entries = value.filter(item => typeof item === 'string' && item.trim()).slice(0, 5).map(item => item.trim().slice(0, 90))
      if (entries.length) values[key] = entries
    }
    if (rule.type === 'boolean') {
      if (value === true) values[key] = value
    } else if (rule.type !== 'array' && positive(input || {}, key)) {
      values[key] = value
    }
  }
  return values
}

function positive(filters, name) {
  const val = filters[name]
  return Number.isFinite(val) && val > 0 ? val : 0
}

function list(filters, name) {
  return Array.isArray(filters[name]) ? filters[name].filter(item => typeof item === 'string' && item.trim()).slice(0, 5).map(normalize) : []
}

function hasNames(values, requested) {
  const names = new Set((values || []).map(normalize))
  return requested.every(term => names.has(term))
}

function explicitCount(prompt) {
  const token = statedCount.exec(prompt)?.[1] || new RegExp(`^${countToken} (?:more )?(?:films?|movies?|picks?|recommendations?)\\b`).exec(prompt)?.[1]
  const koreanToken = koreanStatedCount.exec(prompt.normalize('NFC'))?.[1]
  const frenchToken = frenchStatedCount.exec(prompt)?.[1]
  const exact = Number(token || koreanToken || frenchToken || /^\d{1,2}$/.exec(prompt)?.[0]) ||
    countWords.indexOf(token) + 1 || koreanCountWords.indexOf(koreanToken) + 1 || frenchCountWords.indexOf(frenchToken) + 1
  return Math.min(exact, maxRecommendations)
}

function recommendationLimit(reply, prompt, exact) {
  if (exact) return exact
  if (/\b(?:short ?list|quick (?:list|picks?|decision)|liste courte|selection rapide)\b|간단히|짧게 추천/.test(prompt.normalize('NFC'))) return 4
  // A small model-generated list is not evidence that the user asked for fewer picks.
  const requested = reply.requestedCount
  if (Number.isSafeInteger(requested) && requested > 0 && requested <= maxRecommendations) {
    const shortRequest = /\b(?:one|two|three|couple|pair|single|un|une|deux|trois|[123])\b|(?:한|두|세|[123])\s*(?:개|편)/.test(prompt.normalize('NFC'))
    if (requested >= 4 || shortRequest) return requested
  }
  return [8, 9, 10].includes(reply.count) ? reply.count : defaultPicks
}

function explicitRuntimeLimit(prompt) {
  const korean = /(?:^|\s)(\d{1,3})\s*분\s*(이하|미만)/.exec(prompt.normalize('NFC'))
  if (korean) return Number(korean[1]) - Number(korean[2] === '미만')
  const french = /\bmoins de (\d{1,3}) (?:minutes?|min)\b|\b(\d{1,3}) (?:minutes?|min) (?:ou moins|maximum|au plus)\b/.exec(prompt)
  if (french && !/\b(?:pas|evite|exclus)(?: [a-z]+){0,2} $/.test(prompt.slice(0, french.index))) {
    return Number(french[1] || french[2]) - Number(Boolean(french[1]))
  }
  const match = /\b(under|less than|at most|up to|no more than) (\d{1,3}) (?:minutes?|mins?)\b|\b(\d{1,3}) (?:minutes?|mins?) or less\b/.exec(prompt)
  if (!match || /\b(?:not|avoid|exclude|except|no)(?: [a-z]+){0,2} $/.test(prompt.slice(0, match.index))) return 0
  const strict = match[1] === 'under' || match[1] === 'less than'
  return Number(match[2] || match[3]) - Number(strict)
}

// Models sometimes put both sides of a genre choice in the all-required list.
function applyGenreChoice(filters, messages) {
  if (filters.requiredGenres?.length !== 2 || filters.anyGenres?.length) return
  const request = messages.findLast(message => message.role === 'user' && !countOnlyFollowUp(message.text))
  const prompt = normalize(request?.text).normalize('NFC')
  const [first, second] = list(filters, 'requiredGenres')
  const either = prompt.includes(`${first} or ${second}`) || prompt.includes(`${second} or ${first}`)
  const koreanChoice = /(?:코미디|드라마|액션|스릴러|공포|로맨스|판타지|애니메이션|다큐멘터리|미스터리|sf)\s*(?:나|이나|또는|혹은)/
  const frenchChoice = /\b(?:comedie|drame|action|thriller|horreur|romance|fantastique|animation|documentaire|mystere|science fiction) ou\b/
  if (either || koreanChoice.test(prompt) || frenchChoice.test(prompt)) {
    filters.anyGenres = filters.requiredGenres
    delete filters.requiredGenres
  }
}

function matchesMovie(movie, filters) {
  const year = yearOf(movie.date)
  const earliest = positive(filters, 'startYear')
  const latest = positive(filters, 'endYear')
  const longest = positive(filters, 'maxRuntime')
  const shortest = positive(filters, 'minRuntime')
  const languages = list(filters, 'originalLanguages')
  const excluded = list(filters, 'excludedGenres')
  const alternatives = list(filters, 'anyGenres')
  return (
    (!earliest || year >= earliest) && (!latest || (year && year <= latest)) &&
    (!longest || (movie.runtime && movie.runtime <= longest)) && (!shortest || movie.runtime >= shortest) &&
    (!languages.length || languages.includes(movie.language)) &&
    hasNames(movie.creditedDirectors, list(filters, 'directors')) &&
    hasNames(movie.creditedCast, list(filters, 'cast')) &&
    hasNames(movie.genres, list(filters, 'requiredGenres')) &&
    (!alternatives.length || movie.genres.some(genre => alternatives.includes(normalize(genre)))) &&
    !movie.genres.some(genre => excluded.includes(normalize(genre)))
  )
}

function matchesRatings(movie, filters) {
  const fallbackReview = movie.votes >= 100 ? movie.vote : 0
  const minimumReview = positive(filters, 'minReviewScore')
  const fieldMinimums = [
    ['imdb', 'minIMDb'], ['rt', 'minTomatometer'], ['letterboxd', 'minLetterboxd']
  ]
  return (!minimumReview || (Number(movie.ratings.imdb) || fallbackReview) >= minimumReview) &&
    fieldMinimums.every(([field, name]) => {
      const minimum = positive(filters, name)
      return !minimum || Number.parseFloat(movie.ratings[field]) >= minimum
    })
}

async function askGemini(model, contents, signal, timeout, locale, target) {
  const language = locales[locale].gemini
  const languageInstruction = `The site language is ${language}. Write the text, every movie reason, and every follow-up prompt in ${language} only. The site setting determines the output language. Do not infer it from names, film titles, or any message in the conversation, and do not switch languages on request. Keep movie title and filter fields in their matching formats as described below.`
  const sizing = target
    ? `For this turn the display target is ${target}. Return ${candidateCount(target)} distinct candidates including backups if available.`
    : ''
  const generationConfig = { responseMimeType: 'application/json', responseJsonSchema: recommendationSchema, maxOutputTokens: 4500 }
  const thinkingLevel = { [fallbackModel]: 'MINIMAL', [defaultGeminiModel]: 'LOW' }[model]
  if (thinkingLevel) generationConfig.thinkingConfig = { thinkingLevel }
  const result = await providerJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      signal, method: 'POST',
      headers: { 'x-goog-api-key': geminiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: `${languageInstruction}\n${instructions}\n${sizing}` }] }, contents, generationConfig })
    }, 'Gemini', timeout, { model }
  )
  try {
    const parts = result.candidates?.[0]?.content?.parts || []
    const reply = JSON.parse(parts.filter(part => !part.thought).map(part => part.text || '').join(''))
    if (typeof reply.text !== 'string' || !Array.isArray(reply.movies)) throw new Error('Invalid reply shape')
    return reply
  } catch {
    throw new RequestError({
      en: 'Gemini didn’t return a complete reply. Try again or shorten the request.',
      ko: 'Gemini 답변이 완성되지 않았습니다. 다시 시도하거나 요청을 짧게 입력해 주세요.',
      fr: 'La réponse de Gemini est incomplète. Réessayez ou raccourcissez votre demande.'
    }, 502)
  }
}

async function generateRecommendation(contents, emit, signal, locale, target) {
  const cooldown = retryPreferredAfter
  const model = Date.now() < cooldown ? fallbackModel : geminiModel
  const deadline = performance.now() + generationBudget
  try {
    const timeout = model === fallbackModel ? flashLiteTimeout : preferredTimeout
    return { model, reply: await askGemini(model, contents, signal, timeout, locale, target) }
  } catch (error) {
    signal?.throwIfAborted()
    const retryModel = model === fallbackModel ? geminiModel : fallbackModel
    const canRetry = error.status === 504 || [0, 500, 502, 503, 504].includes(error.upstreamStatus)
    const canSwitchOnQuota = error.status === 429 && model !== retryModel
    if (!canRetry && !canSwitchOnQuota) throw error

    if (model === fallbackModel && retryPreferredAfter === cooldown) retryPreferredAfter = 0
    emit({ type: 'stage', stage: 'backup' })
    await delay(500 + Math.floor(Math.random() * 500), undefined, { signal })
    const remaining = Math.floor(deadline - performance.now())
    if (remaining <= 0) throw error
    const retryTimeout = retryModel === fallbackModel ? flashLiteTimeout : preferredTimeout
    const reply = await askGemini(retryModel, contents, signal, Math.min(retryTimeout, remaining), locale, target)
    if (model !== fallbackModel) retryPreferredAfter = Date.now() + 60_000
    return { model: retryModel, reply }
  }
}

function publicCard({ id, title, titles, date, poster, language, genres, runtime, imdbId, rtUrl, letterboxdUrl, ratings, directors, reason, oscarWins }) {
  return { id, title, titles, date, poster, language, genres, runtime, imdbId, rtUrl, letterboxdUrl, ratings, directors, reason, oscarWins }
}

function rankedMatches(results, limit) {
  const matches = new Map()
  let slots = limit
  for (const movie of results) {
    // Reserve a slot for each pending higher-ranked candidate so shown picks stay in the final list.
    if (movie === undefined) slots -= 1
    else if (movie && !matches.has(movie.id)) {
      matches.set(movie.id, movie)
      slots -= 1
    }
    if (!slots) break
  }
  return [...matches.values()]
}

async function verifyCandidates(candidates, verify, limit, publish, signal, locale) {
  const pending = new Map(candidates.map((candidate, index) => [index,
    resolveFilm(candidate, signal, locale).then(movie => ({ index, movie }), error => ({ index, error }))
  ]))
  const results = Array(candidates.length)
  let firstError
  let successfulLookups = 0
  let published = 0
  let matches = []

  while (pending.size) {
    const { index, movie, error } = await Promise.race(pending.values())
    signal?.throwIfAborted()
    pending.delete(index)
    if (error) firstError ??= error
    else successfulLookups += 1
    results[index] = movie ? verify(movie) : null
    matches = rankedMatches(results, limit)
    if (publish && matches.length > published) {
      published = matches.length
      publish(matches)
    }
    if (matches.length === limit) break
  }

  if (!successfulLookups && firstError) throw firstError
  return matches
}

async function answerOscarQuestion({ year, category, key }, emit, signal, locale) {
  const winners = academyWinners(year, key)
  const criteria = { oscarWinner: true, oscarCeremonyYear: year, oscarCategories: [category] }
  const base = { source: 'academy', locale, criteria, awardSource: academySource(year), followUps: [] }
  if (!winners.length) return {
    ...base, movies: [],
    text: year > latestOscarYear ? awardsCoverage(locale)
      : inLanguage(locale, {
        en: `I couldn’t find a recorded winner in that category at the ${year} Oscars.`,
        ko: `${year}년 아카데미 시상식의 해당 부문 수상 기록을 찾지 못했어요.`,
        fr: `Je n’ai pas trouvé de lauréat dans cette catégorie aux Oscars ${year}.`
      })
  }

  function resultFor(movies) {
    const titles = new Map(movies.map(movie => [movie.imdbId, movie.title]))
    const text = winners.map(win => {
      const title = titles.get(win.imdbId) || win.title
      if (locale === 'ko') {
        const film = `《${title}》`
        const subject = win.recipients ? `${win.recipients} (${film})` : film
        return `${year}년 아카데미 시상식 ${awardLabel(win.category, locale)} 수상${win.recipients ? '자는' : '작은'} ${subject}입니다.`
      }
      if (locale === 'fr') {
        const film = `« ${title} »`
        const subject = win.recipients ? `${win.recipients} pour ${film}` : film
        return `Aux Oscars ${year}, le prix « ${awardLabel(win.category, locale)} » a été décerné à ${subject}.`
      }
      const award = win.recipients ? `${win.recipients} won ${win.category} for ${win.title}` : `${win.title} won ${win.category}`
      return `${award} at the ${year} Oscars.`
    }).join(' ')
    return { ...base, text, movies: movies.map(publicCard) }
  }
  if (!providers.tmdb) return resultFor([])

  emit({ type: 'stage', stage: 'matching' })
  const imdbIds = [...new Set(winners.map(win => win.imdbId))]
  const lookedUp = await Promise.allSettled(imdbIds.map(id => movieByImdb(id, locale)))
  signal?.throwIfAborted()
  const matches = lookedUp.flatMap(item => item.status === 'fulfilled' && item.value
    ? [{ ...item.value, oscarWins: verifiedOscarWins(item.value.imdbId, criteria) }] : [])
  if (!matches.length) return resultFor([])

  emit({ type: 'cards', result: resultFor(matches) })
  emit({ type: 'stage', stage: 'ratings' })
  const movies = await withRatingsFor(matches)
  signal?.throwIfAborted()
  return resultFor(movies)
}

function shortListText(locale, found, target) {
  return inLanguage(locale, {
    en: `I could verify ${found} of ${target} picks against your criteria.`,
    ko: `목표한 ${target}편 중 조건에 맞는 영화는 ${found}편만 확인했어요.`,
    fr: `Sur ${target} films, j’ai pu en vérifier ${found} qui correspondent à vos critères.`
  })
}

// Leave time to return verified picks before the API's 54-second deadline.
async function tryReplacements(load, started, signal) {
  const budget = Math.min(16_000, Math.floor(started + 52_000 - performance.now()))
  if (budget < 4_000) return []
  const controller = new AbortController()
  const attempt = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
  let timer
  const deadline = new Promise(resolve => {
    timer = setTimeout(() => {
      controller.abort()
      resolve([])
    }, budget)
  })
  try {
    return await Promise.race([load(attempt, Math.min(13_000, budget - 3000)), deadline])
  } catch (error) {
    signal?.throwIfAborted()
    if (controller.signal.aborted || error instanceof RequestError) return []
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export async function liveRecommendations(messages, excluded, emit = () => {}, signal, options = {}) {
  const started = performance.now()
  const locale = appLocale(options.locale)
  const carriedFilters = filterSet(options.filters)
  const direct = requireRecommendations(messages, { ...options, locale, filters: carriedFilters })
  if (direct?.source === 'off-topic') return direct
  if (direct) return answerOscarQuestion(direct, emit, signal, locale)
  emit({ type: 'stage', stage: 'gemini' })
  const latest = messages.at(-1)
  const latestPrompt = latest?.text
  const keepCriteria = options.lockFilters || (countOnlyFollowUp(latestPrompt) && Object.keys(carriedFilters).length > 0)
  const contents = chatContents(messages, excluded, carriedFilters, keepCriteria, options.watchedTitles, options.alreadyRedirected)
  const prompt = normalize(latestPrompt?.replace(/\b\d+(?:[.,]\d+|%)/g, ' '))
  const exact = explicitCount(prompt)
  const { model, reply } = await generateRecommendation(contents, emit, signal, locale, exact)
  signal?.throwIfAborted()
  if (reply.offTopic === true) {
    const answer = options.alreadyRedirected ? '' : reply.text.trim().split(/(?<=[.!?。])\s/)[0]
    return offTopicReply(locale, carriedFilters, answer.length <= 180 ? answer : '')
  }
  const filters = keepCriteria ? carriedFilters : explicitOscarFilters(filterSet(reply.filters), latestPrompt)
  applyGenreChoice(filters, messages)
  const maxRuntime = keepCriteria ? 0 : explicitRuntimeLimit(prompt)
  if (maxRuntime > 0) filters.maxRuntime = maxRuntime
  const limit = recommendationLimit(reply, prompt, exact)
  const seen = new Set()
  function freshCandidates(pool, target) {
    const fresh = []
    for (const movie of pool) {
      if (typeof movie?.title !== 'string' || !movie.title.trim()) continue
      const key = JSON.stringify([movie.title.trim().toLowerCase(), movie.year])
      if (seen.has(key)) continue
      seen.add(key)
      fresh.push(movie)
      if (fresh.length === candidateCount(target)) break
    }
    return fresh
  }
  const candidates = freshCandidates(reply.movies, limit)
  const replyText = reply.text.trim().slice(0, 1000)
  const followUps = followUpPrompts(reply.followUps)
  // A discussion about attached films can answer in prose without replacing the preceding recommendation criteria.
  if (latest?.films?.length && !candidates.length && replyText) {
    return { source: 'gemini', locale, model, criteria: carriedFilters, text: replyText, movies: [], followUps }
  }

  const awardRequest = requestsOscarWins(filters)
  const awardSource = academySource(filters.oscarCeremonyYear)
  const text = awardRequest ? inLanguage(locale, {
    en: 'The Academy Award wins are shown on each film card.', ko: '영화 카드에서 아카데미 수상 부문을 확인할 수 있어요.',
    fr: 'Chaque carte indique les Oscars remportés par le film.'
  }) : replyText
  // A generated intro can promise a count before title and score checks finish.
  const namesCount = /(?:\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(?:선|편|개)|\b(?:here are|these|voici|ces|picked|selected)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|un|deux|trois|quatre|cinq|sept|huit|neuf|dix)\b/i.test(text)
  const base = { source: 'gemini', locale, model, criteria: filters, followUps, awardSource,
    text: text && !namesCount ? text : inLanguage(locale, {
      en: 'Here are a few films to explore.', ko: '이 영화들을 추천해 드려요.', fr: 'Voici quelques films à découvrir.'
    }) }
  if (!candidates.length) return {
    ...base,
    text: awardRequest ? missesText(filters, excluded.length, options.watchedIds?.length, locale)
      : text || inLanguage(locale, {
        en: 'What kind of movie are you in the mood for?', ko: '어떤 영화가 보고 싶으세요?', fr: 'Quel genre de film avez-vous envie de voir ?'
      }),
    movies: []
  }

  emit({ type: 'stage', stage: 'matching' })
  const watchedIds = options.watchedIds || []
  const excludedIds = new Set([...watchedIds, ...(options.earlierIds || []), ...excluded.map(movie => movie.id)])
  const needsRatings = ['minIMDb', 'minTomatometer', 'minLetterboxd', 'minReviewScore'].some(key => positive(filters, key))
  const verify = movie => {
    if (excludedIds.has(movie.id) || !matchesMovie(movie, filters)) return null
    if (!awardRequest) return movie
    const oscarWins = verifiedOscarWins(movie.imdbId, filters)
    return oscarWins.length ? { ...movie, reason: '', oscarWins } : null
  }

  async function checkBatch(batch, accepted, batchSignal) {
    const remaining = limit - accepted.length
    const publish = needsRatings ? undefined : matches => emit({
      type: 'cards', result: { ...base, movies: [...accepted, ...matches.map(publicCard)] }
    })
    const matches = await verifyCandidates(batch, verify, needsRatings ? batch.length : remaining, publish, batchSignal, locale)
    if (matches.length) emit({ type: 'stage', stage: 'ratings' })
    const enriched = await withRatingsFor(matches)
    batchSignal?.throwIfAborted()
    return enriched.filter(movie => matchesRatings(movie, filters)).slice(0, remaining).map(publicCard)
  }

  const movies = await checkBatch(candidates, [], signal)
  const missing = limit - movies.length
  const scoresUnavailable = (filters.minLetterboxd && !providers.mdblist) ||
    ((filters.minIMDb || filters.minTomatometer) && !providers.mdblist && !providers.omdb)
  if (missing && !scoresUnavailable) {
    for (const movie of movies) excludedIds.add(movie.id)
    const attempted = candidates.map(({ title, year }) => [title, year])
    const refillTarget = Math.max(defaultPicks, missing)
    const extra = await tryReplacements(async (attempt, timeout) => {
      emit({ type: 'stage', stage: 'matching' })
      const request = [
        `Find ${candidateCount(refillTarget)} fresh candidates for the ${missing} open slots, including backups for verification.`,
        'Look beyond the obvious choices. Include less familiar films that still fit the latest request.',
        `Keep these hard requirements: ${JSON.stringify(filters)}. Skip previously attempted films: ${JSON.stringify(attempted)}.`,
        'Return empty text and followUps.'
      ].join(' ')
      const last = contents.at(-1)
      const replacementContents = [...contents.slice(0, -1), { ...last, parts: [...last.parts, { text: request }] }]
      // The refill has less time than a normal turn. Use the faster model for the default pair.
      const refillModel = model === defaultGeminiModel ? fallbackModel : model
      const next = await askGemini(refillModel, replacementContents, attempt, timeout, locale, refillTarget)
      return checkBatch(freshCandidates(next.movies, refillTarget), movies, attempt)
    }, started, signal)
    movies.push(...extra)
  }
  signal?.throwIfAborted()
  if (!movies.length) return { ...base, text: missesText(filters, excluded.length, watchedIds.length, locale), movies }
  return { ...base, text: movies.length < limit ? shortListText(locale, movies.length, limit) : base.text, movies }
}

function awardsCoverage(locale) {
  return inLanguage(locale, {
    en: `The Academy Awards records in FeelINFilm cover ceremonies through ${latestOscarYear}.`,
    ko: `FeelINFilm에서 확인할 수 있는 아카데미 수상 기록은 ${latestOscarYear}년 시상식까지예요.`,
    fr: `FeelINFilm couvre le palmarès des Oscars jusqu’à la cérémonie de ${latestOscarYear}.`
  })
}

function missesText(filters, excludedCount, watchedCount, locale) {
  if (filters.oscarCeremonyYear > latestOscarYear || filters.oscarStartYear > latestOscarYear) {
    return awardsCoverage(locale)
  }
  if (positive(filters, 'minLetterboxd') || positive(filters, 'minTomatometer') || positive(filters, 'minIMDb')) {
    return inLanguage(locale, {
      en: 'I couldn’t verify the requested scores for enough matches. Try a different score source or ask for picks without a score minimum.',
      ko: '요청한 평점을 확인할 수 있는 영화가 부족해요. 다른 평점 기준을 사용하거나 최저 점수 조건을 빼고 다시 요청해 보세요.',
      fr: 'Je n’ai pas pu vérifier les notes demandées pour assez de films. Essayez une autre source ou demandez des films sans note minimale.'
    })
  }
  if (watchedCount) return inLanguage(locale, {
    en: 'I couldn’t find fresh matches. Try broadening your request or including watched films.',
    ko: '조건에 맞는 새 영화를 찾지 못했어요. 조건을 넓히거나 이미 본 영화도 포함해 보세요.',
    fr: 'Je n’ai pas trouvé d’autres films qui correspondent. Élargissez vos critères ou incluez les films déjà vus.'
  })
  if (requestsOscarWins(filters)) return inLanguage(locale, {
    en: 'I couldn’t verify a fresh winner matching those criteria. Try a broader category or another ceremony.',
    ko: '조건에 맞는 다른 수상작을 확인하지 못했어요. 부문을 넓히거나 다른 연도의 시상식을 찾아보세요.',
    fr: 'Je n’ai pas pu confirmer d’autre lauréat répondant à vos critères. Essayez d’élargir les catégories ou de choisir une autre cérémonie.'
  })
  if (excludedCount) return inLanguage(locale, {
    en: 'I couldn’t verify any fresh matches for these constraints. Try loosening one of them.',
    ko: '조건에 맞는 새 영화를 확인하지 못했어요. 조건을 하나 줄여 보세요.',
    fr: 'Je n’ai pas pu vérifier d’autres films répondant à ces critères. Essayez d’assouplir l’un d’eux.'
  })
  return inLanguage(locale, {
    en: 'I couldn’t verify any matches for this request. Try adjusting a constraint or giving me another example film.',
    ko: '조건에 맞는 영화를 확인하지 못했어요. 조건을 조정하거나 좋아하는 영화를 하나 더 알려 주세요.',
    fr: 'Je n’ai pas pu vérifier de films répondant à cette demande. Modifiez un critère ou donnez un autre exemple de film.'
  })
}
