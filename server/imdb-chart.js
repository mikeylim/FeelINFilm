import { cacheFor, providerJson, RequestError } from './upstream.js'

const key = process.env.MDBLIST_API_KEY?.trim()
const chartSize = 250
const apiUrl = 'https://api.mdblist.com/lists/101881/items'
const posterPattern = /^https:\/\/image\.tmdb\.org\/t\/p\/w\d+\/[\w.-]+$/
const chartUnavailable = {
  en: 'The IMDb chart is incomplete right now. Try again shortly.',
  ko: '현재 IMDb 순위 목록이 완전하지 않습니다. 잠시 후 다시 시도해 주세요.',
  fr: 'Le classement IMDb est incomplet pour le moment. Réessayez dans un instant.'
}

export function liveImdbChart() {
  if (!key) {
    throw new RequestError({
      en: 'The IMDb Top 250 needs an MDBList API key.',
      ko: 'IMDb Top 250을 보려면 MDBList API 키가 필요합니다.',
      fr: 'Le top 250 IMDb nécessite une clé API MDBList.'
    }, 503)
  }
  return cacheFor('mdblist:imdb-top-250', 60 * 60_000, async () => {
    const query = new URLSearchParams({ apikey: key, limit: chartSize, append_to_response: 'poster' })
    const data = await providerJson(`${apiUrl}?${query}`, {}, 'MDBList', 5500)
    const entries = Array.isArray(data) ? data : data?.movies
    if (!Array.isArray(entries) || entries.length !== chartSize || !entries.every(entry =>
      entry?.mediatype === 'movie' && Number.isSafeInteger(entry.rank) && entry.rank > 0 &&
      Number.isSafeInteger(entry.ids?.tmdb) && entry.ids.tmdb > 0 && /^tt\d{7,11}$/.test(entry.ids.imdb) &&
      typeof entry.title === 'string' && entry.title.trim()
    )) throw new RequestError(chartUnavailable, 502)

    const ordered = entries.toSorted((a, b) => a.rank - b.rank)
    if ([entry => entry.rank, entry => entry.ids.tmdb, entry => entry.ids.imdb]
      .some(identity => new Set(ordered.map(identity)).size !== chartSize)) {
      throw new RequestError(chartUnavailable, 502)
    }
    return { movies: ordered.map((entry, index) => ({
      id: entry.ids.tmdb, imdbId: entry.ids.imdb, title: entry.title, chartRank: index + 1,
      date: typeof entry.release_date === 'string' ? entry.release_date : '',
      language: typeof entry.language === 'string' ? entry.language : '',
      runtime: Number.isFinite(entry.runtime) ? entry.runtime : undefined,
      poster: typeof entry.poster === 'string' && posterPattern.test(entry.poster) ? entry.poster : ''
    })) }
  })
}
