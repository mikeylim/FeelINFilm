import React, { useEffect, useRef, useState } from 'react'
import { Film, Search, Upload } from 'lucide-react'
import { filmIdsFromUrl, importBatchSize, importLookup } from '../shared/library-import.js'
import { importedFilms, maxCsvSize, parseLibraryCsv } from './library-csv'
import { useLanguage } from './Language'
import { Modal } from './Modal'
import { api, movieTitle, movieYear, releaseDate, runtimeText } from './utils'
import { useWatchlist } from './WatchlistState'

const statuses = { review: 'Needs review', ready: 'Ready to import', existing: 'Already in list', skipped: 'Skipped', all: 'All entries' }
const pageSize = 25

function rowStatus(row, existing) {
  if (row.unsupported || row.skipped) return 'skipped'
  if (!row.movie) return 'review'
  return existing.has(row.movie.id) ? 'existing' : 'ready'
}

const canLookUp = ({ fields }) => Boolean(fields.title || fields.tmdbId || fields.imdbId)

async function matchBatch(fields, signal, locale) {
  const reply = await api('films/import', {
    method: 'POST', locale, signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rows: fields })
  })
  if (!Array.isArray(reply.results) || reply.results.length !== fields.length) throw new Error('Film matching was interrupted. Try again.')
  return reply.results
}

function filmLabel(movie, locale) {
  const title = movieTitle(movie, locale)
  const year = movieYear(movie)
  return year ? `${title} (${year})` : title
}

function ImportRow({ row, status, onChange, onSearch, searching, editing, onEdit }) {
  const { locale, t } = useLanguage()
  const [query, setQuery] = useState('')
  const title = row.title || row.fields.imdbId || row.fields.tmdbId || t('Untitled entry')
  const movie = row.movie
  const source = `${title}${row.fields.year ? ` (${row.fields.year})` : ''}`
  const matched = movie && filmLabel(movie, locale)
  const rated = row.starRating != null && new Intl.NumberFormat(locale, { minimumFractionDigits: 1 }).format(row.starRating)
  const facts = [rated ? `★ ${rated}` : '', row.watchedOn ? releaseDate(row.watchedOn, locale) : ''].filter(Boolean)
  const choices = row.choices || []
  const suggestion = choices.length === 1 && choices[0].id !== movie?.id ? choices[0] : null
  const preview = suggestion || movie
  const identity = preview && [preview.directors?.join(', '), runtimeText(preview.runtime, locale)].filter(Boolean).join(' · ')
  const choose = selected => onChange({ movie: selected, retry: false, releaseYearMatch: false, adjacentYearMatch: false })

  return <li className="import-row" data-status={status}>
    <div className="import-row-main">
      <div className="import-poster" aria-hidden="true">
        {preview?.poster ? <img src={preview.poster} alt="" loading="lazy" /> : <Film size={18} />}
      </div>
      <div className="import-row-text">
        <strong>{source}</strong>
        {row.unsupported && <p>{t('This entry is outside the movie catalog.')}</p>}
        {matched && matched !== source && <p>{matched}</p>}
        {suggestion && <p>{t('Suggested match · {title}', { title: filmLabel(suggestion, locale) })}</p>}
        {identity && <p>{identity}</p>}
        {row.releaseYearMatch && <p>{t('TMDB also lists a {year} release.', { year: row.fields.year })}</p>}
        {row.adjacentYearMatch && <p>{t('Auto-matched within one release year.')}</p>}
        {!row.unsupported && !movie && !suggestion && <p>{t(row.retry ? 'Film matching was interrupted. Try again.' : 'Choose a movie match.')}</p>}
        {facts.length > 0 && <p>{facts.join(' · ')}</p>}
        {row.invalidRating && <p>{t('The CSV rating could not be read.')}</p>}
        {row.invalidDate && <p>{t('The CSV viewing date could not be read.')}</p>}
      </div>
      <span className={`import-status import-status-${status}`}>{t(statuses[status])}</span>
    </div>
    {!row.unsupported && <div className="import-row-actions">
      {!row.skipped && suggestion && <button type="button" className="button secondary" disabled={searching}
        onClick={() => choose(suggestion)}>{t('Use this match')}</button>}
      {!row.skipped && choices.length > 1 && <select aria-label={t('Choose a match for {title}', { title })} className="import-match-select" disabled={searching}
        value={choices.some(item => item.id === movie?.id) ? movie.id : ''} onChange={event => {
          const chosen = choices.find(item => item.id === Number(event.target.value))
          if (chosen) choose(chosen)
        }}>
        <option value="" disabled>{t('Choose a match')}</option>
        {choices.map(item => {
          const label = filmLabel(item, locale)
          const duplicates = choices.filter(other => other.id !== item.id && filmLabel(other, locale) === label)
          const detail = duplicates.length && item.date && duplicates.every(other => item.date !== other.date)
            ? releaseDate(item.date, locale) : `TMDB ${item.id}`
          return <option key={item.id} value={item.id}>{duplicates.length ? `${label} · ${detail}` : label}</option>
        })}
      </select>}
      {!row.skipped && <button type="button" className="text-link" disabled={searching} onClick={() => {
        if (!editing) setQuery(row.title)
        onEdit(editing ? null : row.id)
      }}>{t(editing ? 'Close search' : 'Find another match')}</button>}
      {status !== 'existing' && <button type="button" className="text-link" disabled={searching} onClick={() => {
        onChange({ skipped: !row.skipped })
        onEdit(null)
      }}>{t(row.skipped ? 'Include entry' : 'Skip entry')}</button>}
    </div>}
    {editing && !row.skipped && <form className="import-search" onSubmit={event => {
      event.preventDefault()
      if (!searching && query.trim()) onSearch(query)
    }}>
      <input type="search" aria-label={t('Film title or TMDB or IMDb link')} placeholder={t('Film title or TMDB or IMDb link')} value={query}
        onChange={event => setQuery(event.target.value)} maxLength={200} required />
      <button type="submit" className="button secondary" disabled={searching || !query.trim()}><Search size={15} aria-hidden="true" />{t('Search')}</button>
    </form>}
  </li>
}

export default function LibraryImportDialog({ initialList, onClose }) {
  const { locale, t } = useLanguage()
  const { savedIds, watchedById, importFilms, actionsDisabled } = useWatchlist()
  const [list, setList] = useState(initialList)
  const [file, setFile] = useState(null)
  const [rows, setRows] = useState([])
  const [filter, setFilter] = useState('all')
  const [visible, setVisible] = useState(pageSize)
  const [editing, setEditing] = useState(null)
  const [work, setWork] = useState('')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [summary, setSummary] = useState(null)
  const lookup = useRef(null)
  const existing = list === 'watched' ? watchedById : savedIds
  const listTitle = t(list === 'watched' ? 'Watched' : 'Watchlist')
  const films = importedFilms(rows, list, existing)
  const groups = { review: [], ready: [], existing: [], skipped: [] }
  for (const row of rows) groups[rowStatus(row, existing)].push(row)
  const shown = filter === 'all' ? rows : groups[filter]
  const candidates = rows.filter(row => !row.unsupported && !row.skipped && !row.movie && canLookUp(row) && (!row.scanned || row.retry))

  useEffect(() => () => lookup.current?.abort(), [])

  function changeRow(id, patch) {
    setRows(current => current.map(row => row.id === id ? { ...row, ...patch } : row))
  }

  async function scan(input, targets) {
    const controller = new AbortController()
    lookup.current = controller
    setRows(input)
    setEditing(null)
    setWork('matching')
    setError('')
    setProgress({ done: 0, total: targets.length })
    let updated = input
    try {
      for (let start = 0; start < targets.length; start += importBatchSize) {
        const batch = targets.slice(start, start + importBatchSize)
        const results = await matchBatch(batch.map(row => row.fields), controller.signal, locale)
        controller.signal.throwIfAborted()
        const byId = new Map(batch.map((row, index) => [row.id, results[index]]))
        updated = updated.map(row => byId.has(row.id) ? { ...row, ...byId.get(row.id), scanned: true } : row)
        setRows(updated)
        setProgress({ done: start + batch.length, total: targets.length })
        if (results.every(result => result.retry)) throw new Error('Film matching was interrupted. Try again.')
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error.message)
    } finally {
      if (!controller.signal.aborted) {
        setFilter(updated.some(row => rowStatus(row, existing) === 'review') ? 'review' : 'all')
        setVisible(pageSize)
        setWork('')
      }
      lookup.current = null
    }
  }

  async function start(event) {
    event.preventDefault()
    if (!file || work) return
    setError('')
    if (file.size > maxCsvSize) {
      setError('Choose a CSV file smaller than 2 MB.')
      return
    }
    const reading = new AbortController()
    lookup.current = reading
    setWork('reading')
    try {
      const content = await file.text()
      reading.signal.throwIfAborted()
      const parsed = parseLibraryCsv(content)
      await scan(parsed, parsed.filter(row => !row.unsupported && canLookUp(row)))
    } catch (error) {
      if (!reading.signal.aborted) {
        setError(error.message)
        setWork('')
      }
    } finally {
      if (lookup.current === reading) lookup.current = null
    }
  }

  async function correct(row, query) {
    if (work) return
    const controller = new AbortController()
    lookup.current = controller
    setWork('searching')
    setError('')
    try {
      const title = query.trim()
      const ids = filmIdsFromUrl(title)
      if (/^tt\d+$/i.test(title)) ids.imdbId = title
      const fields = importLookup(Object.keys(ids).length ? ids : { title, year: row.fields.year, directors: row.fields.directors })
      const [result] = await matchBatch([fields], controller.signal, locale)
      controller.signal.throwIfAborted()
      if (result.movie) {
        changeRow(row.id, {
          movie: result.movie, choices: [], retry: false,
          releaseYearMatch: result.releaseYearMatch, adjacentYearMatch: result.adjacentYearMatch
        })
        setEditing(null)
      } else {
        changeRow(row.id, { choices: result.choices })
        if (!result.choices?.length) setError(result.retry ? 'Film matching was interrupted. Try again.' : 'No movies matched that search.')
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error.message)
    } finally {
      if (!controller.signal.aborted) setWork('')
      lookup.current = null
    }
  }

  async function save() {
    if (work || actionsDisabled || !films.length) return
    let added = 0
    setWork('saving')
    setError('')
    setProgress({ done: 0, total: films.length })
    const success = await importFilms({ [list]: films }, update => {
      added = update.added
      setProgress({ done: update.processed, total: films.length })
    })
    setWork('')
    if (success) setSummary({ added, review: groups.review.length, skipped: groups.skipped.length, existing: groups.existing.length + films.length - added })
    else setError('Couldn’t finish importing films. You can try again.')
  }

  const selectList = <label className="import-field">{t('Import into')}
    <select value={list} disabled={Boolean(work)} onChange={event => setList(event.target.value)}>
      <option value="watched">{t('Watched')}</option><option value="watchlist">{t('Watchlist')}</option>
    </select>
  </label>

  return <Modal title={t('Import films from CSV')} className="import-dialog" onClose={onClose} closeDisabled={work === 'saving' || work === 'reading'}>
    {summary ? <div className="import-summary" role="status">
      <h3>{t('Films imported ({count})', { count: summary.added })}</h3>
      <p>{listTitle} · {t('Already in list')} {summary.existing} · {t('Skipped')} {summary.skipped} · {t('Needs review')} {summary.review}</p>
      <div className="import-footer">
        {summary.review > 0 && <button type="button" className="button secondary" onClick={() => {
          setSummary(null); setFilter('review'); setVisible(pageSize)
        }}>{t('Review remaining entries')}</button>}
        <button type="button" className="button primary" onClick={onClose}>{t('Done')}</button>
      </div>
    </div> : !rows.length ? <form className="import-upload" onSubmit={start}>
      <p>{t('Upload a WatchaPedia or Letterboxd CSV to match films before adding them to your list.')}</p>
      {selectList}
      <label className="import-field">{t('CSV file')}
        <input type="file" accept=".csv,text/csv" required disabled={Boolean(work)} onChange={event => {
          setFile(event.target.files?.[0] || null); setError('')
        }} />
      </label>
      <button className="button primary" disabled={!file || Boolean(work)}><Upload size={16} aria-hidden="true" />{t('Match films')}</button>
    </form> : work === 'matching' ? <div className="import-progress" role="status">
      <p>{t('Matching films ({done} of {total})', progress)}</p>
      <progress aria-label={t('Match films')} max={Math.max(1, progress.total)} value={progress.done} />
    </div> : <>
      <div className="import-toolbar">
        {selectList}
        <label className="import-field">{t('Show entries')}
          <select value={filter} disabled={work === 'saving'} onChange={event => {
            setFilter(event.target.value); setVisible(pageSize); setEditing(null)
          }}>
            {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>
              {t(label)} ({value === 'all' ? rows.length : groups[value].length})
            </option>)}
          </select>
        </label>
      </div>
      {candidates.length > 0 && <button className="button secondary" type="button" disabled={Boolean(work)}
        onClick={() => scan(rows, candidates)}>{t('Retry film matches')}</button>}
      {shown.length ? <ol className="import-rows" aria-label={t('CSV entries')}>
        {shown.slice(0, visible).map(row => <ImportRow key={row.id} row={row} status={rowStatus(row, existing)}
          onChange={patch => changeRow(row.id, patch)} onSearch={query => correct(row, query)}
          editing={editing === row.id} onEdit={setEditing} searching={work === 'searching' || work === 'saving'} />)}
      </ol> : <p className="import-empty">{t('No entries in this view.')}</p>}
      {shown.length > visible && <button type="button" className="button secondary" onClick={() => setVisible(value => value + pageSize)}>{t('Show more entries')}</button>}
      <div className="import-footer">
        <button type="button" className="text-link import-another" disabled={Boolean(work)} onClick={() => {
          setRows([]); setFile(null); setError('')
        }}>{t('Choose another CSV')}</button>
        {work === 'saving' && <p role="status">{t('Saving films ({done} of {total})', progress)}</p>}
        <button type="button" className="button primary" disabled={actionsDisabled || Boolean(work) || !films.length} onClick={save}>
          {t('Import films ({count})', { count: films.length })}
        </button>
      </div>
    </>}
    {error && <p className="account-error import-error" role="alert">{t(error)}</p>}
  </Modal>
}
