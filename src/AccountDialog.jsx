import React, { useState } from 'react'
import { useAccount } from './AccountState'
import { useLanguage } from './Language'
import { Modal } from './Modal'
import { profileNames } from './profile-data'
import { NameFields } from './ProfileIdentity'
import { useWatchlist } from './WatchlistState'

const titles = { signIn: 'Sign in', signUp: 'Create account', reset: 'Reset your password', password: 'Choose a new password', account: 'Account' }
const authErrors = {
  invalid_credentials: 'That email or password didn’t match.',
  email_not_confirmed: 'Confirm your email before signing in.',
  weak_password: 'Choose a stronger password.',
  same_password: 'Choose a password different from your current one.',
  over_email_send_rate_limit: 'Too many email requests. Try again in a few minutes.',
  over_request_rate_limit: 'Too many attempts. Try again in a few minutes.'
}

export function AccountDialog({ onClose, profileName }) {
  const { t } = useLanguage()
  const { client: supabase, user, recovery, setRecovery, linkError, setLinkError } = useAccount()
  const { libraryError, libraryCanReload, librarySaving, reload } = useWatchlist()
  const [mode, setMode] = useState('signIn')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const screen = user ? (recovery ? 'password' : 'account') : mode

  function changeScreen(next) {
    setMode(next)
    setPassword('')
    setError('')
    setNotice('')
    setLinkError(false)
  }

  async function run(work) {
    if (pending) return
    setPending(true)
    setError('')
    setNotice('')
    setLinkError(false)
    try {
      await work()
    } catch (failure) {
      setError(authErrors[failure?.code] || 'Your account request couldn’t be completed. Try again.')
    } finally {
      setPending(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    const login = { email: email.trim(), password }
    const redirect = `${window.location.origin}/`
    const names = profileNames(first, last)
    if (screen === 'signUp' && (!names.first_name || !names.last_name)) {
      setError('Enter your first and last name.')
      return
    }
    await run(async () => {
      if (screen === 'signUp') {
        const { data, error } = await supabase.auth.signUp({ ...login, options: { emailRedirectTo: redirect, data: names } })
        if (error) throw error
        if (data.session) onClose()
        else {
          changeScreen('signIn')
          setNotice('Check your email to confirm your account, then sign in.')
        }
      } else if (screen === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(login.email, { redirectTo: redirect })
        if (error) throw error
        changeScreen('signIn')
        setNotice('If an account uses that email, a password reset link is on its way.')
      } else if (screen === 'password') {
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
        setRecovery(false)
        setPassword('')
        setNotice('Password updated.')
      } else {
        const { error } = await supabase.auth.signInWithPassword(login)
        if (error) throw error
        onClose()
      }
    })
  }

  function close() {
    setRecovery(false)
    setLinkError(false)
    onClose()
  }

  return <Modal title={screen === 'account' && profileName || t(titles[screen])} onClose={close}>
    {screen === 'account' ? <div className="account-profile">
      <p className="account-email">{user.email}</p>
      <p>{t('Your saved and watched films, viewing dates, and ratings are synced to your account.')}</p>
      {libraryError && <div className="account-message" role="alert">
        <p>{t(libraryError)}</p>
        {libraryCanReload && <button type="button" className="text-link" onClick={reload}>{t('Reload library')}</button>}
      </div>}
      <button type="button" className="button secondary" disabled={pending || librarySaving} onClick={() => run(async () => {
        const { error } = await supabase.auth.signOut({ scope: 'local' })
        if (error) throw error
        onClose()
      })}>{t('Sign out')}</button>
    </div> : <>
      {screen === 'signUp' && <p>{t('Create an account to keep your film lists and ratings across devices.')}</p>}
      {screen === 'reset' && <p>{t('Enter the email you use to sign in.')}</p>}
      <form className="account-form" onSubmit={submit}>
        {screen === 'signUp' && <NameFields first={first} last={last} setFirst={setFirst} setLast={setLast} />}
        {screen !== 'password' && <label>{t('Email address')}
          <input type="email" name="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} />
        </label>}
        {screen !== 'reset' && <label>{t(screen === 'password' ? 'New password' : 'Password')}
          <input type="password" name="password" autoComplete={screen === 'signIn' ? 'current-password' : 'new-password'} required
            minLength={screen === 'signIn' ? undefined : 8} value={password} onChange={event => setPassword(event.target.value)} />
        </label>}
        <button type="submit" className="button primary" disabled={pending}>
          {t(pending ? 'Please wait…' : screen === 'reset' ? 'Send reset link' : screen === 'password' ? 'Update password' : titles[screen])}
        </button>
      </form>
      {screen !== 'password' && <div className="account-links">
        {screen === 'signIn' ? <>
          <button type="button" className="text-link" disabled={pending} onClick={() => changeScreen('signUp')}>{t('Create account')}</button>
          <button type="button" className="text-link" disabled={pending} onClick={() => changeScreen('reset')}>{t('Forgot password?')}</button>
        </> : <button type="button" className="text-link" disabled={pending} onClick={() => changeScreen('signIn')}>{t('Back to sign in')}</button>}
      </div>}
    </>}
    {(error || linkError) && <div className="account-message account-error" role="alert">{t(error || 'This account link is invalid or expired. Request a new link.')}</div>}
    {notice && <p className="account-message" role="status">{t(notice)}</p>}
  </Modal>
}
