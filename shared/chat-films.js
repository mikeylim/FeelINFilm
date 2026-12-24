export const maxChatFilms = 10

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
