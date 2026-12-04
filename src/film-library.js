import { isStarRating, readStorage } from './utils'

export function readFilms(key) {
  const saved = readStorage(key, [])
  if (!Array.isArray(saved)) return []
  const valid = saved.filter(movie => Number.isSafeInteger(movie?.id) && movie.id > 0 && typeof movie.title === 'string' && movie.title.trim())
  const films = [...new Map(valid.map(movie => [movie.id, movie])).values()]
  if (key !== 'watched') return films

  return films.map(movie => {
    if (!Object.hasOwn(movie, 'personalRating')) return movie
    const { personalRating, ...entry } = movie
    const validOldScore = typeof personalRating === 'number' && personalRating >= 0.5 && personalRating <= 10 && Number.isInteger(personalRating * 2)
    // Convert the previous ten-point rating to the nearest half star once.
    return validOldScore && !isStarRating(entry.starRating) ? { ...entry, starRating: Math.round(personalRating) / 2 } : entry
  })
}

export function filmCard(movie, existing = {}) {
  return {
    id: movie.id,
    title: movie.title || existing.title,
    titles: { ...(existing.titles || (existing.title ? { en: existing.title } : {})),
      ...(movie.titles || (movie.title ? { en: movie.title } : {})) },
    date: movie.date || existing.date,
    poster: movie.poster || existing.poster,
    language: movie.language || existing.language,
    genres: movie.genres?.length ? movie.genres : existing.genres,
    runtime: movie.runtime || existing.runtime,
    imdbId: movie.imdbId || existing.imdbId,
    rtUrl: movie.rtUrl || existing.rtUrl,
    letterboxdUrl: movie.letterboxdUrl || existing.letterboxdUrl,
    ratings: {
      imdb: movie.ratings?.imdb || existing.ratings?.imdb,
      rt: movie.ratings?.rt || existing.ratings?.rt,
      letterboxd: movie.ratings?.letterboxd || existing.ratings?.letterboxd
    }
  }
}

export function refreshFilms(films, byId) {
  let changed = false
  const next = films.map(movie => {
    const update = byId.get(movie.id)
    if (!update) return movie
    const updated = { ...movie, ...filmCard(update, movie) }
    if (JSON.stringify(movie) === JSON.stringify(updated)) return movie
    changed = true
    return updated
  })
  return changed ? next : films
}
