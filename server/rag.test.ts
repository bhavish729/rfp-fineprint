import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { expandUploads } from './parse.ts'

// A scratch database, set before db.ts loads. No Claude key and no sidecar are needed: both are mocked.
process.env.DATA_DIR = mkdtempSync(`${tmpdir()}/rfp-rag-test-`)
delete process.env.RAG_URL
const { run, get } = await import('./db.ts')
const { runPipeline } = await import('./pipeline.ts')
const rag = await import('./rag.ts')

const cite = { src: [{ ref: 'c1', quote: 'x' }] }
const part = (i: number) =>
  [
    { buyer: { name: 'Big Co', rfp_reference: '', buying: 'things', ref: 'c1', quote: 'x' }, headline: [], milestones: [] },
    { scoring: [], knockout_labels: { labels: [], ref: 'c1', quote: 'x' }, stated_knockouts: [], withdrawn: [], contacts: [], contact_rule: { text: '', ref: 'c1', quote: 'x' }, also_scoring: { text: '', ref: 'c1', quote: 'x' } },
    { buying_groups: [], unusual_terms: [], watch_outs: [], team_questions: [], team_tasks: [] },
  ][i]
const empty = () => ({
  buyer: { name: 'Acme Co', rfp_reference: '', buying: '', ...cite }, headline: [], milestones: [], scoring: [],
  knockout_labels: { labels: [], ...cite }, stated_knockouts: [], withdrawn: [], contacts: [], contact_rule: { text: '', ...cite },
  also_scoring: { text: '', ...cite }, buying_groups: [], unusual_terms: [], watch_outs: [], team_questions: [], team_tasks: [],
})

function proposal(files: { name: string; bytes: Uint8Array }[]) {
  const pid = Number(run('INSERT INTO proposals (name) VALUES (?)', 'New proposal').lastInsertRowid)
  for (const f of files) {
    const fid = Number(run('INSERT INTO files (proposal_id, name, path, folder) VALUES (?, ?, ?, ?)', pid, f.name, '', '').lastInsertRowid)
    const path = `${process.env.DATA_DIR}/${fid}-${f.name}`
    writeFileSync(path, f.bytes)
    run('UPDATE files SET path = ? WHERE id = ?', path, fid)
  }
  return pid
}
const steps = (pid: number) => JSON.parse(get<{ steps: string }>('SELECT steps FROM proposals WHERE id = ?', pid)!.steps) as { result: string; state: string }[]
const status = (pid: number) => get<{ status: string; error: string | null }>('SELECT status, error FROM proposals WHERE id = ?', pid)!

// ~720k characters of ordinary paragraphs: about 180k tokens, past the 150k gate. Acme is about 13k.
const big = () => ({ name: 'Huge_RFP.txt', bytes: new TextEncoder().encode(Array.from({ length: 900 }, (_, i) => `Section ${i}. ${'The vendor shall describe its approach in detail. '.repeat(16)}`).join('\n\n')) })

function counters() {
  const c = { whole: 0, parts: [] as string[] }
  return { c, ai: { extract: async () => (c.whole++, empty() as any), extractPart: async (i: number, ctx: string) => (c.parts.push(ctx), { out: part(i), usage: { input: 0, output: 0 } }) } }
}

test('Acme stays on the standard path: one whole-package read, no sidecar needed', async () => {
  const { files } = expandUploads([{ name: 'a.zip', bytes: readFileSync(new URL('../fixtures/Acme_Co_RFP.zip', import.meta.url)) }])
  const pid = proposal(files)
  const { c, ai } = counters()
  await runPipeline(pid, ai)
  assert.equal(status(pid).status, 'ready')
  assert.equal(c.whole, 1)
  assert.equal(c.parts.length, 0)
  assert.ok(!steps(pid)[2].result.includes('retrieved'))
})

test('a large package takes the retrieval path: the sidecar picks the chunks, the whole text is never sent', async () => {
  const calls: string[] = []
  const sidecar = createServer(async (req, res) => {
    let body = ''
    for await (const b of req) body += b
    calls.push(req.url!)
    const reply = req.url === '/index_status' ? { state: 'ready' } : req.url === '/retrieve' ? { results: [{ q: 'q', hits: [{ ref: 'c2' }, { ref: 'c3' }] }] } : { started: true }
    res.setHeader('content-type', 'application/json').end(JSON.stringify(reply))
  }).listen(0)
  await new Promise((r) => sidecar.once('listening', r))
  process.env.RAG_URL = `http://127.0.0.1:${(sidecar.address() as any).port}`
  try {
    const pid = proposal([big()])
    const { c, ai } = counters()
    await runPipeline(pid, ai)
    assert.equal(status(pid).error, null)
    assert.equal(status(pid).status, 'ready')
    assert.equal(c.whole, 0)
    assert.equal(c.parts.length, 3)
    assert.ok(c.parts.every((p) => p.includes('[c2]') && p.includes('[c3]') && !p.includes('[c9]')), 'only retrieved chunks are sent')
    assert.match(steps(pid)[2].result, /^retrieved 2 of \d+ chunks across 3 reads/)
    assert.deepEqual([...new Set(calls)].sort(), ['/index', '/index_status', '/retrieve'])
    assert.equal(get<{ n: number }>("SELECT count(*) n FROM facts WHERE proposal_id = ? AND kind = 'buyer'", pid)!.n, 1) // same facts shape
    assert.equal(get<{ name: string }>('SELECT name FROM proposals WHERE id = ?', pid)!.name, 'Big Co')
  } finally {
    sidecar.close()
    delete process.env.RAG_URL
  }
})

test('a large package with no RAG_URL fails on its step with a clear message and calls nothing', async () => {
  const pid = proposal([big()])
  const { c, ai } = counters()
  await runPipeline(pid, ai)
  assert.equal(status(pid).status, 'error')
  assert.match(status(pid).error!, /too large to read in one pass.*missing RAG_URL.*pnpm rag/)
  assert.equal(steps(pid).find((s) => s.state === 'error')!.result, status(pid).error)
  assert.equal(c.whole + c.parts.length, 0)
})

test('a PDF or slides in a large package also need LLAMA_CLOUD_API_KEY; other files do not', () => {
  const { ragProblem } = rag
  process.env.RAG_URL = 'http://127.0.0.1:1'
  delete process.env.LLAMA_CLOUD_API_KEY
  try {
    assert.match(ragProblem([{ name: 'a.pdf' }])!, /missing LLAMA_CLOUD_API_KEY/)
    assert.match(ragProblem([{ name: 'a.PPTX' }])!, /missing LLAMA_CLOUD_API_KEY/)
    assert.equal(ragProblem([{ name: 'a.docx' }, { name: 'b.xlsx' }]), null)
  } finally {
    delete process.env.RAG_URL
  }
})

test('in a large package the file that says it is the RFP is the main document, not just the biggest one', () => {
  const doc = (name: string, n: number): any => ({ name, kind: 'text', role: 'other', label: '', tabs: [], requirements: [], chunks: [{ loc: 'l1', text: 'x'.repeat(n) }] })
  const files = [doc('Reference_Volumes.txt', 900), doc('Acme_RFP_Main.docx', 100)]
  rag.parseLargeSort(files)
  assert.deepEqual(files.map((f) => f.role), ['other', 'main'])
})
