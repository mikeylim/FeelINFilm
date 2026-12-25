export const maxChatFilms = 10

const requestStart = /^(?:show me|recommend|find|suggest|give me|list|compare|tell me|pick|focus on|narrow|include|exclude|filter|sort|i want|i[’']d like|montre-moi|propose-moi|recommande-moi|donne-moi|trouve-moi|suggère-moi|je veux|je voudrais)\s/i
const koreanRequestEnd = /(?:주세요|해줘|줘요|싶어요|부탁해요)$/

// Also handle questions stored in chats created before prompts were written as requests.
export function followUpPrompts(values) {
  if (!Array.isArray(values)) return []
  const prompts = new Set()
  for (const value of values) {
    if (typeof value !== 'string') continue
    const request = value.trim().replace(/^[“"«]|[”"»]$/g, '').trim()
      .replace(/[.?!？。！]+$/, '').trim()
      .replace(/^(?:would you like|do you want) to (?:see|explore|focus on|watch|discover) /i, 'Show me ')
      .replace(/^(?:would you like|do you want) (?:to )?(more |other |another |some )/i, 'Show me $1')
      .replace(/^(?:voulez-vous|souhaitez-vous|veux-tu) (?:voir |découvrir )?(?!que )/i, 'Montre-moi ')
      .replace(/(?:추천해 드릴까요|추천해드릴까요|추천할까요|추천하시겠어요)$/, '추천해 주세요')
    if (!request || request.length > 110 || /[?？]/.test(request)) continue
    if (!requestStart.test(request) && !koreanRequestEnd.test(request)) continue
    prompts.add(request + '.')
    if (prompts.size === 2) break
  }
  return [...prompts]
}

// Build exclusions before trimming the conversation to the model's context window.
export function recommendationHistory(messages) {
  const shown = new Map()
  for (const message of messages) {
    if (message.role !== 'assistant') continue
    for (const movie of message.movies || []) {
      if (!Number.isSafeInteger(movie.id) || movie.id <= 0) continue
      shown.delete(movie.id)
      shown.set(movie.id, { id: movie.id, title: movie.title.slice(0, 180) })
    }
  }
  const films = [...shown.values()]
  // Only recent titles go to Gemini. Older IDs still protect the verified results.
  return { exclude: films.slice(-75), earlierIds: films.slice(0, -75).map(movie => movie.id) }
}

// A standalone request for a new batch can follow an earlier recommendation.
export function countOnlyFollowUp(text) {
  const prompt = text.trim().replace(/[.!?]+$/, '').trim()
  return /^(?:영화\s*)?(?:\d{1,3}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(?:개|편)\s*(?:정도|쯤|가량)?\s*(?:만|더)?\s*(?:추천|골라|알려|보여)?\s*(?:해|해줘|해줘요|해주실래요|부탁해요|해\s*주세요|주세요)?$/.test(prompt) ||
    /^(?:(?:give me|recommend|suggest|show me|donne moi|propose moi) )?(?:about |around |environ )?\d{1,2}(?: more)?(?: movies| films| picks| recommendations)?(?: please| de plus)?$/i.test(prompt)
}

export function normalizeChatFilms(value) {
  if (!Array.isArray(value)) return []
  const films = new Map()
  for (const film of value) {
    if (films.size >= maxChatFilms) break
    const id = film?.id
    const title = typeof film?.title === 'string' ? film.title.trim().slice(0, 240) : ''
    if (!Number.isSafeInteger(id) || id <= 0 || films.has(id) || !title) continue
    const { year, runtime } = film
    films.set(id, {
      id, title,
      year: Number.isInteger(year) && year >= 1000 && year <= 9999 ? year : undefined,
      runtime: Number.isSafeInteger(runtime) && runtime > 0 ? runtime : undefined
    })
  }
  return [...films.values()]
}

// Keep the full transcript on screen, but omit unrelated exchanges from later Gemini calls.
export function filmChatContext(messages) {
  const filmHistory = messages.filter((message, index) =>
    message.source !== 'off-topic' && !(message.role === 'user' && messages[index + 1]?.source === 'off-topic'))
  return { filmHistory, alreadyRedirected: filmHistory.length !== messages.length }
}
