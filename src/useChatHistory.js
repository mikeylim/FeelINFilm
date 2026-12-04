import { useEffect, useRef, useState } from 'react'
import { readStorage, saveStorage } from './utils'

const fields = 'id,title,updated_at'
const pageSize = 25
const turnPageSize = 100

async function result(query) {
  const { data, error } = await query
  if (error) throw error
  return data
}

function loadChatList(client, owner, cursor, signal) {
  let query = client.from('user_chats').select(fields).eq('user_id', owner).not('title', 'is', null)
    .order('updated_at', { ascending: false }).order('id', { ascending: false }).limit(pageSize + 1).abortSignal(signal)
  if (cursor) query = query.or(`updated_at.lt.${cursor.updated_at},and(updated_at.eq.${cursor.updated_at},id.lt.${cursor.id})`)
  return result(query)
}

async function loadThread(client, owner, id, signal) {
  const thread = await result(client.from('user_chats').select(fields).eq('user_id', owner).eq('id', id)
    .not('title', 'is', null).abortSignal(signal).maybeSingle())
  if (!thread) return null
  const messages = []
  let after = 0
  for (;;) {
    const rows = await result(client.from('user_chat_turns').select('position,prompt,reply').eq('user_id', owner).eq('chat_id', id)
      .gt('position', after).order('position').limit(turnPageSize).abortSignal(signal))
    for (const { prompt, reply } of rows) {
      messages.push(prompt)
      if (reply) messages.push(reply)
    }
    if (rows.length < turnPageSize) return messages.length ? { ...thread, messages } : null
    after = rows.at(-1).position
  }
}

export function saveChatTurn(client, owner, thread, previousPrompt, reply, signal) {
  if (!owner) return true
  let query = client.rpc('save_chat_turn', {
    owner, conversation: thread.id, chat_title: thread.title,
    turn_position: Math.ceil(thread.messages.length / 2), previous_prompt: previousPrompt,
    user_message: thread.messages.at(-1), assistant_message: reply
  })
  if (signal) query = query.abortSignal(signal)
  return result(query)
}

export function deleteSavedChat(client, owner, id) {
  if (owner) return result(client.rpc('delete_chat', { owner, conversation: id }))
}

export function useChatHistory(client, owner, activeId) {
  const [threads, setThreads] = useState(() => {
    if (owner) return []
    const saved = readStorage('chats', [])
    return Array.isArray(saved) ? saved : []
  })
  const [list, setList] = useState({ loading: Boolean(owner), cursor: null, error: false })
  const [opened, setOpened] = useState(null)
  const [retryOpen, setRetryOpen] = useState(0)
  const listing = useRef(null)
  const removed = useRef(new Set())
  const active = threads.find(item => item.id === activeId)
  const needsThread = Boolean(owner && activeId && !active?.messages)

  useEffect(() => {
    if (owner) {
      loadList()
      return () => listing.current?.abort()
    }
  }, [client, owner])

  useEffect(() => {
    if (!owner) saveStorage('chats', threads)
  }, [owner, threads])

  useEffect(() => {
    if (!needsThread) return
    const abort = new AbortController()
    loadThread(client, owner, activeId, abort.signal).then(thread => {
      if (abort.signal.aborted) return
      if (thread) putThread(thread, false)
      else setOpened({ id: activeId, status: 'missing' })
    }).catch(() => {
      if (!abort.signal.aborted) setOpened({ id: activeId, status: 'error' })
    })
    return () => abort.abort()
  }, [client, owner, activeId, needsThread, retryOpen])

  async function loadList(cursor = null) {
    if (listing.current) return
    const abort = new AbortController()
    listing.current = abort
    setList({ loading: true, cursor, error: false })
    try {
      const result = await loadChatList(client, owner, cursor, abort.signal)
      if (abort.signal.aborted) return
      const rows = result.slice(0, pageSize)
      setThreads(current => {
        const byId = new Set(current.map(thread => thread.id))
        return [...current, ...rows.filter(row => !byId.has(row.id) && !removed.current.has(row.id))]
      })
      setList({ loading: false, cursor: result.length > pageSize ? rows.at(-1) : null, error: false })
    } catch {
      if (!abort.signal.aborted) setList({ loading: false, cursor, error: true })
    } finally {
      if (listing.current === abort) listing.current = null
    }
  }

  function putThread(thread, moveToTop = true) {
    setThreads(current => {
      if (removed.current.has(thread.id)) return current
      if (!moveToTop && current.some(item => item.id === thread.id)) {
        return current.map(item => item.id === thread.id ? thread : item)
      }
      if (!moveToTop && !owner) return current
      const next = [thread, ...current.filter(item => item.id !== thread.id)]
      return owner ? next : next.slice(0, 15)
    })
  }

  function forgetThread(id) {
    removed.current.add(id)
    setThreads(current => current.filter(item => item.id !== id))
  }

  function reopenThread(id) {
    setOpened(null)
    setThreads(current => current.map(item => item.id === id ? { id, title: item.title } : item))
    setRetryOpen(count => count + 1)
  }

  return {
    threads, thread: active, putThread, forgetThread, reopenThread, list, loadMore: () => loadList(list.cursor),
    isRemoved: id => removed.current.has(id),
    threadStatus: needsThread ? opened?.id === activeId ? opened.status : 'loading' : null
  }
}
