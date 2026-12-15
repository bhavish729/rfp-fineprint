import './env.ts'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { basicAuth } from 'hono/basic-auth'
import { HTTPException } from 'hono/http-exception'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { CopilotRuntime, BuiltInAgent } from '@copilotkit/runtime/v2'
import { createCopilotEndpoint } from '@copilotkit/runtime/v2/hono'
import { z } from 'zod'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import { all, get, run, savePref, effective, DATA_DIR, DEAL_BLOCKS, logChat, topSuggestions, clearChat, resetUser, userById, type User } from './db.ts'
import { userMw, own, NotFound } from './auth.ts'
import { expandUploads, tabular, ACCEPTED, UPLOAD_MAX_FILES, type Upload } from './parse.ts'
import { runPipeline, proposalRow } from './pipeline.ts'
import { buildBrief } from './brief.ts'
import { dashboard } from './dashboard.ts'
import { source } from './source.ts'
import { metricsRoute } from './metrics.ts'
import { MODEL } from './extract.ts'

const app = new Hono<{ Variables: { user: User } }>()
app.onError((e, c) => {
  if (e instanceof HTTPException) return e.getResponse() // e.g. the 401 that makes the browser ask for the password
  if (e instanceof NotFound) return c.json({ error: 'Not found' }, 404)
  if (e instanceof z.ZodError) return c.json({ error: 'That request was not in the expected shape.' }, 400)
  console.error(e)
  return c.json({ error: e.message }, 500)
})

// Beyond this machine there are two deliberate choices: a shared password (APP_PASSWORD, user name "demo"),
// or OPEN_ACCESS=1 for no gate at all. Open means anyone with the address can read the briefs, upload,
// and spend the Claude key through the chat, so it is never the default.
const HOST = process.env.HOST ?? '127.0.0.1'
const PASSWORD = process.env.APP_PASSWORD
if (!PASSWORD && process.env.OPEN_ACCESS !== '1' && !['127.0.0.1', 'localhost', '::1'].includes(HOST))
  throw new Error('Refusing to listen beyond this machine: set APP_PASSWORD, or OPEN_ACCESS=1 to run with no gate.')
if (PASSWORD) app.use('*', basicAuth({ username: 'demo', password: PASSWORD, realm: 'RFP brief' }))

// Everything under /api needs a chosen user, except the sign-in screen's own two calls.
app.get('/api/users', (c) => c.json(all('SELECT id, name, title, photo_url, tz, chat_epoch FROM users ORDER BY id').map((u: any) => ({ ...u, deals: get<{ n: number }>('SELECT COUNT(*) n FROM proposals WHERE user_id = ?', u.id)!.n }))))
app.use('/api/*', (c, next) => (c.req.path === '/api/health' || c.req.path === '/api/users' ? next() : userMw(c, next)))

// ---------- uploads ----------
async function addFiles(pid: number, form: FormData) {
  const uploads: Upload[] = []
  for (const f of form.getAll('files'))
    if (f instanceof File) uploads.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })
  const { files, skipped } = expandUploads(uploads, 0, UPLOAD_MAX_FILES)
  const dir = `${DATA_DIR}/uploads/${pid}`
  mkdirSync(dir, { recursive: true })
  for (const f of files) {
    // the same file in the same folder again replaces the earlier copy (a corrected sheet, a re-sent addendum);
    // the same name in another folder is a different file
    const folder = f.folder ?? ''
    const old = get<{ id: number; path: string }>('SELECT id, path FROM files WHERE proposal_id = ? AND name = ? AND folder = ?', pid, f.name, folder)
    if (old) {
      rmSync(old.path, { force: true })
      run('DELETE FROM files WHERE id = ?', old.id)
    }
    const fid = Number(run('INSERT INTO files (proposal_id, name, path, folder) VALUES (?, ?, ?, ?)', pid, f.name, '', folder).lastInsertRowid)
    const path = `${dir}/${fid}${extname(f.name).toLowerCase()}` // the disk name is ours, never the uploader's
    writeFileSync(path, f.bytes)
    run('UPDATE files SET path = ? WHERE id = ?', path, fid)
  }
  run('UPDATE proposals SET skipped = ? WHERE id = ?', JSON.stringify(skipped), pid)
  return files.length
}

const upload = bodyLimit({ maxSize: 100 * 1024 * 1024, onError: (c) => c.json({ error: 'Upload is over 100 MB.' }, 413) })

app.post('/api/proposals', upload, async (c) => {
  const form = await c.req.formData()
  const pid = Number(run('INSERT INTO proposals (user_id, name) VALUES (?, ?)', c.get('user').id, 'New proposal').lastInsertRowid)
  if (!(await addFiles(pid, form))) {
    run('DELETE FROM proposals WHERE id = ?', pid)
    return c.json({ error: `No readable files. Upload ${ACCEPTED}.` }, 400)
  }
  void runPipeline(pid)
  return c.json({ id: pid })
})

// An addendum can arrive any time: add it and the whole brief is rebuilt.
app.post('/api/proposals/:id/files', upload, async (c) => {
  const pid = own(c, c.req.param('id'))
  if (!(await addFiles(pid, await c.req.formData()))) return c.json({ error: 'No readable files in that upload.' }, 400)
  void runPipeline(pid)
  return c.json({ id: pid })
})

app.post('/api/proposals/:id/run', (c) => {
  const pid = own(c, c.req.param('id'))
  void runPipeline(pid)
  return c.json({ id: pid })
})

// ---------- reading ----------
const summary = (p: NonNullable<ReturnType<typeof proposalRow>>) => {
  const files = get<{ n: number }>('SELECT COUNT(*) n FROM files WHERE proposal_id = ?', p.id)!.n
  const brief = p.status === 'ready' ? buildBrief(p.id) : null
  const rfp = brief?.buyer ? [brief.buyer.buying, brief.buyer.rfp_reference].filter(Boolean).join(' · ') : ''
  return { id: p.id, name: p.name, rfp, status: p.status, error: p.error, steps: JSON.parse(p.steps), skipped: JSON.parse(p.skipped), files, next: brief?.next_deadline ?? null }
}

// Home screen. `pending` = proposals still being read or failed, so an upload shows up here straight away.
app.get('/api/dashboard', (c) => {
  const u = c.get('user').id
  return c.json({
    ...dashboard(all<{ id: number; name: string }>("SELECT id, name FROM proposals WHERE status = 'ready' AND user_id = ? ORDER BY id", u).map((p) => ({ ...p, brief: buildBrief(p.id) }))),
    pending: all<{ id: number; name: string; status: string; error: string | null }>("SELECT id, name, status, error FROM proposals WHERE status != 'ready' AND user_id = ? ORDER BY id DESC", u),
  })
})

app.get('/api/proposals', (c) => c.json(all<{ id: number }>('SELECT id FROM proposals WHERE user_id = ? ORDER BY id DESC', c.get('user').id).map((r) => summary(proposalRow(r.id)!))))

app.get('/api/proposals/:id', (c) => {
  const pid = own(c, c.req.param('id'))
  const p = proposalRow(pid)!
  return c.json({ ...summary(p), brief: p.status === 'ready' ? buildBrief(pid) : null })
})

/** The package as the chat sees it: every chunk with the location a person would cite. */
app.get('/api/proposals/:id/package', (c) => {
  const pid = own(c, c.req.param('id'))
  const rows = all<{ loc: string; text: string; label: string; kind: string }>(
    'SELECT c.loc, c.text, f.label, f.kind FROM chunks c JOIN files f ON f.id = c.file_id WHERE c.proposal_id = ? ORDER BY c.id', pid)
  return c.text(rows.map((r) => `[${tabular(r.kind) ? `${r.label} · ${r.loc}` : `${r.label} ${r.loc}`}]\n${r.text}`).join('\n\n'))
})

app.delete('/api/proposals/:id', (c) => {
  const pid = own(c, c.req.param('id'))
  for (const t of ['files', 'chunks', 'facts', 'tasks', 'preferences']) run(`DELETE FROM ${t} WHERE proposal_id = ?`, pid)
  run('DELETE FROM proposals WHERE id = ?', pid)
  rmSync(`${DATA_DIR}/uploads/${pid}`, { recursive: true, force: true })
  return c.json({ ok: true })
})

app.put('/api/proposals/:id/tasks', async (c) => {
  const pid = own(c, c.req.param('id'))
  const t = z.object({ key: z.string().min(1).max(300), done: z.boolean() }).parse(await c.req.json())
  run('INSERT INTO tasks (proposal_id, key, done) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET done = excluded.done', pid, t.key, +t.done)
  return c.json({ ok: true })
})

// ---------- preferences: the learning loop ----------
const tz = z.string().refine((v) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: v })
    return true
  } catch {
    return false
  }
}, 'unknown time zone')
// Only these keys can be learned. Facts and the buyer's priority labels are not among them, so chat can never change them.
const Pref = z.discriminatedUnion('key', [
  z.object({ key: z.literal('tz_ae'), value: tz }),
  z.object({ key: z.literal('tz_client'), value: tz }),
  z.object({ key: z.literal('contact_map'), value: z.record(z.string().min(1).max(40), z.string().min(1).max(60)) }),
  z.object({ key: z.literal('deal_order'), value: z.array(z.enum(DEAL_BLOCKS)).length(3).refine((a) => new Set(a).size === 3) }),
  z.object({ key: z.literal('wording'), value: z.string().min(3).max(200) }),
  z.object({ key: z.literal('as_of'), value: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() }),
])

app.get('/api/preferences', (c) => {
  const q = Number(c.req.query('proposal')) || null
  const pid = q === null ? null : own(c, q)
  return c.json(effective(c.get('user').id, pid).map(({ id, proposal_id, key, value }) => ({ id, proposal_id, key, value })))
})

app.post('/api/preferences', async (c) => {
  const body = await c.req.json()
  const pref = Pref.parse(body)
  const pid = z.number().int().nullable().parse(body.proposal_id ?? null)
  if (pid !== null) own(c, pid)
  const origin = z.number().int().nullable().parse(body.origin ?? null) // the brief he was looking at when he said it
  if (origin !== null) own(c, origin)
  return c.json({ id: savePref(c.get('user').id, pid, pref.key, pref.value, origin) })
})

app.delete('/api/preferences/:id', (c) => {
  run('DELETE FROM preferences WHERE id = ? AND user_id = ?', Number(c.req.param('id')), c.get('user').id)
  return c.json({ ok: true })
})

// Chip learning: implicit, chips only. Nothing here can change a brief.
app.get('/api/chat-suggestions', (c) => c.json(topSuggestions(c.get('user').id, 3, Number(c.req.query('proposal')) || undefined)))
app.post('/api/chat-suggestions', async (c) => {
  const b = await c.req.json().catch(() => ({}))
  const pid = Number.isInteger(b.proposal_id) ? own(c, b.proposal_id) : null
  return c.json({ stored: logChat(c.get('user').id, pid, String(b.text ?? '')) })
})
app.delete('/api/chat-suggestions', (c) => (clearChat(c.get('user').id), c.json({ ok: true })))
// Reset the signed-in AE: learned rules, chat history, feedback and Done ticks go; deals stay.
app.post('/api/me/reset', (c) => (resetUser(c.get('user').id), c.json({ ok: true })))

app.get('/api/health', (c) => c.json({ model: MODEL, key: !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) }))

// ---------- chat ----------
const agent = new BuiltInAgent({
  model: `anthropic/${MODEL}`,
  maxSteps: 6,
  prompt: `You are the chat beside an RFP brief. The reader is an Account Executive leading the bid (their name is in the context); they read on their phone, so answer in one or two short sentences.

The brief and the full package text are in your context. Answer only from them and name the location of each fact as the context writes it (for example "RFP §5.1" or "App B · 4. Technology and Security · row 5"). If the context does not hold the answer, say so plainly.

The buyer's priority labels (such as Mandatory, High, Medium) are fixed. Quote them exactly as the sheet has them and never relabel a requirement, even if asked.

When facts are the answer, call show_cards so he sees them as cards with their sources.
When the fact is also in the brief beside the chat, call show_in_brief with its section and source so the brief scrolls to it and highlights it.
When he asks to change how the brief is arranged, who a topic is routed to, how things are worded, or which time zones are shown, call suggest_change. You cannot change the brief yourself: he approves each change in the card, so never say a change is done until the tool result says he approved it. Once he approves or declines, the card already shows the outcome: add nothing, or at most three words, and never describe wording or content of the brief you have not been shown.
When he asks for an email or message, call draft_message.`,
})
const copilot = createCopilotEndpoint({ runtime: new CopilotRuntime({ agents: { default: agent }, // the same X-User-Id the middleware above already checked, so each AE's chat is theirs alone
identifyUser: (req) => {
    const u = userById(Number(req.headers.get('x-user-id')))!
    return { id: String(u.id), name: u.name }
  } }), basePath: '/api/copilotkit' })
app.route('/', copilot)
app.route('/', source) // source viewer + fact feedback
app.route('/', metricsRoute) // System metrics page

// built front end, when present (pnpm build); in dev Vite serves it and proxies /api here
if (existsSync('dist')) {
  app.use('/*', serveStatic({ root: './dist' }))
  app.get('*', serveStatic({ path: './dist/index.html' }))
}

const port = Number(process.env.PORT ?? 8787)
// a run cut off by a restart would spin forever: say so, and let the user press "Run again"
run("UPDATE proposals SET status = 'error', error = 'The server restarted while this was being read. Press Run again.' WHERE status = 'processing'")
serve({ fetch: app.fetch, port, hostname: HOST }, () => console.log(`RFP brief server on http://${HOST}:${port} · model ${MODEL}${PASSWORD ? ' · password on' : HOST === '127.0.0.1' ? '' : ' · OPEN, no password'}`))
