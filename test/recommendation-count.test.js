import assert from 'node:assert/strict'
import { Readable, Writable } from 'node:stream'
import test from 'node:test'
import { countOnlyFollowUp, filmChatContext, followUpPrompts, maxChatFilms, recommendationHistory } from '../shared/chat-films.js'

process.env.GEMINI_API_KEY = 'gemini-test-key'
process.env.TMDB_READ_ACCESS_TOKEN = 'tmdb-test-token'
delete process.env.MDBLIST_API_KEY
delete process.env.OMDB_API_KEY

const { liveRecommendations } = await import('../server/recommendations.js')
const { handleApi } = await import('../server/api.js')

let nextId = 1
function mockRecommendations(t, fields, runtime = () => 100, beforeDetails = () => {}) {
  const movies = Array.from({ length: 15 }, (_, index) => {
    const id = nextId++
    return { id, title: `Test film ${id}`, release_date: '1994-01-01', runtime: runtime(index), genres: [] }
  })
  const searches = []
  const systemInstructions = []
  const conversations = []
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input)
    if (url.hostname === 'generativelanguage.googleapis.com') {
      const { generationConfig, systemInstruction, contents } = JSON.parse(options.body)
      systemInstructions.push(systemInstruction.parts[0].text)
      conversations.push(contents)
      assert.equal(generationConfig.responseJsonSchema.properties.movies.maxItems, 15)
      const candidates = movies.map(({ title }) => ({ title, year: 1994, reason: 'A match.' }))
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
        text: 'These films fit your request.',
        followUps: [],
        filters: {},
        movies: candidates,
        ...(typeof fields === 'function' ? fields(candidates, conversations.length) : fields)
      }) }] } }] })
    }
    assert.equal(url.hostname, 'api.themoviedb.org')
    if (url.pathname === '/3/search/movie') {
      const title = url.searchParams.get('query')
      searches.push(title)
      return Response.json({ results: movies.filter(movie => movie.title === title) })
    }
    const movie = movies.find(movie => url.pathname === '/3/movie/' + movie.id)
    await beforeDetails(movies.indexOf(movie))
    if (movie && url.searchParams.get('language') === 'ko-KR') {
      return Response.json({ ...movie, title: `테스트 영화 ${movie.id}`, genres: [{ id: 18, name: '드라마' }] })
    }
    if (movie && url.searchParams.get('language') === 'fr-FR') {
      return Response.json({ ...movie, title: `Film d’essai ${movie.id}`, genres: [{ id: 18, name: 'Drame' }] })
    }
    return Response.json(movie)
  })
  return { movies, searches, systemInstructions, conversations }
}

const ask = text => [{ role: 'user', text }]

test('follow-up chips are ready-to-send requests even when Gemini asks the user a question', async t => {
  const { systemInstructions } = mockRecommendations(t, { followUps: [
    'Do you want to see even more traditional festive settings?',
    'Which genre would you prefer?',
    'Recommend cozy films under 90 minutes'
  ] })
  const reply = await liveRecommendations(ask('Christmas movies.'), [])
  assert.match(systemInstructions[0], /direct requests from the user/)
  assert.deepEqual(reply.followUps, ['Show me even more traditional festive settings.', 'Recommend cozy films under 90 minutes.'])
  assert.deepEqual(followUpPrompts(reply.followUps), reply.followUps)
})

test('saved suggestions use direct requests in Korean and French and skip unsupported questions', () => {
  assert.deepEqual(followUpPrompts(['다른 영화도 추천해 드릴까요?', '다른 영화도 추천해 주세요.', '어떤 장르를 좋아하세요?']), ['다른 영화도 추천해 주세요.'])
  assert.deepEqual(followUpPrompts(['Voulez-vous voir des films plus courts ?', 'Quel genre préférez-vous ?']), ['Montre-moi des films plus courts.'])
  assert.deepEqual(followUpPrompts(['Would you like more Christmas films?', 'Do you prefer comedies', null]), ['Show me more Christmas films.'])
})

for (const { prompt, fields, total } of [
  { prompt: 'I want a quick shortlist of cozy movies.', fields: { count: 3 }, total: 4 },
  { prompt: 'Recommend some thrillers.', fields: { count: 5 }, total: 5 },
  { prompt: 'Recommend cozy Christmas dramas.', fields: { count: 3 }, total: 5 },
  { prompt: '영화 다섯 편 정도 추천해줘', fields: { count: 3 }, total: 5 },
  { prompt: '영화7개만 골라주세요', fields: { count: 3 }, total: 7 },
  { prompt: 'Give me around five more films.', fields: { count: 3 }, total: 5 },
  { prompt: '5 more movies please.', fields: { count: 3 }, total: 5 },
  { prompt: 'Recommend movies like 1917.', fields: {}, total: 5 },
  { prompt: 'I want 8.5+ IMDb recommendations.', fields: { count: 5 }, total: 5 },
  { prompt: 'Make a long list of mystery films.', fields: { count: 8 }, total: 8 },
  { prompt: 'Pick one movie to watch tonight.', fields: { count: 4, requestedCount: 1 }, total: 1 },
  { prompt: 'Give me ten essential ’90s thrillers.', fields: { count: 5 }, total: 10 },
  { prompt: 'Give me 20 thrillers.', fields: { count: 6, requestedCount: 20 }, total: 10 }
]) {
  test(prompt, async t => {
    const { movies, searches } = mockRecommendations(t, fields)
    const events = []
    const reply = await liveRecommendations(ask(prompt), [], event => events.push(event))
    const expected = movies.slice(0, total).map(movie => movie.id)
    assert.deepEqual(reply.movies.map(movie => movie.id), expected)
    assert.deepEqual(events.findLast(event => event.type === 'cards').result.movies.map(movie => movie.id), expected)
    assert.equal(searches.length, total < 4 ? total + 5 : Math.min(15, total + 8))
  })
}

test('Korean follow-up uses five verified picks even when Gemini suggests three and five candidates are excluded', async t => {
  const { movies, conversations, systemInstructions } = mockRecommendations(t, {
    count: 3, requestedCount: 3, text: '영화 5선을 골라보았습니다.'
  })
  const messages = [...ask('따뜻한 크리스마스 영화 추천해줘'), { role: 'assistant', text: '추천 영화입니다.' }, ...ask('5개 정도 추천해주세요')]
  const reply = await liveRecommendations(messages, [movies[0]], undefined, undefined, {
    locale: 'ko', watchedIds: movies.slice(1, 5).map(movie => movie.id)
  })
  assert.match(systemInstructions[0], /display target is 5/)
  assert.equal(conversations.length, 1)
  assert.deepEqual(reply.movies.map(movie => movie.id), movies.slice(5, 10).map(movie => movie.id))
})

test('a count-only follow-up preserves either genre without requiring both or accepting unrelated films', async t => {
  const { movies } = mockRecommendations(t, { filters: { requiredGenres: ['Comedy', 'Drama'] } })
  movies.forEach((movie, index) => {
    movie.genres = [{ id: [28, 35, 18][index % 3] }]
  })
  const prompt = '5개 정도 추천해주세요'
  assert.equal(countOnlyFollowUp(prompt), true)
  assert.equal(countOnlyFollowUp('5개 중 어떤 영화가 가장 재미있어?'), false)
  const messages = [...ask('코미디나 드라마 추천해줘'), { role: 'assistant', text: '추천 영화입니다.' }, ...ask(prompt)]
  const reply = await liveRecommendations(messages, [])
  assert.deepEqual(reply.criteria, { anyGenres: ['Comedy', 'Drama'] })
  assert.deepEqual(reply.movies.map(movie => movie.id), [1, 2, 4, 5, 7].map(index => movies[index].id))
})

test('animated holiday follow-up fills five slots even if Gemini picks two and popular films are unavailable', async t => {
  const { movies, conversations } = mockRecommendations(t, (picks, turn) => ({
    count: 2, requestedCount: 2,
    movies: turn === 1 ? picks.slice(0, 2) : picks,
    filters: turn === 1 ? { requiredGenres: ['Animation'] } : {}
  }))
  movies.forEach((movie, index) => { movie.genres = [{ id: index === 2 ? 18 : 16 }] })
  const messages = [...ask('Christmas Eve films'), { role: 'assistant', text: 'My picks.' }, ...ask('Show me animated holiday movies')]
  const reply = await liveRecommendations(messages, [movies[3]], undefined, undefined, {
    watchedIds: movies.slice(4, 10).map(movie => movie.id)
  })
  assert.equal(conversations.length, 2)
  const refill = conversations[1].at(-1).parts.at(-1).text
  assert.match(refill, /13 fresh candidates/)
  assert.match(refill, /Animation/)
  assert.deepEqual(reply.movies.map(movie => movie.id), [0, 1, 10, 11, 12].map(index => movies[index].id))
})

test('a broad prompt gets five verified choices from the first batch despite eight exclusions', async t => {
  const { movies, conversations } = mockRecommendations(t, { count: 2 })
  const reply = await liveRecommendations(ask('Recommend a variety of animated films.'), [], undefined, undefined, {
    watchedIds: movies.slice(0, 8).map(movie => movie.id)
  })
  assert.equal(conversations.length, 1)
  assert.deepEqual(reply.movies.map(movie => movie.id), movies.slice(8, 13).map(movie => movie.id))
})

test('a short batch gets fresh replacements under the original constraints without repeating picks', async t => {
  const { movies, conversations } = mockRecommendations(t, (picks, turn) => turn === 1
    ? { movies: picks.slice(0, 3), filters: { maxRuntime: 90 } }
    : { movies: [picks[0], ...picks.slice(3)], filters: {} }, index => index === 3 ? 120 : 89)
  const events = []
  const reply = await liveRecommendations(ask('Recommend five films.'), [], event => events.push(event), undefined, { watchedIds: [movies[4].id] })
  assert.equal(conversations.length, 2)
  assert.match(conversations[1].at(-1).parts.at(-1).text, /"maxRuntime":90/)
  assert.deepEqual(reply.movies.map(movie => movie.id), [0, 1, 2, 5, 6].map(index => movies[index].id))
  assert.deepEqual(events.findLast(event => event.type === 'cards').result.movies.map(movie => movie.id), reply.movies.map(movie => movie.id))
})

test('a failed replacement request retains the verified picks and reports the actual count', async t => {
  const { conversations } = mockRecommendations(t, (picks, turn) => turn === 1
    ? { text: '영화 5선을 골라보았습니다.', movies: picks.slice(0, 2) }
    : { movies: null })
  const events = []
  const reply = await liveRecommendations(ask('5개 정도 추천해주세요'), [], event => events.push(event), undefined, { locale: 'ko' })
  assert.equal(conversations.length, 2)
  assert.equal(reply.movies.length, 2)
  assert.match(reply.text, /5편 중.*2편/)
  assert.ok(events.filter(event => event.type === 'cards').every(event => !event.result.text.includes('5선')))
})

test('ready picks stream ahead of slow matches while keeping the final ranking', { timeout: 2000 }, async t => {
  const firstMatch = Promise.withResolvers()
  const unusedMatch = Promise.withResolvers()
  const firstCards = Promise.withResolvers()
  t.after(() => { firstMatch.resolve(); unusedMatch.resolve() })
  const { movies } = mockRecommendations(t, {}, undefined, index => {
    if (index === 0) return firstMatch.promise
    if (index === 3) return unusedMatch.promise
  })
  const reply = liveRecommendations(ask('Give me two thrillers.'), [], event => {
    if (event.type === 'cards') firstCards.resolve(event.result.movies)
  })
  assert.deepEqual((await Promise.race([firstCards.promise, reply.then(() => [])])).map(movie => movie.id), [movies[1].id])
  firstMatch.resolve()
  assert.deepEqual((await reply).movies.map(movie => movie.id), movies.slice(0, 2).map(movie => movie.id))
})

test('score verification can trigger one refill without allowing low scores to fill the gaps', async t => {
  const { movies, conversations } = mockRecommendations(t, (picks, turn) => ({
    movies: turn === 1 ? picks.slice(0, 5) : picks.slice(5),
    filters: { minReviewScore: 8 }
  }))
  movies.forEach((movie, index) => {
    movie.vote_count = 200
    movie.vote_average = index % 2 ? 6 : 9
  })
  const reply = await liveRecommendations(ask('Recommend five well-reviewed films.'), [])
  assert.equal(conversations.length, 2)
  assert.deepEqual(reply.movies.map(movie => movie.id), [0, 2, 4, 6, 8].map(index => movies[index].id))
})

test('a rating minimum prevents unverified cards from streaming', async t => {
  mockRecommendations(t, { filters: { minIMDb: 8.5 } })
  const events = []
  const reply = await liveRecommendations(ask('Recommend films with an IMDb rating of at least 8.5.'), [], event => events.push(event))
  assert.ok(events.some(event => event.stage === 'ratings'))
  assert.equal(events.some(event => event.type === 'cards'), false)
  assert.deepEqual(reply.movies, [])
})

test('site locale controls Gemini’s language and Korean metadata keeps canonical filters working', async t => {
  const { movies, systemInstructions } = mockRecommendations(t, {
    count: 6, requestedCount: 90, filters: { requiredGenres: ['Drama'] }
  }, index => [89, 90, 84, 105][index] || 110)
  const frenchHistory = [{ role: 'assistant', text: 'Voici quelques films.' }]
  await liveRecommendations([...ask('Recommend Dune-like films.'), ...frenchHistory, ...ask('Give me more films.')], [], undefined, undefined, { lockFilters: true })
  assert.match(systemInstructions[0], /site language is English/)
  const reply = await liveRecommendations(ask('90분 미만 드라마 영화 2편만 추천해 줘.'), [], undefined, undefined, { locale: 'ko' })
  assert.match(systemInstructions[1], /site language is Korean/)
  assert.equal(reply.locale, 'ko')
  assert.equal(reply.criteria.maxRuntime, 89)
  assert.deepEqual(reply.movies.map(movie => movie.id), [movies[0].id, movies[2].id])
  assert.deepEqual(reply.movies[0].titles, { en: movies[0].title, ko: `테스트 영화 ${movies[0].id}` })
})

test('French requests use French output and metadata while verifying count and runtime', async t => {
  const { movies, systemInstructions } = mockRecommendations(t, {
    count: 6, requestedCount: 90, filters: { requiredGenres: ['Drama'] }
  }, index => [89, 90, 84, 105][index] || 110)
  const reply = await liveRecommendations(ask('Propose-moi deux films de moins de 90 minutes.'), [], undefined, undefined, { locale: 'fr-CA' })
  assert.match(systemInstructions[0], /site language is French/)
  assert.equal(reply.locale, 'fr')
  assert.equal(reply.criteria.maxRuntime, 89)
  assert.deepEqual(reply.movies.map(movie => movie.id), [movies[0].id, movies[2].id])
  assert.deepEqual(reply.movies[0].titles, { en: movies[0].title, fr: `Film d’essai ${movies[0].id}` })
})

test('a shortlist keeps a stated runtime even when Gemini confuses the number with a count', async t => {
  const { movies, searches } = mockRecommendations(t, { count: 6, requestedCount: 90 }, index => index < 4 ? 89 : 90)
  const reply = await liveRecommendations(ask('I need a quick shortlist of cozy movies under 90 minutes.'), [])
  assert.equal(reply.criteria.maxRuntime, 89)
  assert.deepEqual(reply.movies.map(movie => movie.id), movies.slice(0, 4).map(movie => movie.id))
  assert.equal(searches.length, 12)
})

test('More picks retains the runtime filter and excludes suggested and watched films', async t => {
  const { movies } = mockRecommendations(t, { count: 5, filters: { maxRuntime: 180 } }, index => index < 4 ? 85 : 110)
  const reply = await liveRecommendations(ask('Give me more recommendations with the same criteria.'), [movies[0]], undefined, undefined, {
    filters: { maxRuntime: 90 },
    lockFilters: true,
    watchedIds: [movies[1].id]
  })
  assert.deepEqual(reply.criteria, { maxRuntime: 90 })
  assert.deepEqual(reply.movies.map(movie => movie.id), [movies[2].id, movies[3].id])
})

async function requestChat(body) {
  const request = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
    method: 'POST', url: '/api/chat', headers: { 'content-type': 'application/json' }, socket: { remoteAddress: '127.0.0.1' }
  })
  const chunks = []
  const response = new Writable({ write(chunk, _, done) { chunks.push(chunk); done() } })
  response.writeHead = status => assert.equal(status, 200)

  await handleApi(request, response)
  return JSON.parse(Buffer.concat(chunks))
}

test('the screenshot calculation gets one local answer, then only a reminder in that chat', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('No provider call expected'))
  const messages = ask('what is (10 - sqrt(25))^2')
  const first = await requestChat({ messages, criteria: { maxRuntime: 100 } })
  assert.match(first.text, /^The answer is 25\. FeelINFilm/)
  assert.deepEqual(first.movies, [])
  assert.deepEqual(first.followUps, [])
  assert.deepEqual(first.criteria, { maxRuntime: 100 })
  const chat = [...ask('Cozy films'), { role: 'assistant', text: 'Here are my picks.' },
    ...messages, { ...first, role: 'assistant' }, ...ask('2 + 2')]
  const { filmHistory, alreadyRedirected } = filmChatContext(chat)
  assert.equal(alreadyRedirected, true)
  assert.deepEqual(filmHistory, [chat[0], chat[1], chat.at(-1)])
  const next = await requestChat({ messages: filmHistory, alreadyRedirected })
  assert.equal(next.text, first.text.slice('The answer is 25. '.length))
  assert.equal(fetch.mock.callCount(), 0)
})

test('unrelated prose gets a single short answer with no cards or unrelated suggestions', async t => {
  const { conversations, searches } = mockRecommendations(t, {
    offTopic: true, text: 'Paris is the capital of France. Here is more information.', followUps: ['Show me Paris.']
  })
  const messages = ask('What is the capital of France?')
  const first = await liveRecommendations(messages, [])
  assert.match(first.text, /^Paris is the capital of France\. FeelINFilm/)
  assert.deepEqual(first.followUps, [])
  const second = await liveRecommendations(messages, [], undefined, undefined, { alreadyRedirected: true })
  assert.match(second.text, /^FeelINFilm/)
  assert.equal(conversations.length, 2)
  assert.deepEqual(searches, [])
})

test('a year, a film title, and a short refinement stay in scope', async t => {
  const { conversations } = mockRecommendations(t, { text: 'Let’s explore.', movies: [], offTopic: false })
  for (const prompt of ['1917', '8 1/2', '5 more please', 'Which film is under 90 minutes?']) {
    await liveRecommendations(ask(prompt), [])
  }
  assert.equal(conversations.length, 4)
})

test('local reminders respect the selected language', async () => {
  for (const [locale, pattern] of [['ko', /정답은 25/], ['fr', /Le résultat est 25/]]) {
    const reply = await liveRecommendations(ask('5 * 5'), [], undefined, undefined, { locale })
    assert.match(reply.text, pattern)
  }
})

test('a suggested Christmas refinement rejects a repeated batch and refills with fresh movies', async t => {
  const { movies, conversations } = mockRecommendations(t, (picks, turn) => ({
    movies: turn === 1 ? picks.slice(0, 2) : picks
  }))
  const prior = movies.slice(0, 5)
  prior[0].title = 'The Noel Diary'
  prior[1].title = 'Green Book'
  const messages = [
    { role: 'user', text: 'Cozy movies for Christmas Eve like The Holdovers' },
    { role: 'assistant', text: 'Here are some films.', movies: prior },
    { role: 'user', text: 'Would you like to focus on movies with a more traditional Christmas setting?' }
  ]
  const reply = await requestChat({ messages, ...recommendationHistory(messages) })
  assert.equal(conversations.length, 2)
  for (const turn of conversations) {
    const parts = turn.at(-1).parts.map(part => part.text).join(' ')
    assert.match(parts, /Exclude.*The Noel Diary.*Green Book/)
  }
  assert.deepEqual(reply.movies.map(movie => movie.id), movies.slice(5, 10).map(movie => movie.id))
})

test('a restored long chat keeps older IDs out of streamed picks without sending all titles to Gemini', async t => {
  const { movies, conversations } = mockRecommendations(t, {})
  const prior = [movies[0], ...Array.from({ length: 75 }, (_, i) => ({ id: 100000 + i, title: 'Previous ' + i }))]
  const messages = [
    { role: 'assistant', movies: prior },
    { role: 'user', text: 'Suggest films like this instead.', films: [movies[1]] }
  ]
  const { exclude, earlierIds } = recommendationHistory(messages)
  assert.equal(exclude.length, 75)
  assert.deepEqual(earlierIds, [movies[0].id])
  const events = []
  const reply = await liveRecommendations(messages, exclude, event => events.push(event), undefined, { earlierIds })
  assert.ok(events.some(event => event.type === 'cards'))
  for (const event of events.filter(event => event.type === 'cards')) {
    assert.ok(event.result.movies.every(movie => movie.id !== movies[0].id))
  }
  assert.equal(reply.movies.length, 5)
  assert.ok(!JSON.stringify(conversations[0]).includes('"' + movies[0].title + '"'))
  assert.deepEqual(recommendationHistory(ask('A new conversation')), { exclude: [], earlierIds: [] })
})

test('chat attaches exact titles to their user messages and accepts a text-only comparison', async t => {
  const text = 'The 1957 version is shorter at 96 minutes.'
  const { conversations, searches } = mockRecommendations(t, { text, movies: [] })
  const first = { id: 389, title: '12 Angry Men', year: 1957, runtime: 96 }
  const second = { id: 12219, title: '12 Angry Men', year: 1997, runtime: 117 }
  const previous = { id: 680, title: 'Pulp Fiction', year: 1994, runtime: 154 }
  const reply = await requestChat({
    messages: [
      { role: 'user', text: 'How long is this one?', films: [previous] },
      { role: 'assistant', text: 'It runs 154 minutes.', films: [previous] },
      { role: 'user', text: 'Which of these is shorter?', films: [
        { id: -1, title: 'Invalid film' }, { ...first, personalRating: 5 }, first, second,
        ...Array.from({ length: maxChatFilms }, (_, i) => ({ id: 9000 + i, title: `Other film ${i}` }))
      ] }
    ],
    criteria: { oscarWinner: true }, watched: { ids: [first.id], recentTitles: [first.title] }
  })
  const [history, model, latest] = conversations[0]
  const selected = part => JSON.parse(part.text.slice(part.text.indexOf('): ') + 3))
  assert.deepEqual(selected(history.parts[1]), [previous])
  assert.deepEqual(model.parts, [{ text: 'It runs 154 minutes.' }])
  const references = selected(latest.parts[1])
  assert.equal(references.length, maxChatFilms)
  assert.deepEqual(references.slice(0, 2), [first, second])
  assert.deepEqual(reply.movies, [])
  assert.deepEqual(reply.criteria, { oscarWinner: true })
  assert.equal(reply.text, text)
  assert.deepEqual(searches, [])
})

test('recommendations based on attached films still verify matches and apply watched exclusions', async t => {
  const { movies, conversations } = mockRecommendations(t, { count: 3 })
  const films = [{ id: 27205, title: 'Inception', year: 2010 }]
  const reply = await liveRecommendations([{ role: 'user', text: 'Find more movies like this.', films }], [], undefined, undefined, {
    watchedIds: [movies[0].id]
  })
  assert.match(conversations[0][0].parts[1].text, /"id":27205,"title":"Inception","year":2010/)
  assert.deepEqual(reply.movies.map(movie => movie.id), movies.slice(1, 6).map(movie => movie.id))
})
