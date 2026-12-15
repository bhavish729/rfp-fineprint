// The source viewer and the per-fact feedback that turns Daniel's corrections into labelled data.
// Addresses come from the stored chunks, so it works for either pipeline (this one or rfp-rag), whichever wrote them;
// the page itself is the original uploaded file, shown as is, never converted.
import { Hono } from 'hono'
import { z } from 'zod'
import ExcelJS from 'exceljs'
import { readFileSync, statSync } from 'node:fs'
import { all, get, run, db } from './db.ts'
import { tabular, csvRows } from './parse.ts'
import { findQuote } from '../web/quote.ts'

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
  chat: z.object({ title: z.string().max(300), detail: z.string().max(2000) }).optional(), // a chat answer, not a stored fact
}).refine((f) => f.verdict !== 'missing' || !!f.note, { message: 'Say what is missing.', path: ['note'] })

type ChunkRow = { id: number; ref: string; loc: string; text: string; file_id: number }
type FileRow = { id: number; name: string; kind: string; label: string; folder: string; path: string }
const FILE = 'SELECT id, name, kind, label, folder, path FROM files'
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
  const file = get<FileRow>(`${FILE} WHERE id = ?`, hit.file_id)!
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
    file: { id: file.id, name: file.name, label: file.label, kind: file.kind, folder: file.folder, size: size(file.path) },
    // the whole package as uploaded, folders and all, so he can see where this file sat
    package: all<FileRow>(`${FILE} WHERE proposal_id = ? ORDER BY folder, name`, pid).map((f) => ({ id: f.id, name: f.name, folder: f.folder, kind: f.kind, label: f.label })),
    mode: tabular(file.kind) ? 'table' : 'doc',
    focus: hit.ref,
    where: whereOf(hit, file),
    chunks: chunks.map(({ ref, loc, text }) => ({ ref, loc, text })),
  })
})

const size = (path: string) => {
  try {
    return statSync(path).size
  } catch {
    return null
  }
}
const TYPES: Record<string, string> = {
  pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  text: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8',
}
const fileOf = (pidS: string, fidS: string) => {
  const pid = proposal(pidS)
  return pid ? get<FileRow>(`${FILE} WHERE id = ? AND proposal_id = ?`, Number(fidS), pid) : undefined
}

/** The original uploaded file, byte for byte, for the viewer to render. */
source.get('/api/proposals/:id/files/:fid/raw', (c) => {
  const f = fileOf(c.req.param('id'), c.req.param('fid'))
  if (!f || size(f.path) === null) return c.json({ error: 'That file is not in this package any more.' }, 404)
  return c.body(readFileSync(f.path), 200, { 'content-type': TYPES[f.kind] ?? 'application/octet-stream', 'cache-control': 'private, max-age=300' })
})

/** Every sheet of an original .xlsx as cell text, with empty cells kept, so columns line up as in Excel. rows[n-1] is row n. */
source.get('/api/proposals/:id/files/:fid/grid', async (c) => {
  const f = fileOf(c.req.param('id'), c.req.param('fid'))
  if (!f || !tabular(f.kind) || size(f.path) === null) return c.json({ error: 'Not a spreadsheet in this package.' }, 404)
  if (f.kind === 'csv') return c.json([{ name: '', rows: csvRows(readFileSync(f.path)) }])
  const wb = new ExcelJS.Workbook()
  const b = readFileSync(f.path)
  await wb.xlsx.load(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
  const text = (cell: ExcelJS.Cell) => {
    try {
      return (cell.text ?? '').toString()
    } catch {
      return ''
    }
  }
  return c.json(wb.worksheets.map((ws) => {
    const rows: string[][] = []
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const cells: string[] = []
      row.eachCell({ includeEmpty: true }, (cell, col) => (cells[col - 1] = text(cell)))
      rows[n - 1] = Array.from(cells, (x) => x ?? '')
    })
    return { name: ws.name, rows: Array.from(rows, (r) => r ?? []) }
  }))
})

/**
 * Turns a citation the chat wrote ("RFP §5.1" plus the quote) into a real source. The quote is checked the way the
 * pipeline checks facts. If the location is wrong but the quote is in the package, the real location is returned.
 * Not found anywhere: no ref, ok false, and the viewer says so.
 */
source.get('/api/proposals/:id/cite', (c) => {
  const pid = proposal(c.req.param('id'))
  if (!pid) return c.json({ error: 'Not found' }, 404)
  const where = (c.req.query('where') ?? '').trim()
  const quote = (c.req.query('quote') ?? '').trim()
  const rows = all<ChunkRow & { label: string; kind: string }>(
    'SELECT c.id, c.ref, c.loc, c.text, c.file_id, f.label, f.kind FROM chunks c JOIN files f ON f.id = c.file_id WHERE c.proposal_id = ? ORDER BY c.id', pid)
  const at = (r: (typeof rows)[number]) => whereOf(r, r as unknown as FileRow)
  const has = (r: (typeof rows)[number]) => !!quote && !!findQuote(r.text, quote)
  const named = rows.filter((r) => at(r).toLowerCase() === where.toLowerCase())
  const hit = named.find(has) ?? rows.find(has)
  if (hit) return c.json({ where: at(hit), quote, ok: true, ref: hit.ref, pid })
  if (named[0]) return c.json({ where: at(named[0]), quote, ok: false, ref: named[0].ref, pid }) // right place, quote not there
  return c.json({ where: where || 'unknown source', quote, ok: false, pid })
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
  const chunk = get<ChunkRow>('SELECT id, ref, loc, text, file_id FROM chunks WHERE proposal_id = ? AND ref = ?', pid, f.ref)
  if (!fact && !(f.chat && chunk)) return c.json({ error: 'No fact in this proposal cites that source.' }, 400)
  const file = chunk && get<FileRow>(`${FILE} WHERE id = ?`, chunk.file_id)
  const snapshot = {
    kind: fact ? fact.kind : 'chat',
    fact: fact ? fact.data : f.chat,
    quote: f.quote,
    ok: fact ? srcOf(fact.data, f.ref, f.quote)?.ok !== false && !!chunk : !!chunk && !!findQuote(chunk.text, f.quote),
    where: chunk && file ? whereOf(chunk, file) : null,
    file: file?.name ?? null,
    loc: chunk?.loc ?? null,
    chunk_text: chunk?.text ?? null,
  }
  const id = Number(
    run('INSERT INTO fact_feedback (proposal_id, ref, fact_id, verdict, right_locator, note, snapshot) VALUES (?, ?, ?, ?, ?, ?, ?)',
      pid, f.ref, fact?.id ?? null, f.verdict, f.right_locator || null, f.note || null, JSON.stringify(snapshot)).lastInsertRowid,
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
