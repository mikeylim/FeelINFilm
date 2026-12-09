import React, { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { useLanguage } from './Language'
import { MovieCard } from './Movies'
import { useLibraryRatings } from './useLibraryRatings'
import { WatchDateDialog } from './WatchDateDialog'
import { useWatchlist } from './WatchlistState'
import { api, linkOut } from './utils'

const pageSize = 20
const empty = []
const chartSource = 'https://mdblist.com/lists/snoak/imdb-top-250-movies'
const imdbChart = 'https://www.imdb.com/chart/top/'

export function ImdbChart({ open }) {
  const { locale, t } = useLanguage()
  const { savedIds, watchedById, libraryLoading, libraryError, actionsDisabled } = useWatchlist()
  const [chart, setChart] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [limit, setLimit] = useState(pageSize)
  const [hideWatched, setHideWatched] = useState(false)
  const [dateEditor, setDateEditor] = useState(null)
  const films = chart?.movies || empty
  const progressAvailable = !libraryLoading && !(libraryError && actionsDisabled)
  const watchedFilter = hideWatched && progressAvailable ? watchedById : null
  const visible = useMemo(() => (watchedFilter ? films.filter(movie => !watchedFilter.has(movie.id)) : films).slice(0, limit),
    [films, watchedFilter, limit])
  const { movies, status, retry } = useLibraryRatings(visible, false, locale)
  const seen = films.filter(movie => watchedById.has(movie.id)).length
  const saved = films.filter(movie => savedIds.has(movie.id)).length
  const remaining = films.length - (watchedFilter ? seen : 0)
  const editing = dateEditor && watchedById.get(dateEditor.id)

  useEffect(() => {
    const controller = new AbortController()
    api('films/imdb-top-250', { locale, signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setChart(result)
    }).catch(error => {
      if (!controller.signal.aborted) setChart({ error: error.message })
    })
    return () => controller.abort()
  }, [locale, attempt])

  if (!chart) return <p className="lookup-loading" role="status">{t('Loading the IMDb Top 250…')}</p>
  if (chart.error) return <div className="empty-state" role="alert">
    <p>{chart.error}</p>
    <button type="button" className="button secondary" onClick={() => { setChart(null); setAttempt(value => value + 1) }}>{t('Try again')}</button>
  </div>

  return <section aria-label={t('IMDb Top 250')}>
    <div className="chart-toolbar">
      <div className="chart-sources">
        <a className="text-link" href={chartSource} {...linkOut}>{t('Rankings via MDBList')}</a>
        <a className="text-link" href={imdbChart} {...linkOut}>{t('View on IMDb')} <ArrowUpRight size={13} aria-hidden="true" /></a>
      </div>
      {progressAvailable && <div className="chart-progress">
        <span>{t('{count} of {total} watched', { count: seen, total: films.length })}</span>
        <span aria-live="polite">{t('{count} on your watchlist', { count: saved })}</span>
        <label><input type="checkbox" checked={hideWatched} onChange={event => {
          setHideWatched(event.target.checked)
          setLimit(pageSize)
        }} />{t('Hide watched')}</label>
      </div>}
    </div>
    <div className="movie-grid">
      {movies.map((movie, index) => <MovieCard key={movie.id} movie={movie} open={open} eager={index < 5}
        onWatchDateDialog={setDateEditor} />)}
    </div>
    {!remaining && <div className="empty-state"><p>{t('You’ve watched every film on this chart.')}</p></div>}
    {status === 'loading' && <p className="lookup-loading" role="status">{t('Loading film ratings…')}</p>}
    {status === 'failed' && <div className="library-ratings-status" role="status">
      {t('Couldn’t load some film ratings.')} <button type="button" className="text-link" onClick={retry}>{t('Try again')}</button>
    </div>}
    {visible.length < remaining && <button type="button" className="button secondary load-more" onClick={() => setLimit(value => value + pageSize)}>
      {t('Load more films')}
    </button>}
    {editing && <WatchDateDialog key={editing.id} movie={editing} onClose={() => setDateEditor(null)} allowRemove={dateEditor.allowRemove} />}
  </section>
}
