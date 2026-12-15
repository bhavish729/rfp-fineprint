import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// a throwaway database, never data/app.db
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'source-'))
const { run, all } = await import('./db.ts')
const { source } = await import('./source.ts')
const { findQuote } = await import('../web/quote.ts')

run("INSERT INTO proposals (id, name, status) VALUES (1, 'Acme Co', 'ready')")
run("INSERT INTO files (id, proposal_id, name, path, kind, label) VALUES (1, 1, 'rfp.docx', '', 'docx', 'RFP'), (2, 1, 'b.xlsx', '', 'xlsx', 'App B')")
run(`INSERT INTO chunks (proposal_id, file_id, ref, loc, text) VALUES
  (1, 1, 'c1', '§5.0', 'Intro'), (1, 1, 'c2', '§5.1', 'Proposals are due   December 4, 2026 at 5:00 PM ET.'), (1, 1, 'c3', '§5.2', 'Email them.'),
  (1, 2, 'c4', 'Tech · row 1', 'Req # | Requirement'), (1, 2, 'c5', 'Tech · row 2', 'TS-1 | SSO via SAML'), (1, 2, 'c6', 'Other · row 1', 'x')`)
run("INSERT INTO facts (proposal_id, kind, data) VALUES (1, 'milestone', ?)", JSON.stringify({ name: 'Due', src: [{ ref: 'c2', quote: 'due December 4, 2026', ok: true }] }))

const post = (body: unknown, pid = 1) =>
  source.request(`/api/proposals/${pid}/feedback`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

test('feedback: rejects bad shapes, unknown sources and a "missing" with no note', async () => {
  const fact = { ref: 'c2', quote: 'due December 4, 2026' }
  assert.equal((await post({ ...fact, verdict: 'maybe' })).status, 400)
  assert.equal((await post({ verdict: 'correct' })).status, 400)
  assert.equal((await post({ ...fact, verdict: 'missing' })).status, 400)
  assert.equal((await post({ ...fact, verdict: 'missing', note: '   ' })).status, 400)
  assert.equal((await post({ ref: 'c3', quote: 'Email them.', verdict: 'correct' })).status, 400) // no fact cites it
  assert.equal((await post({ ...fact, verdict: 'correct' }, 99)).status, 404)
  assert.equal(all('SELECT * FROM fact_feedback').length, 0)
})

test('feedback: stores the verdict with a snapshot, and the export labels it for replay', async () => {
  const fact = { ref: 'c2', quote: 'due December 4, 2026' }
  assert.equal((await post({ ...fact, verdict: 'wrong_place', right_locator: 'Addendum §1' })).status, 200)
  assert.equal((await post({ ...fact, verdict: 'correct' })).status, 200)
  run("DELETE FROM chunks WHERE ref = 'c2'") // a re-read replaces chunks; the label must survive
  const rows = await (await source.request('/api/feedback/export?proposal=1')).json()
  assert.equal(rows.length, 2)
  assert.equal(rows[0].verdict, 'wrong_place')
  assert.equal(rows[0].use, 'retrieval')
  assert.equal(rows[0].right_locator, 'Addendum §1')
  assert.equal(rows[0].where, 'RFP §5.1')
  assert.match(rows[0].chunk_text, /December 4/)
  assert.equal(rows[0].fact.name, 'Due')
  assert.equal(rows[1].use, 'extraction')
})

test('viewer: a sheet returns its whole tab, a section its neighbours', async () => {
  const sheet = await (await source.request('/api/proposals/1/source/c5')).json()
  assert.equal(sheet.mode, 'table')
  assert.deepEqual(sheet.chunks.map((c: any) => c.ref), ['c4', 'c5'])
  const doc = await (await source.request('/api/proposals/1/source/c1')).json()
  assert.deepEqual(doc.chunks.map((c: any) => c.ref), ['c1', 'c3']) // c2 was deleted by the test above
  assert.equal((await source.request('/api/proposals/1/source/nope')).status, 404)
})

test('findQuote matches the way verify() does and maps back to raw text', () => {
  const t = 'Proposals are due   December 4, 2026 at 5:00 PM ET.'
  const [a, b] = findQuote(t, 'DUE december 4, 2026')!
  assert.equal(t.slice(a, b), 'due   December 4, 2026')
  assert.equal(findQuote('the “vendor’s” plan', '"vendor\'s"')?.join(), '4,14')
  assert.equal(findQuote(t, 'not here'), null)
})
