// The source viewer and the per-fact feedback that turns Daniel's corrections into labelled data.
// Built only from stored chunks, so it works for either pipeline (this one or rfp-rag), whichever wrote them.
import { Hono } from 'hono'
import { z } from 'zod'
import { all, get, run, db } from './db.ts'
import { tabular } from './parse.ts'

// Chunk refs and fact ids are rebuilt on every re-read, so each row keeps a snapshot of what Daniel was looking at.
db.exec(`CREATE TABLE IF NOT EXISTS fact_feedback (
  id INTEGER PRIMARY KEY, proposal_id INTEGER NOT NULL, ref TEXT NOT NULL, fact_id INTEGER,
  verdict TEXT NOT NULL, right_locator TEXT, note TEXT, snapshot TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`)

export const VERDICTS = ['correct', 'wrong_value', 'wrong_place', 'missing'] as const
const Feedback = z.object({
  ref: z.string().min(1).max(40),
  quote: z.string().max(4000),
  verdict: z.enum(VERDICTS),
  right_locator: z.string().trim().max(200).optional(),
  note: z.string().trim().max(2000).optional(),
}).refine((f) => f.verdict !== 'missing' || !!f.note, { message: 'Say what is missing.', path: ['note'] })

type ChunkRow = { id: number; ref: string; loc: string; text: string; file_id: number }
type FileRow = { id: number; name: string; kind: string; label: string }
const proposal = (s: string) => {
  const n = Number(s)
  return Number.isInteger(n) && get<{ id: number }>('SELECT id FROM proposals WHERE id = ?', n) ? n : null
}
const whereOf = (c: ChunkRow, f: FileRow) => (tabular(f.kind) ? `${f.label} · ${c.loc}` : `${f.label} ${c.loc}`)

export const source = new Hono()

/**
 * The original around one address. Sheets come back as the whole tab (mode "table"), Word and text as the section
 * with its neighbours, PDF and slides as that page or slide (mode "doc"). `focus` is the cited chunk's ref.
 */
source.get('/api/proposals/:id/source/:ref', (c) => {
  const pid = proposal(c.req.param('id'))
  const ref = c.req.param('ref')
  const hit = pid && get<ChunkRow>('SELECT id, ref, loc, text, file_id FROM chunks WHERE proposal_id = ? AND ref = ?', pid, ref)
  if (!hit) return c.json({ error: 'That source is not in this package any more.' }, 404)
  const file = get<FileRow>('SELECT id, name, kind, label FROM files WHERE id = ?', hit.file_id)!
  const same = all<ChunkRow>('SELECT id, ref, loc, text, file_id FROM chunks WHERE file_id = ? ORDER BY id', file.id)
  let chunks: ChunkRow[]
  if (tabular(file.kind)) {
    const cut = hit.loc.lastIndexOf(' · row ')
    const tab = cut < 0 ? null : hit.loc.slice(0, cut)
    chunks = tab === null ? same : same.filter((x) => x.loc.startsWith(tab + ' · row '))
  } else if (file.kind === 'docx' || file.kind === 'text') {
    const i = same.findIndex((x) => x.id === hit.id)
    chunks = same.slice(Math.max(0, i - 1), i + 2)
  } else chunks = [hit]
  return c.json({
    file: { name: file.name, label: file.label, kind: file.kind },
    mode: tabular(file.kind) ? 'table' : 'doc',
    focus: hit.ref,
    where: whereOf(hit, file),
    chunks: chunks.map(({ ref, loc, text }) => ({ ref, loc, text })),
  })
})

source.post('/api/proposals/:id/feedback', async (c) => {
  const pid = proposal(c.req.param('id'))
  if (!pid) return c.json({ error: 'Not found' }, 404)
  const parsed = Feedback.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'That request was not in the expected shape.' }, 400)
  const f = parsed.data
  // the source must belong to a fact of this proposal: no free-floating labels
  const fact = all<{ id: number; kind: string; data: string }>('SELECT id, kind, data FROM facts WHERE proposal_id = ? ORDER BY id', pid)
    .map((r) => ({ ...r, data: JSON.parse(r.data) }))
    .find((r) => !!srcOf(r.data, f.ref, f.quote))
  if (!fact) return c.json({ error: 'No fact in this proposal cites that source.' }, 400)
  const chunk = get<ChunkRow>('SELECT id, ref, loc, text, file_id FROM chunks WHERE proposal_id = ? AND ref = ?', pid, f.ref)
  const file = chunk && get<FileRow>('SELECT id, name, kind, label FROM files WHERE id = ?', chunk.file_id)
  const snapshot = {
    kind: fact.kind,
    fact: fact.data,
    quote: f.quote,
    ok: srcOf(fact.data, f.ref, f.quote)?.ok !== false && !!chunk,
    where: chunk && file ? whereOf(chunk, file) : null,
    file: file?.name ?? null,
    loc: chunk?.loc ?? null,
    chunk_text: chunk?.text ?? null,
  }
  const id = Number(
    run('INSERT INTO fact_feedback (proposal_id, ref, fact_id, verdict, right_locator, note, snapshot) VALUES (?, ?, ?, ?, ?, ?, ?)',
      pid, f.ref, fact.id, f.verdict, f.right_locator || null, f.note || null, JSON.stringify(snapshot)).lastInsertRowid,
  )
  return c.json({ id })
})

/**
 * Every label so far, for replay: `correct` and `wrong_value` are extraction examples (right address, judge the value);
 * `wrong_place` and `missing` are retrieval examples (the gold chunk is `right_locator` or the note). See rfp-rag/README "Feedback loop".
 */
source.get('/api/feedback/export', (c) => {
  const pid = c.req.query('proposal')
  const rows = all<{ id: number; proposal_id: number; name: string; ref: string; fact_id: number; verdict: string; right_locator: string | null; note: string | null; snapshot: string; created_at: string }>(
    `SELECT f.*, p.name FROM fact_feedback f LEFT JOIN proposals p ON p.id = f.proposal_id ${pid ? 'WHERE f.proposal_id = ?' : ''} ORDER BY f.id`,
    ...(pid ? [Number(pid)] : []),
  )
  return c.json(rows.map(({ snapshot, ...r }) => ({ ...r, use: r.verdict === 'wrong_place' || r.verdict === 'missing' ? 'retrieval' : 'extraction', ...JSON.parse(snapshot) })))
})

function srcOf(node: any, ref: string, quote: string): { ok?: boolean } | undefined {
  if (Array.isArray(node)) for (const n of node) {
    const s = srcOf(n, ref, quote)
    if (s) return s
  }
  else if (node && typeof node === 'object') {
    if (node.ref === ref && node.quote === quote) return node
    for (const v of Object.values(node)) {
      const s = srcOf(v, ref, quote)
      if (s) return s
    }
  }
}
