import assert from 'node:assert/strict'
import test from 'node:test'

process.env.MDBLIST_API_KEY = 'mdblist-test-key'
const { liveImdbChart } = await import('../server/imdb-chart.js')

test('IMDb chart accepts a complete unique ranking, caches it, and keeps rank order', async t => {
  const ordered = Array.from({ length: 250 }, (_, index) => ({
    mediatype: 'movie', rank: (index + 1) * 1000, ids: { tmdb: index + 1, imdb: `tt${String(index + 1).padStart(7, '0')}` },
    title: `Film ${index + 1}`, poster: 'https://image.tmdb.org/t/p/w200/poster.jpg'
  }))
  let rows = ordered.slice(1)
  const fetch = t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input)
    assert.equal(url.origin, 'https://api.mdblist.com')
    assert.equal(url.pathname, '/lists/101881/items')
    assert.equal(url.searchParams.get('append_to_response'), 'poster')
    assert.equal(url.searchParams.get('limit'), '250')
    return Response.json({ movies: rows })
  })

  await assert.rejects(liveImdbChart(), /incomplete/)
  rows = [...ordered.slice(1), ordered[1]]
  await assert.rejects(liveImdbChart(), /incomplete/)
  rows = ordered.toReversed()
  const chart = await liveImdbChart()
  assert.equal(chart.movies.length, 250)
  assert.deepEqual(chart.movies.map(({ id, chartRank }) => [id, chartRank]), ordered.map(({ ids }, index) => [ids.tmdb, index + 1]))
  assert.equal(chart.movies[0].poster, ordered[0].poster)
  assert.equal(chart.movies[0].imdbId, ordered[0].ids.imdb)
  assert.strictEqual(await liveImdbChart(), chart)
  assert.equal(fetch.mock.callCount(), 3)
})
