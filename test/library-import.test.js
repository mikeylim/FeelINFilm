import assert from 'node:assert/strict'
import test from 'node:test'
import { importLookup } from '../shared/library-import.js'
import { importedFilms, parseLibraryCsv } from '../src/library-csv.js'

process.env.TMDB_READ_ACCESS_TOKEN = 'tmdb-test-token'
process.env.MDBLIST_API_KEY = 'mdblist-test-key'
delete process.env.OMDB_API_KEY
const { liveLibraryRatings, matchImportFilms } = await import('../server/providers.js')

test('WatchaPedia titles, viewing dates, and half stars parse without using WatchaPedia IDs as TMDB IDs', () => {
  const [movie, show] = parseLibraryCsv('\uFEFFID,URL,Title,Type,Year,Directors,WatchedAt,Rating,Review,Spoiler\r\n' +
    '12345,https://pedia.watcha.com/en/contents/m74dzye,"Paris, Texas",MOVIE,1984,Wim Wenders,2026-11-20,4.5,"A quoted ""review""\r\nwith a second line",false\r\n' +
    'm112233,,Twin Peaks,TV,1990,,,5,,\r\n')
  assert.deepEqual(movie.fields, { title: 'Paris, Texas', year: 1984, tmdbId: undefined, imdbId: undefined, directors: ['Wim Wenders'] })
  assert.equal(movie.watchedOn, '2026-11-20')
  assert.equal(movie.starRating, 4.5)
  assert.equal(movie.unsupported, false)
  assert.equal(show.unsupported, true)
  assert.ok(!Object.hasOwn(movie, 'review'))
})

test('Letterboxd-style exports read both rating scales, name aliases, and trusted movie URLs', () => {
  const [first, second] = parseLibraryCsv('Name,Year,Letterboxd URI,Date,Watched Date,Rating,Rating10\n' +
    'Arrival,2016,https://www.imdb.com/title/tt2543164/,2026-12-01,2026-11-20,3,9\n' +
    'Parasite,2019,https://www.themoviedb.org/movie/496243-parasite,,2026-02-31,not a rating,\n')
  assert.equal(first.fields.imdbId, 'tt2543164')
  assert.equal(first.starRating, 4.5)
  assert.equal(first.addedAt, '2026-12-01')
  assert.equal(first.watchedOn, '2026-11-20')
  assert.equal(second.fields.tmdbId, 496243)
  assert.equal(second.watchedOn, undefined)
  assert.equal(second.starRating, undefined)
  assert.ok(second.invalidDate)
  assert.ok(second.invalidRating)
  assert.throws(() => parseLibraryCsv('Title,Year\n"Unclosed quote,2020'), /quotation/)
  assert.throws(() => parseLibraryCsv('Rating,Year\n5,2020'), /column/)
})

test('imports write unique approved films, keep the latest viewing date, and skip existing entries', () => {
  const rows = [
    { movie: { id: 8, title: 'New' }, watchedOn: '2024-01-01', starRating: 3 },
    { movie: { id: 8, title: 'New' }, watchedOn: '2026-01-01', starRating: 4.5 },
    { movie: { id: 9, title: 'Existing' }, watchedOn: '2025-01-01', starRating: 5 },
    { movie: { id: 10, title: 'Excluded' }, skipped: true },
    { movie: null },
    { movie: { id: 11, title: 'Another' } }
  ]
  const films = importedFilms(rows, 'watched', new Set([9]), '2026-12-04T00:00:00.000Z')
  assert.deepEqual(films.map(film => film.id), [8, 11])
  assert.equal(films[0].watchedOn, '2026-01-01')
  assert.equal(films[0].starRating, 4.5)
  assert.ok(films[0].markedWatchedAt > films[1].markedWatchedAt)
  assert.ok(!Object.hasOwn(importedFilms(rows, 'watchlist', new Set())[0], 'starRating'))
})

test('bulk matching checks IDs and release years, leaves remakes for review, and preserves retryable rows', async t => {
  const arrival = { id: 329865, title: 'Arrival', release_date: '2016-11-11', runtime: 116 }
  const first = { id: 101, title: 'The Station', release_date: '1988-01-01' }
  const second = { id: 102, title: 'The Station', release_date: '2021-06-01' }
  const requests = []
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input)
    assert.equal(url.hostname, 'api.themoviedb.org')
    if (url.pathname === '/3/movie/329865') return Response.json(arrival)
    if (url.pathname === '/3/find/tt2543164') return Response.json({ movie_results: [arrival] })
    const title = url.searchParams.get('query')
    const year = url.searchParams.get('year')
    requests.push([title, year])
    if (title === 'Temporary failure') return Response.json({}, { status: 503 })
    return Response.json({ results: [first, second].filter(movie => !year || movie.release_date.startsWith(year)), total_pages: 1 })
  })
  const candidates = [
    { tmdbId: 329865, title: 'Title may be translated' }, { imdbId: 'tt2543164' },
    { title: 'The Station', year: 2021 }, { title: 'The Station', year: 2022 },
    { title: 'The Station' }, { title: 'Temporary failure' }
  ].map(importLookup)
  const { results } = await matchImportFilms(candidates, new AbortController().signal)
  assert.deepEqual(results.map(item => item.movie?.id), [329865, 329865, 102, 102, undefined, undefined])
  assert.equal(results[3].adjacentYearMatch, true)
  assert.deepEqual(results[3].choices, [])
  assert.equal(results[4].choices.length, 2)
  assert.equal(results[5].retry, true)
  assert.ok(requests.some(([title, year]) => title === 'The Station' && year === '2022'))
})

test('one-year matching uses title and director evidence instead of the search result order', async t => {
  const film = (id, title, year, extra) => ({ id, title, release_date: `${year}-01-01`, ...extra })
  const nearby = film(601, 'Northbound', 2020, { credits: { crew: [{ job: 'Director', name: 'Mina Park' }] } })
  const catalog = {
    Northbound: [film(602, 'Northbound Express', 2019), nearby, film(603, 'Northbound', 2021)],
    'Shared Road': [film(604, 'Shared Road', 2018), film(605, 'Shared Road', 2020)],
    'Different Title': [film(606, 'Different Title: The Return', 2020)],
    'More results': [film(607, 'More results', 2020)],
    'Festival Alias': [film(608, 'Catalog Title', 2018, { alternative_titles: { titles: [{ title: 'Festival Alias' }] } })]
  }
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input)
    if (url.pathname === '/3/search/movie') {
      const title = url.searchParams.get('query')
      const year = url.searchParams.get('year')
      const results = catalog[title].filter(movie => !year || movie.release_date.startsWith(year))
      return Response.json({ results, total_pages: title === 'More results' && !year ? 2 : 1 })
    }
    return Response.json(Object.values(catalog).flat().find(movie => url.pathname === `/3/movie/${movie.id}`))
  })
  const input = [
    { title: 'Northbound', year: 2019 }, { title: 'Shared Road', year: 2019 },
    { title: 'Different Title', year: 2019 }, { title: 'More results', year: 2019 },
    { title: 'Northbound', year: 2019, directors: ['Someone Else'] },
    { title: 'Northbound', year: 2019, directors: ['Mina Park'] },
    { title: 'Festival Alias', year: 2019 }
  ].map(importLookup)
  const { results } = await matchImportFilms(input, new AbortController().signal)
  assert.deepEqual(results.map(result => result.movie?.id), [601, undefined, undefined, undefined, undefined, 601, 608])
  assert.deepEqual(results.map(result => Boolean(result.adjacentYearMatch)), [true, false, false, false, false, false, true])
  assert.deepEqual(results[1].choices.map(movie => movie.id), [604, 605])
  assert.deepEqual(results[2].choices.map(movie => movie.id), [606])
})

test('matches use documented release years and aliases while preserving real same-title ambiguity', async t => {
  const film = (id, title, year, regionalYear, type = 3) => ({
    id, title, release_date: `${year}-01-01`, runtime: 110,
    release_dates: { results: [{ iso_3166_1: 'KR', release_dates: [{ type, release_date: `${regionalYear}-01-01T00:00:00Z` }] }] },
    credits: { crew: [{ job: 'Director', name: `Director ${id}` }] }
  })
  const release = film(201, 'Festival Film', 2019, 2021)
  const rebroadcast = film(202, 'Older Film', 2020, 2022, 6)
  const alternate = { ...film(203, 'Published Title', 2020, 2021), alternative_titles: { titles: [{ title: 'Festival Title' }] } }
  const first = film(204, 'Shared Name', 2019, 2019)
  const second = film(205, 'Shared Name', 2020, 2019, 1)
  const catalog = [release, rebroadcast, alternate, first, second]
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input)
    if (url.pathname === '/3/search/movie') {
      const title = url.searchParams.get('query')
      return Response.json({ results: title === 'Festival Title' ? [alternate] : catalog.filter(movie => movie.title === title), total_pages: 1 })
    }
    return Response.json(catalog.find(movie => url.pathname === `/3/movie/${movie.id}`))
  })
  const input = [
    { title: 'Festival Film', year: 2021 }, { title: 'Older Film', year: 2022 },
    { title: 'Festival Title', year: 2021 }, { title: 'Shared Name', year: 2019 },
    { title: 'Shared Name', year: 2019, directors: ['Director 205'] }
  ].map(importLookup)
  const { results } = await matchImportFilms(input, new AbortController().signal)
  assert.deepEqual(results.map(result => result.movie?.id), [201, undefined, 203, undefined, 205])
  assert.ok(results[0].releaseYearMatch)
  assert.equal(results[1].choices[0].id, 202)
  assert.equal(results[3].choices.length, 2)
})

test('library rating batches return three public score sources without fetching individual film details', async t => {
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input)
    assert.equal(url.hostname, 'api.mdblist.com')
    assert.equal(options.method, 'POST')
    const { ids } = JSON.parse(options.body)
    return Response.json(ids.map(id => ({ ids: { tmdb: id, imdb: 'tt0123456' }, ratings: [
      { source: 'imdb', value: 8.1 }, { source: 'tomatoes', value: 92 }, { source: 'letterboxd', score: 80 }
    ] })))
  })
  const reply = await liveLibraryRatings([{ id: 8001 }, { id: 8002 }], new AbortController().signal)
  assert.ok(reply.available)
  assert.deepEqual(reply.movies.map(movie => movie.id), [8001, 8002])
  assert.deepEqual(reply.movies[0].ratings, { imdb: '8.1', rt: '92%', letterboxd: '4.0' })
})
