import React, { useState } from 'react'
import { UserRound } from 'lucide-react'
import { useLanguage } from './Language'
import { profileNameLimit } from './profile-data'

export function NameFields({ first, last, setFirst, setLast }) {
  const { t } = useLanguage()
  return <div className="name-fields">
    <label>{t('First name')}
      <input name="given-name" autoComplete="given-name" maxLength={profileNameLimit} required
        value={first} onChange={event => setFirst(event.target.value)} />
    </label>
    <label>{t('Last name')}
      <input name="family-name" autoComplete="family-name" maxLength={profileNameLimit} required
        value={last} onChange={event => setLast(event.target.value)} />
    </label>
  </div>
}

export function ProfileAvatar({ avatar, first, last, className = '' }) {
  const [failed, setFailed] = useState(null)
  const initials = [first, last].filter(Boolean).map(name => Array.from(name)[0]).join('').toLocaleUpperCase()
  return <span className={`profile-avatar ${className}`} aria-hidden="true">
    {avatar && avatar !== failed ? <img src={avatar} alt="" onError={() => setFailed(avatar)} /> :
      initials || <UserRound size="54%" />}
  </span>
}
