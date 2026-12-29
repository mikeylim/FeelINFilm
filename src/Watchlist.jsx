import { useAccount } from './AccountState'
import { useLanguage } from './Language'
import React, { lazy, Suspense, useRef, useState } from 'react'
import { Bookmark, Eye, Search, Upload, X } from 'lucide-react'
import { MovieShelf } from './Movies'
import { WatchDateDialog } from './WatchDateDialog'
import { movieTitle } from './utils'
import { useLibraryRatings } from './useLibraryRatings'
import { useWatchlist } from './WatchlistState'

const savedPath = '/watchlist'
export const watchedPath = '/watchlist?tab=watched'
const LibraryImportDialog = lazy(() => import('./LibraryImportDialog'))

export function isWatchedPath(path) {
  const [pathname, query] = path.split('?')
  return pathname === savedPath && new URLSearchParams(query).get('tab') === 'watched'
}

const searchableTitle = title => title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim()

export function Watchlist({ watched, open, onSignIn }) {
  const { locale, t } = useLanguage()
  const { user, enabled } = useAccount()
  const { movies: savedMovies, watchedMovies, watchedById, libraryLoading, libraryError, librarySaving } = useWatchlist()
  const [editingId, setEditingId] = useState(null)
  const [importOpen, setImportOpen] = useState(false)
  const [query, setQuery] = useState('')
  const input = useRef(null)
  const editing = watched && watchedById.get(editingId)
  const entryDate = watched ? { field: 'markedWatchedAt', label: 'Watched status', includeYear: true } : { field: 'savedAt', label: 'Saved' }
  const actionTime = movie => {
    const timestamp = movie[entryDate.field]
    const time = typeof timestamp === 'string' ? Date.parse(timestamp) : NaN
    return Number.isFinite(time) ? time : -Infinity
  }
  const { movies, status: ratingsStatus, retry: retryRatings } = useLibraryRatings(watched ? watchedMovies : savedMovies, librarySaving, locale)
  const single = movies.length === 1
  const countLabel = watched ? (single ? '{count} film marked as watched' : '{count} films marked as watched')
    : user ? (single ? '{count} film saved to your account' : '{count} films saved to your account')
      : (single ? '{count} film saved on this device' : '{count} films saved on this device')
  const title = searchableTitle(query)
  const matches = movies.filter(movie => !title || [movieTitle(movie, locale), ...Object.values(movie.titles || {})]
    .some(name => typeof name === 'string' && searchableTitle(name).includes(title)))
    .sort((a, b) => actionTime(b) - actionTime(a))
  function clearSearch() {
    setQuery('')
    input.current?.focus()
  }

  return <div className="content lookup-content">
    <header className="lookup-intro watchlist-intro">
      <div className="lookup-mark">{watched ? <Eye size={24} strokeWidth={1.7} aria-hidden="true" />
        : <Bookmark size={24} strokeWidth={1.7} aria-hidden="true" />}</div>
      <h1>{t(watched ? 'Watched' : 'Watchlist')}</h1>
      {movies.length > 0 && <p>{t(countLabel, { count: movies.length })}</p>}
      <div className="watchlist-tools">
        <nav className="watchlist-tabs" aria-label={t('Your film lists')}>
          <a href={watchedPath} aria-current={watched ? 'page' : undefined} onClick={event => open(event, watchedPath)}>{t('Watched')}</a>
          <a href={savedPath} aria-current={!watched ? 'page' : undefined} onClick={event => open(event, savedPath)}>{t('Watchlist tabs saved')}</a>
        </nav>
        {enabled && <button type="button" className="button secondary" onClick={() => user ? setImportOpen(true) : onSignIn()}>
          <Upload size={15} aria-hidden="true" />{t('Import CSV')}
        </button>}
      </div>
      {movies.length > 0 && <div className="lookup-form" role="search" aria-label={t(watched ? 'Watched films' : 'Watchlist')}>
        <Search size={20} strokeWidth={1.75} aria-hidden="true" />
        <input ref={input} type="search" value={query} onChange={event => setQuery(event.target.value)}
          aria-label={t(watched ? 'Search watched films' : 'Search watchlist')} placeholder={t('Filter by title…')} />
        {query && <button className="icon-button clear-search" type="button" aria-label={t('Clear search')} onClick={clearSearch}><X size={16} /></button>}
      </div>}
    </header>
    {ratingsStatus === 'loading' && <p className="library-ratings-status" role="status">{t('Loading film ratings…')}</p>}
    {ratingsStatus === 'failed' && <div className="library-ratings-status" role="status">
      {t('Couldn’t load some film ratings.')} <button type="button" className="text-link" onClick={retryRatings}>{t('Try again')}</button>
    </div>}
    <MovieShelf movies={matches} open={open}
      heading={t(watched ? 'Watched films' : 'Saved films')} defaultOrder={watched ? 'Date added' : 'Date saved'}
      entryDate={entryDate} onEditWatchDate={watched ? setEditingId : undefined}
      onWatchDateDialog={watched ? ({ id }) => setEditingId(id) : undefined} grid sortEnabled eager />
    {movies.length > 0 && !matches.length && <div className="empty-state">
      <h2>{t('No matching films')}</h2>
      <p>{t('Try a different title or clear the search to see your list.')}</p>
      <button className="button secondary" type="button" onClick={clearSearch}>{t('Clear search')}</button>
    </div>}
    {libraryLoading && <p className="lookup-loading" role="status">{t('Loading your film library…')}</p>}
    {!movies.length && !libraryLoading && !libraryError &&
      <div className="empty-state">
        <h2>{t(watched ? 'No watched films yet' : 'Your watchlist is empty')}</h2>
        <p>{t(watched ? 'Use Already watched on a movie card or detail page.' : 'Save a film from search results, recommendations, or its detail page.')}</p>
        <a className="button secondary" href="/lookup" onClick={event => open(event, '/lookup')}>{t('Explore movies')}</a>
      </div>}
    {editing && <WatchDateDialog key={editing.id} movie={editing} allowRemove onClose={() => setEditingId(null)} />}
    {user && importOpen && <Suspense fallback={null}>
      <LibraryImportDialog key={user.id} initialList={watched ? 'watched' : 'watchlist'} onClose={() => setImportOpen(false)} />
    </Suspense>}
  </div>
}
