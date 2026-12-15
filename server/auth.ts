// Demo sign-in, not security: the browser says who it is in X-User-Id and the server believes any real user id.
// What it guarantees is isolation between the demo personas: every route reads and writes only that AE's rows.
import { createMiddleware } from 'hono/factory'
import type { Context } from 'hono'
import { get, userById, type User } from './db.ts'

export class NotFound extends Error {}

export const userMw = createMiddleware<{ Variables: { user: User } }>(async (c, next) => {
  const u = userById(Number(c.req.header('x-user-id')))
  if (!u) return c.json({ error: 'Choose who you are' }, 401)
  c.set('user', u)
  await next()
})

/** A proposal id from the URL, only if it belongs to the current user. Anyone else's is "not found", so ids do not leak. */
export const own = (c: Context<{ Variables: { user: User } }>, s: string | number) => {
  const n = Number(s)
  if (!Number.isInteger(n) || !get('SELECT id FROM proposals WHERE id = ? AND user_id = ?', n, c.get('user').id)) throw new NotFound()
  return n
}
