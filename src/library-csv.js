import Papa from 'papaparse'
import { filmIdsFromUrl, importLookup } from '../shared/library-import.js'
import { isStarRating, parseCalendarDate } from './utils.js'

export const maxCsvSize = 2 * 1024 * 1024
const maxRows = 5000
const headerKey = name => name.trim().toLowerCase().replace(/[^a-z0-9]/g, '')

function readRows(text) {
  const options = { delimiter: ',', skipEmptyLines: 'greedy' }
  const csv = Papa.parse(text, options)
  if (csv.errors.length && text.includes('\\"')) return Papa.parse(text, { ...options, escapeChar: '\\' })
  return csv
}

export function parseLibraryCsv(text) {
  const { data, errors } = readRows(text.replace(/^\uFEFF/, ''))
  if (errors.length) throw new Error('Check the CSV for unclosed quotation marks or malformed rows.')
  const [header, ...rows] = data
  const headers = new Map(header?.map((name, index) => [headerKey(name), index]))
  if (!['title', 'name', 'tmdbid', 'imdbid', 'url', 'letterboxduri', 'uri'].some(name => headers.has(name))) {
    throw new Error('Add a Title, Name, TMDB ID, IMDb ID, or URL column to the CSV.')
  }
  if (!rows.length) throw new Error('This CSV has no film entries.')
  if (rows.length > maxRows) throw new Error('A CSV can contain up to 5,000 entries.')

  return rows.map((row, index) => {
    const get = (...names) => names.map(name => row[headers.get(name)]?.trim()).find(Boolean) || ''
    const title = get('title', 'name')
    const url = get('url', 'letterboxduri', 'uri')
    const urlIds = filmIdsFromUrl(url)
    const fields = importLookup({
      title, year: get('year', 'releaseyear'), tmdbId: get('tmdbid') || urlIds.tmdbId,
      imdbId: get('imdbid') || urlIds.imdbId, directors: get('directors', 'director').split(',')
    })
    const watchedDate = get('watcheddate', 'watchedat', 'datewatched', 'viewingdate')
    const addedDate = get('date', 'addedat', 'dateadded', 'savedat', 'loggedat')
    const rating5 = get('rating', 'rating5')
    const rating10 = get('rating10')
    const index5 = headers.has('rating') ? headers.get('rating') : headers.get('rating5') ?? -1
    const useTen = rating10 && (!rating5 || headers.get('rating10') > index5)
    const score = useTen ? Number(rating10) / 2 : Number(rating5)
    const type = headerKey(get('type', 'mediatype'))
    return {
      id: index + 1, title, fields,
      unsupported: Boolean(type && !['movie', 'film', 'short', 'documentary', 'tvmovie'].includes(type)),
      watchedOn: parseCalendarDate(watchedDate) ? watchedDate : undefined,
      addedAt: parseCalendarDate(addedDate.slice(0, 10)) ? addedDate : undefined,
      starRating: isStarRating(score) ? score : undefined,
      invalidDate: Boolean(watchedDate && !parseCalendarDate(watchedDate)),
      invalidRating: Boolean((rating5 || rating10) && !isStarRating(score))
    }
  })
}

export function importedFilms(rows, list, existing, now = new Date().toISOString()) {
  const films = new Map()
  for (const [index, row] of rows.entries()) {
    if (!row.movie || row.skipped || existing.has(row.movie.id)) continue
    const { movie, watchedOn, starRating } = row
    const previous = films.get(movie.id)
    const timestamp = typeof row.addedAt === 'string' && Number.isFinite(Date.parse(row.addedAt))
      ? new Date(row.addedAt).toISOString() : new Date(Date.parse(now) - index).toISOString()
    if (list === 'watchlist') {
      if (!previous) films.set(movie.id, { ...movie, savedAt: timestamp })
    } else if (!previous || (!previous.watchedOn || (watchedOn && watchedOn >= previous.watchedOn))) {
      films.set(movie.id, {
        ...movie, markedWatchedAt: timestamp, watchedOn: watchedOn || previous?.watchedOn,
        starRating: starRating ?? previous?.starRating
      })
    }
  }
  return [...films.values()]
}
