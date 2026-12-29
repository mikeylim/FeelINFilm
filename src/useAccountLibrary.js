import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { filmCard, refreshFilms } from './film-library'
import { isStarRating, parseCalendarDate } from './utils'

const empty = { watchlist: [], watched: [] }
const rowFields = 'list,movie_id,movie,added_at,watched_on,star_rating'
const keyFields = 'user_id,list,movie_id'
const table = client => client.from('user_films')

async function result(query) {
  const { data, error } = await query
  if (error) throw error
  return data
}

function filmEntry(row) {
  const metadata = { ...row.movie, id: row.movie_id }
  return row.list === 'watchlist' ? { ...metadata, savedAt: row.added_at }
    : { ...metadata, markedWatchedAt: row.added_at, watchedOn: row.watched_on || undefined,
      starRating: row.star_rating == null ? undefined : Number(row.star_rating) }
}

async function loadLibrary(client, userId, signal) {
  const lists = { watchlist: [], watched: [] }
  const pageSize = 500
  for (let start = 0; ; start += pageSize) {
    const rows = await result(table(client).select(rowFields).eq('user_id', userId).order('list').order('movie_id')
      .range(start, start + pageSize - 1).abortSignal(signal))
    for (const row of rows) lists[row.list].push(filmEntry(row))
    if (rows.length < pageSize) return lists
  }
}

function applyRow(lists, list, id, row) {
  const previous = lists[list].filter(film => film.id !== id)
  return { ...lists, [list]: row ? [filmEntry(row), ...previous] : previous }
}

function importRows(userId, lists) {
  return Object.entries(lists).flatMap(([list, films]) => films.map(film => {
    const date = list === 'watched' ? film.markedWatchedAt : film.savedAt
    return {
      user_id: userId, list, movie_id: film.id, movie: filmCard(film),
      added_at: typeof date === 'string' && Number.isFinite(Date.parse(date)) ? new Date(date).toISOString() : null,
      watched_on: list === 'watched' && parseCalendarDate(film.watchedOn) ? film.watchedOn : null,
      star_rating: list === 'watched' && isStarRating(film.starRating) ? film.starRating : null
    }
  }))
}

export function useAccountLibrary(client, userId) {
  const [revision, reload] = useReducer(value => value + 1, 0)
  const scope = useMemo(() => ({ userId, revision }), [userId, revision])
  const [view, setView] = useState(null)
  const pending = useRef(null)
  const active = view?.scope === scope ? view : null
  const lists = active?.lists || empty

  useEffect(() => {
    if (!scope.userId) return
    const controller = new AbortController()
    loadLibrary(client, scope.userId, controller.signal).then(lists => {
      if (!controller.signal.aborted) setView({ scope, lists })
    }).catch(() => {
      if (!controller.signal.aborted) setView({ scope, error: 'Couldn’t load your account library.' })
    })
    return () => controller.abort()
  }, [client, scope])

  const refresh = useCallback(updates => {
    const byId = new Map(updates.map(film => [film.id, film]))
    setView(previous => {
      if (previous?.scope !== scope || !previous.lists) return previous
      const { watchlist, watched } = previous.lists
      const next = { watchlist: refreshFilms(watchlist, byId), watched: refreshFilms(watched, byId) }
      return next.watchlist === watchlist && next.watched === watched ? previous : { ...previous, lists: next }
    })
  }, [scope])

  async function mutate(work, failure = 'Couldn’t save your last library change. Try again.') {
    if (!active?.lists || pending.current?.scope === scope) return false
    const ticket = { scope }
    pending.current = ticket
    const update = patch => setView(previous => previous?.scope === scope ? { ...previous, ...patch(previous) } : previous)
    const apply = transform => update(previous => ({ lists: transform(previous.lists) }))
    update(() => ({ saving: true, error: null }))
    try {
      await work(apply)
      return pending.current === ticket
    } catch {
      update(() => ({ error: failure }))
      return false
    } finally {
      if (pending.current === ticket) pending.current = null
      update(() => ({ saving: false }))
    }
  }

  function toggle(list, movie) {
    return mutate(async apply => {
      let row
      if (lists[list].some(film => film.id === movie.id)) {
        await result(table(client).delete().eq('user_id', userId).eq('list', list).eq('movie_id', movie.id))
      } else {
        row = await result(table(client).upsert({ user_id: userId, list, movie_id: movie.id, movie: filmCard(movie) },
          { onConflict: keyFields, ignoreDuplicates: true }).select(rowFields).maybeSingle())
        row ??= await result(table(client).select(rowFields).eq('user_id', userId).eq('list', list).eq('movie_id', movie.id).maybeSingle())
      }
      apply(current => applyRow(current, list, movie.id, row))
    })
  }

  function editWatched(id, fields) {
    return mutate(async apply => {
      const row = await result(table(client).update(fields).eq('user_id', userId).eq('list', 'watched').eq('movie_id', id).select(rowFields).maybeSingle())
      apply(current => applyRow(current, 'watched', id, row))
    })
  }

  function setStarRating(movie, rating) {
    if (rating === undefined) return editWatched(movie.id, { star_rating: null })
    if (!isStarRating(rating)) return false
    return mutate(async apply => {
      const row = await result(client.rpc('rate_watched_film', {
        owner: userId, film_id: movie.id, film: filmCard(movie), rating
      }).select(rowFields).single())
      apply(current => applyRow(current, 'watched', movie.id, row))
    })
  }

  function importFilms(library, report) {
    return mutate(async apply => {
      const rows = importRows(userId, library)
      let added = 0
      for (let start = 0; start < rows.length; start += 100) {
        const batch = rows.slice(start, start + 100)
        const inserted = await result(table(client).upsert(batch,
          { onConflict: keyFields, ignoreDuplicates: true }).select(rowFields))
        apply(current => inserted.reduce((next, row) => applyRow(next, row.list, row.movie_id, row), current))
        added += inserted.length
        report({ added, processed: start + batch.length })
      }
    }, 'Couldn’t finish importing films. You can try again.')
  }

  return {
    movies: lists.watchlist, watchedMovies: lists.watched,
    toggle: movie => toggle('watchlist', movie), toggleWatched: movie => toggle('watched', movie),
    saveViewing(id, date, rating) {
      if (date && !parseCalendarDate(date)) return false
      if (rating !== undefined && !isStarRating(rating)) return false
      return editWatched(id, { watched_on: date || null, star_rating: rating ?? null })
    },
    setStarRating, refresh, importFilms, reload,
    actionsDisabled: !active?.lists || active.saving,
    libraryLoading: Boolean(userId && !active), libraryError: active?.error, libraryCanReload: Boolean(active && !active.saving),
    librarySaving: Boolean(active?.saving)
  }
}
