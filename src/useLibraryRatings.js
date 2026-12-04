import { useEffect, useMemo, useReducer, useState } from 'react'
import { libraryRatingBatchSize, libraryRatingFilm } from '../shared/library-import.js'
import { api, readStorage, saveStorage } from './utils'

const storageKey = 'library-public-ratings'
const ratingKeys = ['imdb', 'rt', 'letterboxd']
const populatedTtl = 6 * 60 * 60_000
const emptyTtl = 5 * 60_000
const maxSnapshots = 2500

function readRatings() {
  const stored = readStorage(storageKey, {})
  return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
}

function withCachedRatings(movie, snapshot) {
  if (!snapshot) return movie
  const { ratings, rtUrl, letterboxdUrl, imdbId, runtime } = snapshot
  return {
    ...movie,
    imdbId: movie.imdbId || imdbId,
    rtUrl: movie.rtUrl || rtUrl,
    letterboxdUrl: movie.letterboxdUrl || letterboxdUrl,
    runtime: movie.runtime || runtime,
    ratings: Object.fromEntries(ratingKeys.map(key => [key, movie.ratings?.[key] || ratings?.[key]]))
  }
}

function recentFirst(a, b) {
  const time = movie => Date.parse(movie.markedWatchedAt || movie.savedAt) || 0
  return time(b) - time(a)
}

export function useLibraryRatings(movies, paused, locale) {
  const [snapshots, setSnapshots] = useState(readRatings)
  const [status, setStatus] = useState('')
  const [attempt, retry] = useReducer(value => value + 1, 0)

  useEffect(() => {
    setStatus('')
    if (paused || !movies.length) return

    let cache = readRatings()
    setSnapshots(cache)
    const now = Date.now()
    const pending = movies.filter(movie => {
      if (ratingKeys.every(key => movie.ratings?.[key])) return false
      const saved = cache[movie.id]
      const ttl = ratingKeys.some(key => saved?.ratings?.[key]) ? populatedTtl : emptyTtl
      return !saved?.checkedAt || now - saved.checkedAt > ttl
    }).sort(recentFirst).map(libraryRatingFilm).filter(Boolean)
    if (!pending.length) return

    const controller = new AbortController()
    const { signal } = controller
    setStatus('loading')

    async function load() {
      try {
        for (let first = 0; first < pending.length; first += libraryRatingBatchSize) {
          const films = pending.slice(first, first + libraryRatingBatchSize)
          const result = await api('films/ratings', {
            method: 'POST', locale, signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ films })
          })
          signal.throwIfAborted()
          if (!result.available) break
          const requested = new Set(films.map(film => film.id))
          const checkedAt = Date.now()
          cache = { ...cache, ...readRatings() }
          for (const movie of result.movies) {
            if (!requested.has(movie.id)) continue
            const previous = cache[movie.id] || {}
            cache[movie.id] = { ...withCachedRatings(movie, previous), checkedAt }
          }
          const newest = Object.values(cache).filter(movie => Number.isSafeInteger(movie?.id))
            .sort((a, b) => b.checkedAt - a.checkedAt).slice(0, maxSnapshots)
          cache = Object.fromEntries(newest.map(movie => [movie.id, movie]))
          saveStorage(storageKey, cache)
          setSnapshots(cache)
        }
        setStatus('')
      } catch {
        if (!signal.aborted) setStatus('failed')
      }
    }

    load()
    return () => controller.abort()
  }, [movies, paused, locale, attempt])

  const enriched = useMemo(() => movies.map(movie => withCachedRatings(movie, snapshots[movie.id])), [movies, snapshots])
  return { movies: enriched, status, retry }
}
