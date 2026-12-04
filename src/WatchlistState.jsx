import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useAccount } from './AccountState'
import { filmCard, readFilms, refreshFilms } from './film-library'
import { useAccountLibrary } from './useAccountLibrary'
import { isStarRating, parseCalendarDate, readStorage, saveStorage } from './utils'

const WatchlistContext = createContext(null)

function useLocalValue(key, read) {
  const [value, setValue] = useState(() => read(key))

  useEffect(() => {
    saveStorage(key, value)
  }, [key, value])

  useEffect(() => {
    function sync(event) {
      if (event.key === null || event.key === `feelinfilm.${key}`) setValue(read(key))
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key, read])

  return [value, setValue]
}

function useFilmList(key, timestampKey) {
  const [movies, setMovies] = useLocalValue(key, readFilms)

  const toggle = useCallback(movie => {
    const timestamp = new Date().toISOString()
    setMovies(current => current.some(item => item.id === movie.id)
      ? current.filter(item => item.id !== movie.id)
      : [{ ...filmCard(movie), [timestampKey]: timestamp }, ...current])
    return true
  }, [setMovies, timestampKey])

  const refresh = useCallback(byId => setMovies(current => refreshFilms(current, byId)), [setMovies])

  return { movies, setMovies, toggle, refresh }
}

const readExcludeWatched = key => readStorage(key, true) !== false

function useGuestLibrary() {
  const { movies, toggle, refresh: refreshSaved } = useFilmList('watchlist', 'savedAt')
  const {
    movies: watchedMovies, setMovies: setWatchedMovies, toggle: toggleWatched, refresh: refreshWatched
  } = useFilmList('watched', 'markedWatchedAt')
  const setWatchedOn = useCallback((id, date) => {
    if (date && !parseCalendarDate(date)) return false
    const watchedOn = date || undefined
    setWatchedMovies(current => current.map(movie => movie.id === id && movie.watchedOn !== watchedOn
      ? { ...movie, watchedOn } : movie))
    return true
  }, [setWatchedMovies])

  const setStarRating = useCallback((movie, starRating) => {
    if (starRating !== undefined && !isStarRating(starRating)) return false
    const markedWatchedAt = new Date().toISOString()
    setWatchedMovies(current => {
      const existing = current.find(entry => entry.id === movie.id)
      if (existing?.starRating === starRating) return current
      if (!existing) return [{ ...filmCard(movie), starRating, markedWatchedAt }, ...current]
      return current.map(entry => entry === existing ? { ...entry, starRating } : entry)
    })
    return true
  }, [setWatchedMovies])

  const refresh = useCallback(updates => {
    const byId = new Map(updates.map(movie => [movie.id, movie]))
    refreshSaved(byId)
    refreshWatched(byId)
  }, [refreshSaved, refreshWatched])

  return { movies, toggle, watchedMovies, toggleWatched, setWatchedOn, setStarRating, refresh }
}

export function WatchlistProvider({ children }) {
  const { client, user, loading } = useAccount()
  const guest = useGuestLibrary()
  const account = useAccountLibrary(client, user?.id)
  const library = user || loading ? account : guest
  const [excludeWatched, setExcludeWatched] = useLocalValue('excludeWatched', readExcludeWatched)
  const savedIds = new Set(library.movies.map(movie => movie.id))
  const watchedById = new Map(library.watchedMovies.map(movie => [movie.id, movie]))
  return <WatchlistContext.Provider value={{
    ...library, savedIds, watchedById, excludeWatched, setExcludeWatched,
    actionsDisabled: loading || Boolean(user && account.actionsDisabled),
    libraryLoading: loading || account.libraryLoading,
    guestCount: guest.movies.length + guest.watchedMovies.length,
    importGuest: () => account.importFilms({ watchlist: guest.movies, watched: guest.watchedMovies })
  }}>{children}</WatchlistContext.Provider>
}

export function useWatchlist() {
  return useContext(WatchlistContext)
}
