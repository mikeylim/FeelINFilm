import React, { useState } from 'react'
import { Bookmark, Eye, Film, LogOut, Pencil, Plus, Star } from 'lucide-react'
import { useAccount } from './AccountState'
import { useLanguage } from './Language'
import { Modal } from './Modal'
import { Poster, Ratings } from './Movies'
import { useLibraryRatings } from './useLibraryRatings'
import { NameFields, ProfileAvatar } from './ProfileIdentity'
import { prepareProfileAvatar, profileAvatarTypes, profileNames } from './profile-data'
import { TopMoviesDialog } from './TopMoviesDialog'
import { filmPath, isStarRating, movieTitle, movieYear } from './utils'
import { watchedPath } from './Watchlist'
import { useWatchlist } from './WatchlistState'

function ProfileDetailsDialog({ profile, onClose }) {
  const { t } = useLanguage()
  const [first, setFirst] = useState(profile.first_name)
  const [last, setLast] = useState(profile.last_name)
  const [avatar, setAvatar] = useState(profile.avatar)
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function choosePhoto(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setReading(true)
    setError('')
    try {
      setAvatar(await prepareProfileAvatar(file))
    } catch (failure) {
      setError(failure.message)
    } finally {
      setReading(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    const names = profileNames(first, last)
    if (!names.first_name || !names.last_name) {
      setError('Enter your first and last name.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await profile.save({ ...names, avatar })
      onClose()
    } catch {
      setError('Your profile couldn’t be saved. Try again.')
      setSaving(false)
    }
  }

  return <Modal title={t('Edit profile')} onClose={onClose} closeDisabled={saving || reading}>
    <form className="account-form" onSubmit={submit}>
      <div className="profile-photo-editor">
        <ProfileAvatar avatar={avatar} first={first.trim()} last={last.trim()} />
        <div className="profile-photo-actions">
          <label className="profile-photo-field">{t('Profile photo')}
            <input type="file" accept={profileAvatarTypes.join(',')} disabled={saving || reading} onChange={choosePhoto} />
          </label>
          {avatar && <button type="button" className="text-link" disabled={saving || reading}
            onClick={() => { setAvatar(null); setError('') }}>{t('Remove photo')}</button>}
        </div>
      </div>
      <NameFields first={first} last={last} setFirst={setFirst} setLast={setLast} />
      {error && <p className="account-error" role="alert">{t(error)}</p>}
      <div className="profile-edit-footer"><button type="submit" className="button primary" disabled={saving || reading}>
        {t(saving || reading ? 'Please wait…' : 'Save profile')}
      </button></div>
    </form>
  </Modal>
}

function LibraryStats({ open }) {
  const { locale, t } = useLanguage()
  const { movies, watchedMovies, libraryLoading, actionsDisabled, librarySaving } = useWatchlist()
  const rated = watchedMovies.filter(movie => isStarRating(movie.starRating)).length
  const format = new Intl.NumberFormat(locale)
  const unavailable = libraryLoading || (actionsDisabled && !librarySaving)
  const count = value => unavailable ? '—' : format.format(value)
  return <div className="profile-stats">
    <a href={watchedPath} onClick={event => open(event, watchedPath)}>
      <Eye size={17} aria-hidden="true" /><strong>{count(watchedMovies.length)}</strong> {t('Watched')}
    </a>
    <a href="/watchlist" onClick={event => open(event, '/watchlist')}>
      <Bookmark size={17} aria-hidden="true" /><strong>{count(movies.length)}</strong> {t('Watchlist')}
    </a>
    <span><Star size={17} aria-hidden="true" /><strong>{count(rated)}</strong> {t('Rated films')}</span>
  </div>
}

export function Profile({ profile, open, onSignIn, onSignOut }) {
  const { locale, t } = useLanguage()
  const { client, user, loading } = useAccount()
  const { librarySaving } = useWatchlist()
  const [editor, setEditor] = useState(null)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState(false)
  const { name, avatar, first_name: first, last_name: last, topMovies } = profile
  const { movies, status, retry } = useLibraryRatings(topMovies, signingOut || profile.loading, locale)

  async function signOut() {
    setSigningOut(true)
    setSignOutError(false)
    try {
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) throw error
      onSignOut()
    } catch {
      setSignOutError(true)
      setSigningOut(false)
    }
  }

  if (loading) return <div className="lookup-loading" role="status">{t('Loading your profile…')}</div>
  if (!user) return <div className="content profile-content"><div className="empty-state">
    <h1>{t('My profile')}</h1>
    <p>{t(client ? 'Sign in to manage your profile and favorite films.' : 'Accounts are unavailable right now.')}</p>
    {client && <button type="button" className="button primary" onClick={onSignIn}>{t('Sign in')}</button>}
  </div></div>

  return <div className="content profile-content">
    <section className="profile-header" aria-label={t('My profile')}>
      <ProfileAvatar avatar={avatar} first={first} last={last} className="profile-avatar-large" />
      <div className="profile-identity">
        <h1>{name || t('My profile')}</h1>
        {user.email && <p>{user.email}</p>}
      </div>
      <button type="button" className="button secondary" disabled={profile.loading || profile.error || signingOut}
        onClick={() => setEditor('details')}><Pencil size={16} aria-hidden="true" />{t('Edit profile')}</button>
    </section>
    <LibraryStats open={open} />
    <section className="profile-favorites" aria-labelledby="profile-favorites-title">
      <div className="profile-section-heading">
        <h2 id="profile-favorites-title">{t('My top 10')}</h2>
        {topMovies.length > 0 && <button type="button" className="button secondary" onClick={() => setEditor('movies')}
          disabled={signingOut}><Pencil size={16} aria-hidden="true" />{t('Edit top 10')}</button>}
      </div>
      {profile.loading ? <p className="lookup-loading" role="status">{t('Loading your profile…')}</p> :
        profile.error ? <div className="empty-state" role="alert">
          <p>{t('Your profile couldn’t be loaded.')}</p>
          <button type="button" className="button secondary" onClick={profile.reload}>{t('Try again')}</button>
        </div> : topMovies.length ? <ol className="profile-grid">
          {movies.map((movie, index) => {
            const title = movieTitle(movie, locale)
            return <li key={movie.id}>
              <a href={filmPath(movie)} onClick={event => open(event, filmPath(movie))} title={title}>
                <div className="poster-frame">
                  <Poster movie={movie} />
                  <span className="profile-rank" aria-hidden="true">{index + 1}</span>
                </div>
                <strong className="movie-title"><span className="movie-title-text">{title}</span></strong>
                <span className="profile-film-year">{movieYear(movie)}</span>
              </a>
              <Ratings movie={movie} />
            </li>
          })}
        </ol> : <div className="empty-state">
          <Film size={25} aria-hidden="true" />
          <p>{t('Pick and rank up to ten films you love.')}</p>
          <button type="button" className="button primary" disabled={signingOut} onClick={() => setEditor('movies')}>
            <Plus size={17} aria-hidden="true" />{t('Add favorite films')}
          </button>
        </div>}
      {status === 'failed' && <div className="library-ratings-status" role="status">
        {t('Couldn’t load some film ratings.')} <button type="button" className="text-link" onClick={retry}>{t('Try again')}</button>
      </div>}
    </section>
    <footer className="profile-footer">
      <button type="button" className="button secondary" disabled={signingOut || librarySaving} onClick={signOut}>
        <LogOut size={16} aria-hidden="true" />{t(signingOut ? 'Please wait…' : 'Sign out')}
      </button>
      {signOutError && <p className="account-error" role="alert">{t('Your account request couldn’t be completed. Try again.')}</p>}
    </footer>
    {editor === 'details' && <ProfileDetailsDialog profile={profile} onClose={() => setEditor(null)} />}
    {editor === 'movies' && <TopMoviesDialog movies={topMovies} save={profile.save} onClose={() => setEditor(null)} />}
  </div>
}
