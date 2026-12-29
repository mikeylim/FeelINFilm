import { useLanguage } from './Language'
import React, { useId, useState } from 'react'
import { Modal } from './Modal'
import { RatingStars } from './PersonalRating'
import { movieTitle, parseCalendarDate } from './utils'
import { useWatchlist } from './WatchlistState'

export function WatchDateDialog({ movie, onClose, allowRemove = false }) {
  const { locale, t } = useLanguage()
  const { saveViewing, toggleWatched, actionsDisabled, libraryError } = useWatchlist()
  const inputId = useId()
  const [date, setDate] = useState(() => parseCalendarDate(movie.watchedOn) ? movie.watchedOn : '')
  const [rating, setRating] = useState(movie.starRating)
  const valid = !date || Boolean(parseCalendarDate(date))

  async function save(event) {
    event.preventDefault()
    if (!valid || actionsDisabled) return
    if (await saveViewing(movie.id, date, rating)) onClose()
  }

  return <Modal title={t('Watched')} onClose={onClose} closeDisabled={actionsDisabled}>
    <p>{movieTitle(movie, locale)}</p>
    <form className="watch-date-form" onSubmit={save}>
      <div className="watch-date-heading">
        <label htmlFor={inputId}>{t('Viewing date (optional)')}</label>
        {date && <button type="button" className="text-link" disabled={actionsDisabled}
          onClick={() => setDate('')}>{t('Clear date')}</button>}
      </div>
      <input id={inputId} type="date" disabled={actionsDisabled} value={date} onChange={event => setDate(event.target.value)} />
      <RatingStars rating={rating} onChange={setRating} disabled={actionsDisabled} optional />
      <div className="watch-date-actions">
        {allowRemove && <button type="button" className="button secondary" disabled={actionsDisabled} onClick={async () => {
          if (await toggleWatched(movie)) onClose()
        }}>{t('Remove from Watched')}</button>}
        <button className="button primary" type="submit" disabled={!valid || actionsDisabled}>{t('Save')}</button>
      </div>
      {libraryError && <p className="account-message account-error" role="alert">{t(libraryError)}</p>}
    </form>
  </Modal>
}
