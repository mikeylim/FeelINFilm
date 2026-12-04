export const importBatchSize = 12
export const libraryRatingBatchSize = 20

const tmdbIdPattern = /^\d{1,10}$/
const imdbIdPattern = /^tt\d{7,11}$/i

export function filmIdsFromUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    const link = new URL(value.trim())
    if (!['http:', 'https:'].includes(link.protocol)) return {}
    const host = link.hostname.replace(/^www\./, '')
    if (host === 'themoviedb.org') {
      const id = link.pathname.match(/^\/movie\/(\d{1,10})(?:[-/]|$)/)?.[1]
      if (id) return { tmdbId: Number(id) }
    }
    if (host === 'imdb.com') {
      const id = link.pathname.match(/^\/title\/(tt\d{7,11})(?:\/|$)/i)?.[1]
      if (id) return { imdbId: id.toLowerCase() }
    }
  } catch { /* Other titles are matched by their names. */ }
  return {}
}

export function importLookup(row) {
  const title = typeof row?.title === 'string' ? row.title.trim().slice(0, 200) : ''
  const year = typeof row?.year === 'string' || typeof row?.year === 'number' ? Number(row.year) : NaN
  const id = typeof row?.tmdbId === 'number' ? String(row.tmdbId) : row?.tmdbId
  const tmdbId = typeof id === 'string' && tmdbIdPattern.test(id.trim()) && Number(id) > 0 ? Number(id) : undefined
  const imdbId = typeof row?.imdbId === 'string' && imdbIdPattern.test(row.imdbId) ? row.imdbId.toLowerCase() : undefined
  const directors = Array.isArray(row?.directors) ? row.directors.filter(name => typeof name === 'string' && name.trim())
    .slice(0, 5).map(name => name.trim().slice(0, 100)) : []
  return { title, year: Number.isInteger(year) && year >= 1870 && year <= 2100 ? year : undefined, tmdbId, imdbId, directors }
}

export function libraryRatingFilm(value) {
  const id = value?.id
  if (!Number.isSafeInteger(id) || id <= 0 || id > 9_999_999_999) return null
  const imdbId = typeof value.imdbId === 'string' && imdbIdPattern.test(value.imdbId) ? value.imdbId.toLowerCase() : undefined
  return { id, imdbId }
}
