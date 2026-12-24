import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Bookmark, CircleUserRound, Eye, Film, History, Info, Menu, Moon, Plus, Search, Sun, X } from 'lucide-react'
import { countOnlyFollowUp, normalizeChatFilms } from '../shared/chat-films.js'
import { locales } from '../shared/locale.js'
import { AccountDialog } from './AccountDialog'
import { AccountProvider, useAccount } from './AccountState'
import { LanguageProvider, useLanguage } from './Language'
import { Chat } from './Chat'
import { FilmGuideIcon } from './FilmGuideIcon'
import { Lookup } from './Lookup'
import { FilmDetail } from './FilmDetail'
import { Modal } from './Modal'
import { MovieTitle } from './Movies'
import { Profile } from './Profile'
import { ProfileAvatar } from './ProfileIdentity'
import { deleteSavedChat, saveChatTurn, useChatHistory } from './useChatHistory'
import { useProfile } from './useProfile'
import { isWatchedPath, watchedPath, Watchlist } from './Watchlist'
import { WatchlistProvider, useWatchlist } from './WatchlistState'
import { api, linkOut, morePrompt, movieTitle, movieYear, readPath, readStorage, requestRecommendations, saveStorage } from './utils'
import './styles.css'

function Sidebar({ path, open, close, expanded, newChat, history, active, pick, remove, deleting, historyNotice, theme, toggleTheme, onAbout }) {
  const { t } = useLanguage()
  const { threads, list, loadMore } = history
  const lookup = path.startsWith('/lookup')
  const watchlist = path.split('?')[0] === '/watchlist'
  const watched = isWatchedPath(path)
  const saved = watchlist && !watched
  const chat = !lookup && !watchlist && path.split('?')[0] !== '/profile'
  return <>
    {expanded && <button className="sidebar-overlay" aria-label={t('Close navigation')} onClick={close} />}
    <aside className={`sidebar${expanded ? ' sidebar-open' : ''}`} aria-label={t('Main navigation')}>
      <div className="sidebar-brand">
        <a href="/" className="brand" aria-label={t('FeelINFilm home')} onClick={event => open(event, '/')}>
          <img src="/favicon.svg" alt="" width="37" height="37" />
          <span>Feel<span className="brand-accent">IN</span>Film</span>
        </a>
        <button className="icon-button mobile-close" aria-label={t('Close navigation')} onClick={close}><X size={20} /></button>
      </div>
      <button className="new-chat" onClick={newChat}><Plus size={19} /> {t('New chat')}</button>
      <nav className="sidebar-nav">
        <a className={chat ? 'nav-item selected' : 'nav-item'} aria-current={chat ? 'page' : undefined} href="/" onClick={event => open(event, '/')}><FilmGuideIcon /> {t('AI movie chat')}</a>
        <a className={lookup ? 'nav-item selected' : 'nav-item'} aria-current={lookup ? 'page' : undefined} href="/lookup" onClick={event => open(event, '/lookup')}><Search size={18} /> {t('Movie lookup')}</a>
        <a className={watched ? 'nav-item selected' : 'nav-item'} aria-current={watched ? 'page' : undefined} href={watchedPath} onClick={event => open(event, watchedPath)}><Eye size={18} /> {t('Watched')}</a>
        <a className={saved ? 'nav-item selected' : 'nav-item'} aria-current={saved ? 'page' : undefined} href="/watchlist" onClick={event => open(event, '/watchlist')}><Bookmark size={18} /> {t('Watchlist')}</a>
      </nav>
      <section className="sidebar-history" aria-label={t('Recent chats')}>
        <h2>{t('Recent chats')}</h2>
        {threads.length ? <ul>{threads.map(thread => <li key={thread.id}>
          <button className={thread.id === active && path === '/' ? 'history-link history-active' : 'history-link'} title={thread.title} onClick={() => pick(thread.id)}><History size={15} /><span>{thread.title}</span></button>
          <button className="history-remove icon-button" title={t('Delete chat')} aria-label={t('Delete chat {title}', { title: thread.title })}
            disabled={deleting.has(thread.id)} onClick={() => remove(thread.id)}><X size={14} /></button>
        </li>)}</ul> : !list.loading && !list.error && <p className="history-empty">{t('Your chats will appear here.')}</p>}
        {list.loading && <p className="history-empty" role="status">{t('Loading chats…')}</p>}
        {list.error && <p className="history-empty" role="alert">{t('Chat history couldn’t be loaded.')}</p>}
        {historyNotice && <p className="history-empty" role="alert">{t(historyNotice)}</p>}
        {!list.loading && (list.cursor || list.error) && <button type="button" className="nav-item history-more" onClick={loadMore}>
          {t(list.error ? 'Try again' : 'More chats')}
        </button>}
      </section>
      <div className="sidebar-footer">
        <button className="nav-item theme-toggle" onClick={toggleTheme} aria-label={theme === 'dark' ? t('Switch to light mode') : t('Switch to dark mode')}>
          {theme === 'dark' ? <Moon size={17} /> : <Sun size={17} />}
          <span>{theme === 'dark' ? t('Dark mode') : t('Light mode')}</span><span className={theme === 'dark' ? 'theme-switch on' : 'theme-switch'} aria-hidden="true"><i /></span>
        </button>
        <button className="nav-item" onClick={onAbout}><Info size={17} /> {t('About & credits')}</button>
      </div>
    </aside>
  </>
}

function About({ providers, onClose }) {
  const { t } = useLanguage()
  return <Modal title={t('About FeelINFilm')} onClose={onClose}>
    <p>{t('FeelINFilm helps you find a movie by title or talk through what you feel like watching.')}</p>
    {providers && <dl className="provider-status">
      <div><dt>{t('TMDB movie lookup')}</dt><dd>{providers.tmdb ? t('Configured') : t('Credential needed')}</dd></div>
      <div><dt>{t('Gemini recommendations')}</dt><dd>{providers.gemini && providers.tmdb ? t('Configured') : t('Setup needed')}</dd></div>
      <div><dt>{t('OMDb ratings and awards')}</dt><dd>{providers.omdb ? t('Configured') : t('Optional key')}</dd></div>
      <div><dt>{t('MDBList scores')}</dt><dd>{providers.mdblist ? t('Configured') : t('Optional key')}</dd></div>
    </dl>}
    <p>{t('Guest chats and film lists stay in this browser. When you sign in, new chats, film lists, and ratings sync to your account.')}</p>
    <p>{t('Gemini receives the current conversation, films added to chat, and recent watched titles when you exclude watched films.')}</p>
    <div className="credits">
      <a href="https://www.themoviedb.org" {...linkOut}><img width="49" src="/tmdb.svg" alt="TMDB" /></a>
      <p>{t('This product uses the TMDB API but is not endorsed or certified by TMDB.')}</p>
      <p>{t('Scores and awards use {omdb} and {mdblist} where available.', { omdb: 'OMDb', mdblist: 'MDBList' })
        .split(/(OMDb|MDBList)/).map((part, index) => part === 'OMDb' || part === 'MDBList'
          ? <a key={index} className="text-link" href={part === 'OMDb' ? 'https://www.omdbapi.com/' : 'https://mdblist.com/'} {...linkOut}>{part}</a>
          : part)}</p>
    </div>
  </Modal>
}

function previouslyShown(messages) {
  const movies = messages.flatMap(message => message.movies || [])
  return [...new Map(movies.map(({ id, title }) => [id, { id, title }])).values()].slice(-75)
}

function App({ path, setPath, returnPath, setReturnPath }) {
  const { locale, setLocale, t } = useLanguage()
  const { client, user, enabled: accountsEnabled, loading: accountLoading, recovery, linkError } = useAccount()
  const profile = useProfile(client, user)
  const { refresh, excludeWatched, watchedMovies, watchedById, libraryError, libraryCanReload, reload } = useWatchlist()
  const [filmTitle, setFilmTitle] = useState('')
  const [theme, setTheme] = useState(() => readStorage('theme', 'dark') === 'light' ? 'light' : 'dark')
  const activeKey = user ? `active.${user.id}` : 'active'
  const [activeId, setActiveId] = useState(() => {
    const id = readStorage(activeKey, '', 'sessionStorage')
    if (user) return id
    const local = readStorage('chats', [])
    const saved = Array.isArray(local) && local.find(item => item.id === id)
    const replies = saved?.messages.filter(message => message.role === 'assistant') || []
    return replies.length && replies.every(message => message.source === 'preview') ? '' : id
  })
  const [draft, setDraft] = useState('')
  const [selectedFilms, setSelectedFilms] = useState([])
  const [pending, setPending] = useState({})
  const [errors, setErrors] = useState({})
  const [syncIssues, setSyncIssues] = useState({})
  const [syncing, setSyncing] = useState({})
  const [deleting, setDeleting] = useState(new Set())
  const [historyNotice, setHistoryNotice] = useState('')
  const [providers, setProviders] = useState(null)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const focusComposer = useRef(null)
  const activeChat = useRef(activeId)
  const requests = useRef(new Map())
  const [session] = useState(() => new AbortController())
  const history = useChatHistory(client, user?.id, activeId)
  const { thread, putThread, forgetThread, reopenThread, isRemoved, threadStatus } = history

  const isLookup = path.startsWith('/lookup')
  const isWatchlist = path.split('?')[0] === '/watchlist'
  const isProfile = path.split('?')[0] === '/profile'
  const watchedTab = isWatchedPath(path)
  const filmId = path.match(/^\/movie\/(\d+)(?:\?|$)/)?.[1]
  const lookupParams = isLookup ? new URL(path, window.location.origin).searchParams : null
  const lookupQuery = lookupParams?.get('q') || ''
  const lookupImdb = lookupParams?.get('tab') === 'imdb'
  const showImdb = lookupImdb && !lookupQuery

  useEffect(() => () => {
    session.abort()
    for (const request of requests.current.values()) request.abort()
  }, [session])

  useEffect(() => {
    const pop = () => {
      setFilmTitle('')
      setPath(readPath())
      setReturnPath(window.history.state?.from || '/lookup')
      setExpanded(false)
      window.scrollTo(0, 0)
    }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [setPath, setReturnPath])

  useEffect(() => {
    const abort = new AbortController()
    api('home', { signal: abort.signal }).then(data => setProviders(data.providers)).catch(() => {})
    return () => abort.abort()
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#101713' : '#f8faf5')
    saveStorage('theme', theme)
  }, [theme])

  useEffect(() => { saveStorage(activeKey, activeId, 'sessionStorage') }, [activeKey, activeId])
  useEffect(() => { activeChat.current = activeId }, [activeId])
  useEffect(() => {
    if (recovery || linkError) setAccountOpen(true)
  }, [recovery, linkError])

  useEffect(() => {
    const title = filmTitle || (isLookup ? t('Movie lookup') : watchedTab ? t('Watched') : isWatchlist ? t('Watchlist') : isProfile ? t('My profile') : '')
    document.title = title ? `${title} · FeelINFilm` : `FeelINFilm · ${t('Find your next film')}`
  }, [isLookup, isWatchlist, isProfile, watchedTab, filmTitle, t])

  useEffect(() => {
    if (!expanded) return
    const dismiss = event => { if (event.key === 'Escape') setExpanded(false) }
    window.addEventListener('keydown', dismiss)
    return () => window.removeEventListener('keydown', dismiss)
  }, [expanded])

  function navigate(next) {
    setExpanded(false)
    if (path === next) return
    const nextIsFilm = /^\/movie\/\d+/.test(next)
    const from = nextIsFilm ? (filmId ? returnPath : path) : undefined
    window.history.pushState(from ? { from } : null, '', next)
    if (from) setReturnPath(from)
    setFilmTitle('')
    setPath(next)
    window.scrollTo(0, 0)
  }

  function open(event, next) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    navigate(next)
  }

  function pickChat(id) {
    setActiveId(id)
    setDraft('')
    setSelectedFilms([])
    navigate('/')
    window.scrollTo(0, 0)
  }

  function newChat() {
    pickChat('')
    requestAnimationFrame(() => focusComposer.current?.())
  }

  async function removeChat(id) {
    if (deleting.has(id)) return
    setHistoryNotice('')
    setDeleting(items => new Set([...items, id]))
    try {
      await deleteSavedChat(client, user?.id, id)
      requests.current.get(id)?.abort()
      requests.current.delete(id)
      forgetThread(id)
      setPending(({ [id]: _, ...remaining }) => remaining)
      setErrors(({ [id]: _, ...remaining }) => remaining)
      setSyncIssues(({ [id]: _, ...remaining }) => remaining)
      setActiveId(current => current === id ? '' : current)
      if (activeChat.current === id) {
        setDraft('')
        setSelectedFilms([])
      }
    } catch {
      setHistoryNotice('The chat couldn’t be deleted. Try again.')
    } finally {
      setDeleting(items => new Set([...items].filter(value => value !== id)))
    }
  }

  function toggleChatFilm(movie) {
    setSelectedFilms(films => films.some(film => film.id === movie.id)
      ? films.filter(film => film.id !== movie.id)
      : normalizeChatFilms([...films, {
        id: movie.id, title: movieTitle(movie, locale), year: Number(movieYear(movie)), runtime: movie.runtime
      }]))
  }

  async function persistTurn(chat, previousPrompt, reply, retrySave) {
    if (!user) return true
    const id = chat.id
    setSyncing(values => ({ ...values, [id]: true }))
    setSyncIssues(values => ({ ...values, [id]: null }))
    try {
      const saved = await saveChatTurn(client, user.id, chat, previousPrompt, reply, session.signal)
      if (session.signal.aborted || isRemoved(id)) return false
      if (!saved) {
        reopenThread(id)
        if (!reply && activeChat.current === id) {
          const prompt = chat.messages.at(-1)
          setDraft(current => current || prompt.text)
          setSelectedFilms(current => current.length ? current : prompt.films || [])
        }
        setErrors(values => ({ ...values, [id]: { message: t('This chat changed in another session. The latest version was loaded.'), retry: false } }))
      }
      return saved
    } catch {
      if (!session.signal.aborted && !isRemoved(id)) {
        setSyncIssues(values => ({
          ...values, [id]: { message: reply ? 'Your reply couldn’t be saved to your account.' : 'Your message couldn’t be saved to your account.', retry: retrySave }
        }))
      }
      return false
    } finally {
      if (!session.signal.aborted) setSyncing(values => ({ ...values, [id]: false }))
    }
  }

  function persistReply(chat, previousPrompt, reply) {
    return persistTurn(chat, previousPrompt, reply, () => persistReply(chat, previousPrompt, reply))
  }

  async function sendTurn(chat, excluded, previousPrompt) {
    const { id, messages } = chat
    if (requests.current.has(id)) return
    const controller = new AbortController()
    const replyId = crypto.randomUUID()
    requests.current.set(id, controller)
    const alive = () => !session.signal.aborted && requests.current.get(id) === controller
    setPending(values => ({ ...values, [id]: { stage: user ? 'saving' : 'gemini' } }))
    setErrors(values => ({ ...values, [id]: null }))
    const liveHistory = messages.filter(message => message.source !== 'preview')
    const criteria = liveHistory.findLast(message => message.role === 'assistant')?.criteria
    const turns = liveHistory.slice(-12)
    if (turns[0] !== liveHistory[0]) turns.unshift(liveHistory[0])
    const context = turns.map(message => ({
      role: message.role,
      films: message.films,
      text: message.role === 'assistant' && message.movies?.length ?
        `${message.text}\nFilms recommended: ${message.movies.map(movie => `${movie.title} (${movieYear(movie) || 'year unknown'})`).join(', ')}`.slice(0, 1600) : message.text
    }))
    const watched = excludeWatched && watchedMovies.length ? {
      ids: [...watchedById.keys()],
      recentTitles: watchedMovies.toSorted((a, b) => (Date.parse(b.markedWatchedAt) || 0) - (Date.parse(a.markedWatchedAt) || 0)).slice(0, 30).map(movie => {
        const title = movie.title.slice(0, 160)
        const year = movieYear(movie)
        return year ? `${title} (${year})` : title
      })
    } : undefined
    const storeReply = async result => {
      if (!alive()) return
      const reply = { ...result, id: replyId, role: 'assistant' }
      refresh(result.movies || [])
      putThread({ ...chat, messages: [...messages, reply] }, false)
      setPending(values => ({ ...values, [id]: { stage: 'savingReply' } }))
      await persistReply(chat, previousPrompt, reply)
    }
    let partial
    try {
      if (!(await persistTurn(chat, previousPrompt, null, () => sendTurn(chat, excluded, previousPrompt))) || !alive()) return
      controller.signal.throwIfAborted()
      setPending(values => ({ ...values, [id]: { stage: 'gemini' } }))
      const result = await requestRecommendations({
        messages: context, exclude: excluded, watched, criteria, lockCriteria: Boolean(criteria && messages.at(-1).display)
      }, controller.signal, event => {
        if (!alive()) return
        if (event.type === 'stage') setPending(values => ({ ...values, [id]: { ...values[id], stage: event.stage } }))
        if (event.type === 'cards') {
          partial = event.result
          const reply = { ...event.result, id: replyId, role: 'assistant' }
          setPending(values => ({ ...values, [id]: { ...values[id], reply } }))
        }
      }, locale)
      await storeReply(result)
    } catch (error) {
      if (!alive()) return
      if (partial) await storeReply(partial)
      else setErrors(values => ({ ...values, [id]: { message: controller.signal.aborted ? t('Reply stopped.') : error.message, excluded } }))
    } finally {
      if (alive()) {
        requests.current.delete(id)
        setPending(values => {
          const next = { ...values }
          delete next[id]
          return next
        })
      }
    }
  }

  function submit(text, { fresh = false, more = false } = {}) {
    const prompt = text.trim().slice(0, 1600)
    const current = fresh ? undefined : thread
    if (!prompt || accountLoading || (!fresh && threadStatus) ||
      (current && (requests.current.has(current.id) || syncIssues[current.id] || syncing[current.id] || deleting.has(current.id)))) return
    const id = current?.id || crypto.randomUUID()
    const previous = current?.messages || []
    const previousPrompt = previous.findLast(message => message.role === 'user')?.id || null
    // A new prompt replaces the unanswered turn in the same position.
    const completed = previous.at(-1)?.role === 'user' ? previous.slice(0, -1) : previous
    const films = !fresh && selectedFilms.length ? selectedFilms : undefined
    const messages = [...completed, { id: crypto.randomUUID(), role: 'user', text: prompt, films, display: more ? 'Show me more picks' : undefined }]
    const nextThread = { id, title: current?.title || prompt, messages }
    const exclude = more || (!films && countOnlyFollowUp(prompt)) ? previouslyShown(completed) : []
    putThread(nextThread)
    setActiveId(id)
    setDraft('')
    setSelectedFilms([])
    navigate('/')
    sendTurn(nextThread, exclude, previousPrompt)
  }

  const label = filmId ? filmTitle || t('Film details') : isLookup ? t('Movie lookup') : watchedTab ? t('Watched') :
    isWatchlist ? t('Watchlist') : isProfile ? t('My profile') : t('AI movie chat')
  const showAccount = accountsEnabled && (accountOpen || recovery || linkError)
  const live = providers?.gemini && providers?.tmdb
  const interrupted = !pending[activeId] && thread?.messages?.at(-1)?.role === 'user'
  const syncIssue = syncIssues[activeId]
  const chatError = syncIssue ? t(syncIssue.message) : errors[activeId]?.message ||
    (interrupted && !syncing[activeId] ? t('The last reply was interrupted.') : '')
  const retry = () => {
    if (!thread || syncing[activeId] || deleting.has(activeId)) return
    if (syncIssue) return syncIssue.retry()
    const excluded = errors[activeId]?.excluded ||
      (thread.messages.at(-1)?.display || countOnlyFollowUp(thread.messages.at(-1).text) ? previouslyShown(thread.messages) : [])
    sendTurn(thread, excluded, thread.messages.at(-3)?.id || null)
  }
  return <div className="app-shell">
    <Sidebar path={filmId ? returnPath : path} open={open} close={() => setExpanded(false)} expanded={expanded} newChat={newChat}
      history={accountLoading ? { threads: [], list: { loading: true } } : history}
      active={activeId} pick={pickChat} remove={removeChat} deleting={deleting} historyNotice={historyNotice} theme={theme}
      toggleTheme={() => setTheme(value => value === 'dark' ? 'light' : 'dark')} onAbout={() => { setExpanded(false); setAboutOpen(true) }} />
    <div className="main-panel">
      <header className="topbar">
        <div className="topbar-title">
          <button className="icon-button mobile-menu" aria-label={t('Open navigation')} aria-expanded={expanded} onClick={() => setExpanded(true)}><Menu size={21} /></button>
          {filmId ? <Film size={17} /> : isLookup ? <Search size={17} /> : watchedTab ? <Eye size={17} /> :
            isWatchlist ? <Bookmark size={17} /> : isProfile ? <CircleUserRound size={17} /> : <FilmGuideIcon size={17} />}
          {filmId ? <MovieTitle>{label}</MovieTitle> : <span>{label}</span>}
        </div>
        <div className="topbar-actions">
          <select className="language-select" aria-label={t('Site language')} value={locale} onChange={event => {
            setLocale(event.target.value)
            setFilmTitle('')
          }}>
            {Object.entries(locales).map(([code, { label }]) => <option key={code} value={code} lang={code}>{label}</option>)}
          </select>
          {providers && !isWatchlist && !isProfile && <button className="connection-badge" onClick={() => setAboutOpen(true)}>
            {(showImdb ? providers.mdblist : (isLookup || filmId) ? providers.tmdb : live) && <i aria-hidden="true" />}
            {showImdb ? providers.mdblist ? 'MDBList' : t('Setup needed') :
              (isLookup || filmId) ? providers.tmdb ? 'TMDB' : t('Setup needed') : live ? 'Gemini' : t('Setup needed')}
          </button>}
          {user ? <a className="account-trigger profile-trigger" href="/profile" aria-current={isProfile ? 'page' : undefined}
            aria-label={profile.name ? t('Open profile for {name}', { name: profile.name }) : t('My profile')}
            onClick={event => open(event, '/profile')}>
            <ProfileAvatar avatar={profile.avatar} first={profile.first_name} last={profile.last_name} />
            <span className="account-trigger-label">{profile.name || t('My profile')}</span>
          </a> : accountsEnabled && <button type="button" className="account-trigger" aria-label={t('Sign in')}
            disabled={accountLoading} onClick={() => setAccountOpen(true)}>
            <CircleUserRound size={18} aria-hidden="true" /> <span className="account-trigger-label">{t('Sign in')}</span>
          </button>}
        </div>
      </header>
      <main id="main-content">
        {libraryError && !showAccount && <div className="library-alert" role="alert">
          <p>{t(libraryError)}</p>
          {libraryCanReload && <button type="button" className="text-link" onClick={reload}>{t('Reload library')}</button>}
        </div>}
        {filmId ? <FilmDetail key={`${filmId}:${locale}`} id={filmId} back={returnPath} setTitle={setFilmTitle} open={open}
          onSimilar={movie => submit(t('I’m looking for films like {title}{year}. What should I watch?', {
            title: movieTitle(movie, locale), year: movieYear(movie) ? ` (${movieYear(movie)})` : ''
          }), { fresh: true })} /> :
          isLookup ? <Lookup key={`${lookupImdb}:${lookupQuery}:${locale}`} query={lookupQuery} browseImdb={lookupImdb} onSearch={query => {
            const params = new URLSearchParams()
            if (lookupImdb) params.set('tab', 'imdb')
            if (query) params.set('q', query)
            navigate(params.size ? `/lookup?${params}` : '/lookup')
          }} open={open} /> :
            isWatchlist ? <Watchlist key={watchedTab ? 'watched' : 'saved'} watched={watchedTab} open={open} onSignIn={() => setAccountOpen(true)} /> :
            isProfile ? <Profile key={user?.id || 'guest'} profile={profile} open={open} onSignIn={() => setAccountOpen(true)} onSignOut={() => navigate('/')} /> :
            accountLoading || threadStatus === 'loading' ? <div className="lookup-loading" role="status">{t('Loading chats…')}</div> :
            threadStatus ? <div className="content chat-content"><div className="empty-state" role="alert">
              <p>{t(threadStatus === 'missing' ? 'This chat is no longer available.' : 'This chat couldn’t be loaded.')}</p>
              <button type="button" className="button secondary" onClick={threadStatus === 'missing' ? newChat : () => reopenThread(activeId)}>
                {t(threadStatus === 'missing' ? 'New chat' : 'Try again')}
              </button>
            </div></div> :
            <Chat thread={thread} pending={pending[activeId]} draft={draft} setDraft={setDraft} submit={submit}
              selectedFilms={selectedFilms} toggleChatFilm={toggleChatFilm}
              retry={errors[activeId]?.retry === false ? undefined : retry} retryLabel={syncIssue ? 'Retry saving' : 'Try again'}
              sendDisabled={Boolean(syncIssue || syncing[activeId] || deleting.has(activeId))}
              stop={() => requests.current.get(activeId)?.abort()} error={chatError} onFocusRef={focusComposer}
              onMore={() => submit(t(morePrompt), { more: true })} open={open} />}
      </main>
    </div>
    {aboutOpen && <About providers={providers} onClose={() => setAboutOpen(false)} />}
    {showAccount && <AccountDialog profileName={profile.name} onClose={() => setAccountOpen(false)} />}
  </div>
}

function AccountScopedApp() {
  const { user } = useAccount()
  const [path, setPath] = useState(readPath)
  const [returnPath, setReturnPath] = useState(() => window.history.state?.from || '/lookup')
  return <App key={user?.id || 'guest'} path={path} setPath={setPath} returnPath={returnPath} setReturnPath={setReturnPath} />
}

createRoot(document.getElementById('root')).render(
  <LanguageProvider><AccountProvider><WatchlistProvider><AccountScopedApp /></WatchlistProvider></AccountProvider></LanguageProvider>
)
