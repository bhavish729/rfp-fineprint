// Every source the viewer can be asked to open must resolve to a place, highlight something there, and the highlight must
// be the quote. Runs on the Acme package, the Globex deck and the generated stress package (nested folders, same names in
// different folders, a multi-page PDF, slides, a messy workbook, 150 fillers). No API key: the packages go through the real
// parser, and quotes are taken from the chunks it produces, since the model's own quotes are what verify() checks against the same chunks.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { getDocumentProxy } from 'unpdf'

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'coverage-'))
const { run, all } = await import('./db.ts')
const { source } = await import('./source.ts')
const { expandUploads, parsePackage, tabular } = await import('./parse.ts')
const { findQuote, quoteRanges } = await import('../web/quote.ts')
const { buildStressPackage } = await import('../fixtures/make-stress-package.ts')

// the sign-in picker sends X-User-Id; these tests are Daniel (user 1), who owns every proposal inserted below
const req = (url: string, init: RequestInit = {}) => source.request(url, { ...init, headers: { 'x-user-id': '1', ...init.headers } })

type Upload = { name: string; bytes: Uint8Array; folder?: string }
type Row = { ref: string; loc: string; text: string; file_id: number; name: string; folder: string; kind: string; label: string; path: string }

/** Stores a package the way the pipeline does (files on disk, chunks c1, c2, ...). Returns the proposal id. */
async function load(pid: number, uploads: Upload[]) {
  run('INSERT INTO proposals (id, name, status) VALUES (?, ?, ?)', pid, `pkg ${pid}`, 'ready')
  const dir = join(process.env.DATA_DIR!, 'uploads', String(pid))
  mkdirSync(dir, { recursive: true })
  const parsed = await parsePackage(uploads)
  let n = 0
  parsed.forEach((f, i) => {
    const path = join(dir, `${i}${extname(f.name).toLowerCase()}`)
    writeFileSync(path, uploads[i].bytes)
    const fid = Number(run('INSERT INTO files (proposal_id, name, path, kind, role, label, tabs, folder) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      pid, f.name, path, f.kind, f.role, f.label, JSON.stringify(f.tabs), uploads[i].folder ?? '').lastInsertRowid)
    for (const c of f.chunks) run('INSERT INTO chunks (proposal_id, file_id, ref, loc, text) VALUES (?, ?, ?, ?, ?)', pid, fid, `c${++n}`, c.loc, c.text)
  })
  return pid
}

const json = async (url: string) => (await req(url)).json()
const loose = (s: string) => s.normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[\s|]/g, '').toLowerCase()
const cite = (pid: number, where: string, quote: string) => json(`/api/proposals/${pid}/cite?where=${encodeURIComponent(where)}&quote=${encodeURIComponent(quote)}`)

/** The quotes a model could cite from one chunk: a phrase of prose, or for a sheet row the longest cell and the whole row. */
function quotesOf(kind: string, text: string): string[] {
  if (!tabular(kind)) {
    const w = text.split(/\s+/)
    const phrase = w.slice(w.length > 4 ? 1 : 0, 11).join(' ')
    return [phrase.length >= 3 ? phrase : text]
  }
  const cells = text.split(' | ')
  const longest = [...cells].sort((a, b) => b.length - a.length)[0]
  return [...new Set([longest, text])].filter((q) => q.length >= 3)
}

/** What the viewer would mark, worked out on the server from the original file. Returns the marked text, or why there is none. */
async function highlighted(pid: number, hit: Row, quote: string): Promise<string> {
  if (tabular(hit.kind)) {
    const cut = hit.loc.lastIndexOf(' · row ')
    const tab = cut < 0 ? '' : hit.loc.slice(0, cut)
    const grid: { name: string; rows: string[][] }[] = await json(`/api/proposals/${pid}/files/${hit.file_id}/grid`)
    const sheet = grid.find((s) => s.name === tab) ?? grid[0]
    const row = sheet?.rows[Number(/row (\d+)$/.exec(hit.loc)?.[1]) - 1]
    if (!row) return 'no such row in the grid'
    return quoteRanges(row, quote).map(([c, s, e]) => row[c].slice(s, e)).join('') || 'quote not in that row of the grid'
  }
  if (hit.kind === 'pdf') {
    const pdf = await getDocumentProxy(new Uint8Array(readFileSync(hit.path)))
    const page = await pdf.getPage(Number(/page (\d+)/.exec(hit.loc)?.[1]))
    const items = (await page.getTextContent()).items.map((i) => ('str' in i ? i.str : ''))
    return quoteRanges(items, quote).map(([p, s, e]) => items[p].slice(s, e)).join('') || 'quote not in the page text layer'
  }
  // Word, slides and text are marked in the browser inside the rendered document; the stored text is what it renders from
  const r = findQuote(hit.text, quote)
  return r ? hit.text.slice(r[0], r[1]) : 'quote not in the stored section'
}

/** Runs every chunk of a package through cite -> source -> highlight and returns the misses, listed by file. */
async function coverage(pid: number) {
  const rows = all<Row>(`SELECT c.ref, c.loc, c.text, c.file_id, f.name, f.folder, f.kind, f.label, f.path
    FROM chunks c JOIN files f ON f.id = c.file_id WHERE c.proposal_id = ? ORDER BY c.id`, pid)
  const where = (r: Row) => (tabular(r.kind) ? `${r.label} · ${r.loc}` : `${r.label} ${r.loc}`)
  const misses: string[] = []
  let checked = 0
  for (const r of rows) {
    for (const quote of quotesOf(r.kind, r.text)) {
      checked++
      const at = `${r.folder ? r.folder + '/' : ''}${r.name} · ${r.loc} · "${quote.slice(0, 40)}"`
      const c = await cite(pid, where(r), quote)
      if (!c.ok || !c.ref) { misses.push(`${at}: cite did not verify it`); continue }
      const hit = rows.find((x) => x.ref === c.ref)!
      // two files of the same name and section can both hold a quote; then either is a correct answer
      const same = rows.filter((x) => where(x) === where(r) && !!findQuote(x.text, quote))
      if (hit.ref !== r.ref && !same.includes(hit)) { misses.push(`${at}: resolved to ${hit.folder}/${hit.name} · ${hit.loc}`); continue }
      const view = await json(`/api/proposals/${pid}/source/${c.ref}`)
      if (view.focus !== c.ref || view.file.id !== hit.file_id || !view.chunks.some((x: { ref: string }) => x.ref === c.ref)) { misses.push(`${at}: viewer opened the wrong place`); continue }
      const mark = await highlighted(pid, hit, quote)
      if (loose(mark) !== loose(quote)) misses.push(`${at}: highlighted "${mark.slice(0, 60)}"`)
    }
  }
  return { checked, misses, files: new Set(rows.map((r) => r.file_id)).size }
}
const report = ({ checked, misses }: { checked: number; misses: string[] }) => `${misses.length} of ${checked} sources missed:\n${misses.join('\n')}`

test('stress package: files keep their folders, and same-named files stay separate', async () => {
  const files = await buildStressPackage()
  assert.ok(files.length >= 160)
  // the upload cap (50 files) rejects this package; lifting it belongs to the large-package work (v2.2), so the test loads it past the cap
  assert.throws(() => expandUploads(files.map((f) => ({ name: f.path, bytes: f.bytes }))), /Too many files/)
  const uploads = files.map((f) => ({ name: f.path.split('/').pop()!, folder: f.path.split('/').slice(0, -1).join('/'), bytes: f.bytes }))
  await load(1, uploads)
  const names = all<{ name: string; folder: string }>('SELECT name, folder FROM files WHERE proposal_id = 1')
  assert.equal(new Set(names.map((f) => `${f.folder}/${f.name}`)).size, files.length) // no two share a place
  assert.ok(names.filter((f) => f.name === 'MSA.docx').length === 2 && names.filter((f) => f.name === 'Deck.pptx').length === 2)
  assert.ok(names.filter((f) => f.name.startsWith('filler') || f.name === 'Notes.txt').length === 150)
  const pdf = all<{ loc: string }>("SELECT loc FROM chunks WHERE file_id = (SELECT id FROM files WHERE name = 'Security whitepaper.pdf')").map((c) => c.loc)
  assert.deepEqual(pdf, ['page 1', 'page 2', 'page 3', 'page 5', 'page 6']) // the page with no text is skipped, the numbering is not
})

test('coverage: every source in the stress package opens, highlights, and matches its quote', async () => {
  const r = await coverage(1)
  assert.ok(r.checked >= 200 && r.files >= 160, `only ${r.checked} sources over ${r.files} files`)
  assert.equal(r.misses.length, 0, report(r))
})

test('coverage: Acme', async () => {
  const { files } = expandUploads([{ name: 'a.zip', bytes: readFileSync(new URL('../fixtures/Acme_Co_RFP.zip', import.meta.url)) }])
  await load(2, files)
  const r = await coverage(2)
  assert.ok(r.checked > 100)
  assert.equal(r.misses.length, 0, report(r))
})

test('coverage: Globex deck', async () => {
  await load(3, [{ name: 'Globex.pptx', bytes: readFileSync(new URL('../fixtures/Globex_RFP_Customer_Support_Platform.pptx', import.meta.url)) }])
  const r = await coverage(3)
  assert.ok(r.checked >= 3, `only ${r.checked} sources`)
  assert.equal(r.misses.length, 0, report(r))
})

test('a made-up chat citation is not found in the package', async () => {
  const real = all<{ loc: string; text: string; label: string }>("SELECT c.loc, c.text, f.label FROM chunks c JOIN files f ON f.id = c.file_id WHERE c.proposal_id = 1 AND f.name = 'Security whitepaper.pdf' AND c.loc = 'page 2'")[0]
  const quote = 'All customer data is encrypted at rest with AES-256'
  assert.equal((await cite(1, `${real.label} ${real.loc}`, quote)).ok, true)
  const nowhere = await cite(1, 'Security addendum §9.9', 'The vendor shall provide a unicorn on request')
  assert.deepEqual([nowhere.ok, nowhere.ref], [false, undefined]) // no place, no quote: the viewer says "not found in the package"
  const fake = await cite(1, `${real.label} ${real.loc}`, 'All customer data is encrypted with ROT13')
  assert.deepEqual([fake.ok, fake.where], [false, `${real.label} ${real.loc}`]) // a real page with a made-up quote is flagged, never marked as verified
  assert.equal((await cite(1, 'Anything 1', quote.slice(0, 2))).ok, false) // a quote too short to mean anything
  assert.equal((await cite(1, `${real.label} ${real.loc}`, '')).ok, false)
  assert.equal((await req('/api/proposals/1/cite?where=x&quote=y')).status, 200)
  assert.equal((await req('/api/proposals/99/cite?where=x&quote=y')).status, 404)
})
