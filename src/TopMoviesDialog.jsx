import React, { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Search, X } from 'lucide-react'
import { useLanguage } from './Language'
import { Modal } from './Modal'
import { Poster } from './Movies'
import { topMovieCards, topMovieLimit } from './profile-data'
import { api, movieTitle, movieYear } from './utils'

function FilmInfo({ movie, locale }) {
  return <><Poster movie={movie} /><span className="profile-edit-film-name">
    <strong>{movieTitle(movie, locale)}</strong> <small>{movieYear(movie)}</small>
  </span></>
}

export function TopMoviesDialog({ movies, save, onClose }) {
  const { locale, t } = useLanguage()
  const [picks, setPicks] = useState(movies)
  const [draft, setDraft] = useState('')
  const [results, setResults] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const query = draft.trim()
  const full = picks.length >= topMovieLimit

  useEffect(() => {
    if (!query || full) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      const params = new URLSearchParams({ query, view: 'summary' })
      try {
        const { movies } = await api(`films?${params}`, { locale, signal: controller.signal })
        if (!controller.signal.aborted) setResults({ query, locale, movies: topMovieCards(movies, movies.length) })
      } catch {
        if (!controller.signal.aborted) setResults({ query, locale, error: true })
      }
    }, 300)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, locale, full])

  const result = results?.query === query && results?.locale === locale ? results : null
  const selected = new Set(picks.map(movie => movie.id))
  const choices = (result?.movies || []).filter(movie => !selected.has(movie.id))

  function move(index, direction) {
    setPicks(current => {
      const next = [...current]
      const [movie] = next.splice(index, 1)
      next.splice(index + direction, 0, movie)
      return next
    })
  }

  async function commit() {
    setSaving(true)
    setError(false)
    try {
      await save({ top_movies: topMovieCards(picks) })
      onClose()
    } catch {
      setError(true)
      setSaving(false)
    }
  }

  return <Modal title={t('Edit top 10')} onClose={onClose} className="profile-dialog" closeDisabled={saving}>
    <div className="profile-top-editor">
      {!full && <div>
        <label className="profile-film-search">
          <Search size={18} aria-hidden="true" />
          <input aria-label={t('Find a film to add')} type="search" value={draft} maxLength={120}
            placeholder={t('Search a movie title…')} disabled={saving} onChange={event => {
              setDraft(event.target.value)
              setResults(null)
            }} />
        </label>
        {query && <div className="profile-search-results" aria-live="polite">
          {!result ? <p>{t('Looking up films…')}</p> : result.error ? <p>{t('Film search couldn’t be completed. Try another search.')}</p> :
            choices.length ? <ul>{choices.map(movie => <li key={movie.id}>
              <button type="button" disabled={saving} aria-label={t('Add {title} ({year})', {
                title: movieTitle(movie, locale), year: movieYear(movie) || '—'
              })} onClick={() => {
                setPicks(current => topMovieCards([...current, movie]))
                setResults(null)
                setDraft('')
              }}>
                <FilmInfo movie={movie} locale={locale} /><Plus size={17} aria-hidden="true" />
              </button>
            </li>)}</ul> : <p>{t(result.movies.length ? 'These films are already in your top 10.' : 'No films found')}</p>}
        </div>}
      </div>}
      <div className="profile-order-header">
        <h3>{t('Your picks')}</h3><span>{t('{count} of {max}', { count: picks.length, max: topMovieLimit })}</span>
      </div>
      {picks.length > 0 && <ol className="profile-order">
        {picks.map((movie, index) => {
          const title = movieTitle(movie, locale)
          return <li key={movie.id}>
            <span className="profile-order-number" aria-hidden="true">{index + 1}</span>
            <FilmInfo movie={movie} locale={locale} />
            <div className="profile-order-actions">
              <button type="button" className="icon-button" title={t('Move {title} up', { title })}
                aria-label={t('Move {title} up', { title })} disabled={saving || index === 0} onClick={() => move(index, -1)}><ArrowUp size={16} /></button>
              <button type="button" className="icon-button" title={t('Move {title} down', { title })}
                aria-label={t('Move {title} down', { title })} disabled={saving || index === picks.length - 1} onClick={() => move(index, 1)}><ArrowDown size={16} /></button>
              <button type="button" className="icon-button" title={t('Remove {title}', { title })}
                aria-label={t('Remove {title}', { title })} disabled={saving}
                onClick={() => setPicks(current => current.filter(pick => pick.id !== movie.id))}><X size={16} /></button>
            </div>
          </li>
        })}
      </ol>}
      {error && <p className="account-error" role="alert">{t('Your top movies couldn’t be saved. Try again.')}</p>}
      <div className="profile-edit-footer"><button type="button" className="button primary" disabled={saving}
        onClick={commit}>{t(saving ? 'Please wait…' : 'Save top 10')}</button></div>
    </div>
  </Modal>
}
