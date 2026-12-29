import React, { useId, useRef, useState } from 'react'
import { Star, X } from 'lucide-react'
import { locales } from '../shared/locale.js'
import { useLanguage } from './Language'
import { isStarRating, maxStarRating, starRatingStep } from './utils'
import { useWatchlist } from './WatchlistState'

const stars = Array.from({ length: maxStarRating }, (_, index) => index + 1)
const ratingFormats = Object.fromEntries(Object.keys(locales).map(locale => [locale,
  new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
]))

export function PersonalRatingEditor({ movie, rating }) {
  const { setStarRating, actionsDisabled } = useWatchlist()
  return <RatingStars rating={rating} onChange={score => setStarRating(movie, score)} disabled={actionsDisabled} />
}

export function RatingStars({ rating, onChange, disabled, optional = false }) {
  const { locale, t } = useLanguage()
  const label = t(optional ? 'Your rating (optional)' : 'Your rating')
  const name = useId()
  const choices = useRef(null)
  const [preview, setPreview] = useState(null)
  const rated = isStarRating(rating)
  const current = preview ?? (rated ? rating : 0)
  const { format } = ratingFormats[locale]

  function clear() {
    choices.current?.querySelector('input:checked')?.focus()
    setPreview(null)
    onChange(undefined)
  }

  return <div className="personal-rating-editor">
    <div className="personal-rating-label" aria-hidden="true">
      {label} <strong>{current ? format(current) : ''}</strong>
    </div>
    <div className="personal-rating-controls">
      <div className="personal-rating-stars" ref={choices} role="radiogroup" aria-label={label} onPointerLeave={() => setPreview(null)}>
        {stars.map(star => <div className="personal-rating-star" key={star}>
          <span className="personal-rating-star-icon" aria-hidden="true">
            <Star size={25} />
            {current > star - 1 && <Star size={25} fill="currentColor"
              className={`personal-rating-star-fill${current < star ? ' is-half' : ''}`} />}
          </span>
          {[star - starRatingStep, star].map(score => <label className="personal-rating-choice" key={score}
            onPointerEnter={event => { if (!disabled && event.pointerType === 'mouse') setPreview(score) }}>
            <input className="sr-only" type="radio" name={name} value={score}
              aria-label={t('{score} out of {max}', { score: format(score), max: maxStarRating })}
              checked={rating === score} disabled={disabled} onChange={() => { setPreview(null); onChange(score) }} />
          </label>)}
        </div>)}
      </div>
      {rated && <button type="button" className="icon-button personal-rating-clear" aria-label={t('Clear rating')} disabled={disabled}
        title={t('Clear rating')} onClick={clear}><X size={16} aria-hidden="true" /></button>}
    </div>
  </div>
}

export function PersonalRatingBadge({ title, rating, id }) {
  const { locale, t } = useLanguage()
  const score = ratingFormats[locale].format(rating)
  const description = t('Your rating for {title}, {score}', {
    title, score: t('{score} out of {max}', { score, max: maxStarRating })
  })
  return <span className="personal-rating-badge" title={description}>
    <Star size={14} fill="currentColor" aria-hidden="true" />
    <span aria-hidden="true">{score}</span>
    <span className="sr-only" id={id}>{description}</span>
  </span>
}
