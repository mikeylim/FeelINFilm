import { useEffect, useMemo, useState } from 'react'
import { profileAvatar, profileNames, topMovieCards } from './profile-data'

const columns = 'first_name,last_name,avatar,top_movies'

export function useProfile(client, user) {
  const id = user?.id
  const [result, setResult] = useState(null)
  const [retry, setRetry] = useState(0)
  const current = result?.id === id && result?.retry === retry ? result : null

  useEffect(() => {
    if (!client || !id) {
      setResult(null)
      return
    }
    const controller = new AbortController()
    async function load() {
      try {
        const { data, error } = await client.from('user_profiles').select(columns).eq('user_id', id)
          .abortSignal(controller.signal).maybeSingle()
        if (error) throw error
        if (!controller.signal.aborted) setResult({ id, retry, data })
      } catch {
        if (!controller.signal.aborted) setResult({ id, retry, error: true })
      }
    }
    load()
    return () => controller.abort()
  }, [client, id, retry])

  const data = current?.data
  const topMovies = useMemo(() => topMovieCards(data?.top_movies), [data?.top_movies])
  const names = profileNames(data?.first_name ?? user?.user_metadata?.first_name, data?.last_name ?? user?.user_metadata?.last_name)

  async function save(fields) {
    const { data, error } = await client.from('user_profiles').upsert({ user_id: id, ...fields }, {
      onConflict: 'user_id', defaultToNull: false
    }).select(columns).single()
    if (error) throw error
    setResult(previous => previous?.id === id && previous.retry === retry ? { id, retry, data } : previous)
  }

  return {
    ...names,
    name: [names.first_name, names.last_name].filter(Boolean).join(' '),
    avatar: profileAvatar(data?.avatar),
    topMovies,
    loading: Boolean(id && !current),
    error: current?.error,
    reload: () => setRetry(count => count + 1),
    save
  }
}
