// The demo's "who am I": the picked user id lives in localStorage and rides on every /api call as X-User-Id.
// Not authentication. It only keeps each account executive's data apart on a shared demo machine.
import { useEffect, useState } from 'react'

export type Persona = { id: number; name: string; title: string; photo_url: string; tz: string; deals: number; chat_epoch: number }
const KEY = 'rfp-brief-user'

export const userId = () => Number(localStorage.getItem(KEY)) || null
export const signIn = (id: number) => (localStorage.setItem(KEY, String(id)), (location.hash = '#/'))
export const signOut = () => (localStorage.removeItem(KEY), (location.hash = '#/signin'))

// one patch so every call (the api helpers, the PDF and file fetches, CopilotKit) carries the header
const realFetch = window.fetch.bind(window)
window.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href)
  const id = userId()
  if (!id || url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init)
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  headers.set('X-User-Id', String(id))
  return realFetch(input, { ...init, headers })
}

export const listUsers = (): Promise<Persona[]> => fetch('/api/users').then((r) => r.json())

/** The signed-in persona, or null while loading. An id the server no longer knows is signed out. */
export function useMe() {
  const [me, setMe] = useState<Persona | null>(null)
  useEffect(() => {
    listUsers().then((l) => {
      const u = l.find((p) => p.id === userId())
      u ? setMe(u) : signOut()
    }, () => {})
  }, [])
  return me
}
