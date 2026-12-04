import React, { createContext, useContext, useEffect, useState } from 'react'
import { accountsConfigured, connectSupabase } from './supabase'

const AccountContext = createContext(null)

export function AccountProvider({ children }) {
  const [client, setClient] = useState(null)
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(accountsConfigured)
  const [recovery, setRecovery] = useState(false)
  const [linkError, setLinkError] = useState(false)

  useEffect(() => {
    if (!accountsConfigured) return
    let cancelled = false
    let subscription
    const hash = new URLSearchParams(window.location.hash.slice(1))
    const search = new URLSearchParams(window.location.search)
    if (hash.has('error_code') || search.has('error_code')) {
      setLinkError(true)
      const clean = new URL(window.location.href)
      clean.hash = ''
      for (const field of ['error', 'error_code', 'error_description']) clean.searchParams.delete(field)
      window.history.replaceState(window.history.state, '', clean)
    }
    connectSupabase().then(supabase => {
      if (cancelled) return
      setClient(supabase)
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        setUser(session?.user || null)
        setLoading(false)
        if (event === 'PASSWORD_RECOVERY') setRecovery(true)
        if (event === 'SIGNED_OUT') setRecovery(false)
      })
      subscription = data.subscription
    }).catch(() => {
      if (!cancelled) setLoading(false)
      console.error('Could not initialize Supabase accounts.')
    })
    return () => { cancelled = true; subscription?.unsubscribe() }
  }, [])

  return <AccountContext.Provider value={{ client, user, loading, recovery, setRecovery, linkError, setLinkError, enabled: Boolean(client) }}>
    {children}
  </AccountContext.Provider>
}

export const useAccount = () => useContext(AccountContext)
