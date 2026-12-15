// Six steps from upload to brief. The model reads (extract.ts); everything that decides is code.
import { readFileSync } from 'node:fs'
import { all, get, run, prefsFor, ownerOf, db } from './db.ts'
import { parsePackage, tabular, ACCEPTED, MAX_FILES, type ParsedFile, type Requirement } from './parse.ts'
import { extract, extractPart, type Extraction } from './extract.ts'
import { lessonsFor } from './lessons.ts'
import { GATE_TOKENS, tokensOf, ragProblem, parseLarge, ragExtract, type Row } from './rag.ts'

export type Src = { ref: string; quote: string; ok?: boolean }
export type When = Extraction['milestones'][number]['stated'][number] & { src: Src[] }
export type Fact = { kind: string; data: any }
export type Step = { title: string; state: 'todo' | 'running' | 'done' | 'flag' | 'error'; result: string }

const TITLES = [
  'Sort the package',
  'Read every section, tab and row',
  'Pull out the facts',
  'Apply the addendum',
  'Cross-check',
  'Apply your preferences, then write the brief',
]

// ---------- verification ----------
const norm = (s: string) =>
  s.normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase()

/** Marks every source in the tree ok or not: the quote must sit in the chunk it cites. */
export function verify(node: any, chunks: Map<string, string>, tally = { ok: 0, total: 0 }) {
  if (Array.isArray(node)) node.forEach((n) => verify(n, chunks, tally))
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'src' && Array.isArray(v)) {
        for (const s of v as Src[]) {
          const text = chunks.get(s.ref)
          s.ok = !!text && norm(s.quote).length >= 3 && norm(text).includes(norm(s.quote))
          tally.total++
          if (s.ok) tally.ok++
        }
      } else verify(v, chunks, tally)
    }
  }
  return tally
}

// ---------- reconcile + cross-check (pure, tested without the model) ----------
const key = (w: When) => `${w.date} ${w.time}`
const day = (d: string) => Date.parse(`${d}T00:00:00Z`)

export function reconcile(x: Extraction, reqs: (Requirement & { ref: string })[]): Fact[] {
  const facts: Fact[] = []
  const add = (kind: string, data: any) => facts.push({ kind, data })

  // Milestones: an addendum wins; disagreeing originals are flagged, never silently fixed.
  const dates = x.milestones.flatMap((m) => [...m.stated, ...m.revised]).map((w) => day(w.date)).filter(Number.isFinite).sort((a, b) => a - b)
  const median = dates[Math.floor(dates.length / 2)] ?? 0
  const alsoMoved: { name: string; src: Src[] }[] = []
  for (const m of x.milestones) {
    const stated = m.stated.filter((w) => w.date)
    const distinct = [...new Map(stated.map((w) => [key(w), w])).values()]
    // With no addendum to settle it, take the mention closest to the rest of the timetable.
    const original = distinct.sort((a, b) => Math.abs(day(a.date) - median) - Math.abs(day(b.date) - median))[0]
    const revised = m.revised.filter((w) => w.date).at(-1)
    const when = revised ?? original
    if (!when) continue
    const moved = !!revised && !!original && key(revised) !== key(original)
    add('milestone', { name: m.name, vendor_action: m.vendor_action, when, original: moved ? original : null, src: when.src })
    if (moved && m.vendor_action)
      add('watch', { text: `${m.name} moved: ${original.as_written} → ${revised.as_written}`, src: revised.src, generated: true })
    else if (moved) alsoMoved.push({ name: m.name, src: revised.src })
    if (distinct.length > 1)
      add('flag', {
        text: `${m.name}: the documents give ${distinct.length} different dates (${distinct.map((w) => w.as_written).join(' vs ')})`,
        src: distinct.flatMap((w) => w.src),
      })
  }
  if (alsoMoved.length)
    add('watch', { text: `Also moved: ${alsoMoved.map((a) => a.name).join(', ')}`, src: alsoMoved[0].src, generated: true })

  // Requirements: labels come from the sheet. The model only says which label means pass or fail.
  const knock = new Set(x.knockout_labels.labels.map((l) => l.trim().toLowerCase()))
  const isKnock = (p: string) => (knock.size ? knock.has(p.trim().toLowerCase()) : /mandatory|must[- ]have|required/i.test(p))
  const withdrawn = new Map<string, Src[]>()
  for (const w of x.withdrawn) for (const id of w.requirement_ids) withdrawn.set(id.trim().toUpperCase(), w.src)
  const known = new Set(reqs.map((r) => r.id.toUpperCase()))
  for (const r of reqs) {
    const gone = withdrawn.get(r.id.toUpperCase())
    const knockout = isKnock(r.priority)
    add('requirement', {
      id: r.id, area: r.area, text: r.text, priority: r.priority, knockout,
      withdrawn: !!gone,
      // reads like an obligation but the buyer did not label it pass/fail: the mistake Daniel complained about
      // (questions such as "What must writers do...?" are not obligations)
      sounds_mandatory: !knockout && !gone && r.text.split(/(?<=[.?!])\s+/).some((t) => /\b(must|shall)\b/i.test(t) && !t.trim().endsWith('?')),
      src: [{ ref: r.ref, quote: r.text || r.id, ok: true }, ...(gone ?? [])], // read from the cell, so it is the source
    })
  }
  // No requirements sheet (a deck or a document on its own): use the pass-or-fail items the document states,
  // and only those whose quote was found at the cited place.
  if (!reqs.length)
    x.stated_knockouts.filter((k) => k.src.every((s) => s.ok !== false)).forEach((k, i) =>
      add('requirement', { id: k.id || `Item ${i + 1}`, area: '', text: k.text, priority: 'Pass or fail', knockout: true, withdrawn: false, sounds_mandatory: false, src: k.src }))
  for (const w of x.withdrawn) {
    const ids = w.requirement_ids.filter((id) => known.has(id.trim().toUpperCase()))
    const unknown = w.requirement_ids.filter((id) => !known.has(id.trim().toUpperCase()))
    if (ids.length) add('watch', { text: `${ids.join(', ')} withdrawn: no response needed`, src: w.src, generated: true })
    if (unknown.length) add('flag', { text: `Withdrawn but not found in the requirements sheet: ${unknown.join(', ')}`, src: w.src })
  }
  if (knock.size && !reqs.some((r) => isKnock(r.priority)) && reqs.length)
    add('flag', { text: `No requirement carries the pass-or-fail label "${x.knockout_labels.labels.join('", "')}"`, src: x.knockout_labels.src })

  const total = x.scoring.reduce((n, s) => n + s.weight_pct, 0)
  if (x.scoring.length && Math.round(total) !== 100)
    add('flag', { text: `Scoring weights add up to ${total}%, not 100%`, src: x.scoring.flatMap((s) => s.src) })

  add('buyer', x.buyer)
  add('knockout_labels', x.knockout_labels)
  add('contact_rule', x.contact_rule)
  add('also_scoring', x.also_scoring)
  for (const [kind, list] of [
    ['headline', x.headline], ['scoring', x.scoring], ['contact', x.contacts], ['group', x.buying_groups],
    ['term', x.unusual_terms], ['watch', x.watch_outs], ['question', x.team_questions], ['team_task', x.team_tasks],
  ] as const)
    for (const item of list) add(kind, item)
  return facts
}

// ---------- the run ----------
type FileRow = { id: number; name: string; path: string }

/** `ai` is replaceable so tests can run both paths without Claude. */
export async function runPipeline(pid: number, ai = { extract, extractPart }) {
  const steps: Step[] = TITLES.map((title) => ({ title, state: 'todo', result: '' }))
  const save = (status = 'processing', error: string | null = null) =>
    run('UPDATE proposals SET steps = ?, status = ?, error = ? WHERE id = ?', JSON.stringify(steps), status, error, pid)
  const done = (i: number, result: string, state: Step['state'] = 'done') => {
    steps[i] = { ...steps[i], state, result }
    if (steps[i + 1]) steps[i + 1].state = 'running'
    save()
  }
  let at = 0
  try {
    steps[0].state = 'running'
    save()
    run('DELETE FROM chunks WHERE proposal_id = ?', pid)
    run('DELETE FROM facts WHERE proposal_id = ?', pid)

    const rows = all<FileRow>('SELECT id, name, path FROM files WHERE proposal_id = ? ORDER BY id', pid)
    if (!rows.length) throw new Error(`No readable files. Upload ${ACCEPTED}.`)
    const uploads = rows.map((r) => ({ name: r.name, bytes: readFileSync(r.path) }))
    let parsed: ParsedFile[] = await parsePackage(uploads)
    // The size gate: under GATE_TOKENS the whole package goes to Claude as before; above it, retrieval picks what each read sees.
    const large = tokensOf(parsed.reduce((t, f) => t + f.chunks.reduce((n, c) => n + c.text.length + c.loc.length + 12, 0), 0)) > GATE_TOKENS
    if (large) {
      const problem = ragProblem(rows)
      if (problem) throw new Error(problem)
      parsed = await parseLarge(uploads, parsed)
    } else if (rows.length > MAX_FILES) throw new Error(`Too many files: ${rows.length} (limit ${MAX_FILES} for a package that fits one read)`)
    const names: Record<string, string> = { main: 'main RFP', addendum: 'addendum', requirements: 'requirements sheet', pricing: 'pricing sheet', other: 'other file' }
    done(0, parsed.map((f) => names[f.role]).join(', ') + (large ? ' · large package: read through retrieval' : ''))
    at = 1

    // Chunk ids (c1, c2, ...) are what the model cites and what the brief resolves back to a location.
    const chunkText = new Map<string, string>()
    const refOf = new Map<string, string>()
    const reqs: (Requirement & { ref: string })[] = []
    let n = 0
    let pkg = ''
    const indexRows: Row[] = []
    if (large) db.exec('BEGIN') // tens of thousands of chunk rows: one commit, not one each
    parsed.forEach((f, i) => {
      run('UPDATE files SET kind = ?, role = ?, label = ?, tabs = ? WHERE id = ?', f.kind, f.role, f.label, JSON.stringify(f.tabs), rows[i].id)
      pkg += `\n<file label="${f.label}" role="${f.role}" name="${f.name}">\n`
      const refs = f.chunks.map((c) => {
        const ref = `c${++n}`
        chunkText.set(ref, c.text)
        refOf.set(`${f.label}|${c.loc}`, ref)
        run('INSERT INTO chunks (proposal_id, file_id, ref, loc, text) VALUES (?, ?, ?, ?, ?)', pid, rows[i].id, ref, c.loc, c.text)
        if (large) indexRows.push({ ref, label: f.label, loc: c.loc, text: c.text, role: f.role })
        else pkg += `[${ref}] ${c.loc}\n${c.text}\n\n`
        return ref
      })
      pkg += '</file>\n'
      for (const r of f.requirements) reqs.push({ ...r, ref: refs[r.chunk] })
    })
    if (large) db.exec('COMMIT')
    // shortcut: the whole package goes in one call (Acme is ~53k characters); the gate sends anything near the model's window to retrieval
    if (pkg.length > 2_000_000) throw new Error('This package is too large to read in one pass.')
    const tabs = parsed.reduce((t, f) => t + f.tabs.length, 0)
    const sections = parsed.filter((f) => !tabular(f.kind)).reduce((t, f) => t + f.chunks.length, 0)
    done(1, `${sections} sections, slides and pages · ${tabs} Excel tabs · ${reqs.length} requirements with a priority`)
    at = 2

    // EXTRACT_FIXTURE=1 swaps Claude for a hand-written reading of the Acme package (UI work with no key). The step says so.
    const fixture = !!process.env.EXTRACT_FIXTURE
    let retrieved = ''
    const lessons = lessonsFor(ownerOf(pid)) // this AE's own corrections only
    const applied = lessons.lines.length ? `Applied ${lessons.lines.length} lesson${lessons.lines.length === 1 ? '' : 's'} from your past corrections · ` : ''
    let x: Extraction
    if (large) {
      const r = await ragExtract(indexRows, `p${pid}`, prefsFor(ownerOf(pid), pid).wording, ai.extractPart, lessons)
      x = r.x
      retrieved = `retrieved ${r.sent} of ${n} chunks across 3 reads (${r.tokens.input} tokens in, ${r.tokens.output} out) · `
    } else
      x = fixture
        ? (await import('../fixtures/acme-extraction.ts')).build((label, loc) => refOf.get(`${label}|${loc}`) ?? '')
        : await ai.extract(pkg, prefsFor(ownerOf(pid), pid).wording, lessons.lines)
    const tally = verify(x, chunkText)
    done(2, `${applied}${fixture ? 'HAND-WRITTEN FIXTURE, not Claude · ' : ''}${retrieved}${x.milestones.length} dates, ${x.scoring.length} scoring weights, ${x.unusual_terms.length} terms, ${x.contacts.length} contacts, ${x.buying_groups.length} buying groups · ${tally.ok} of ${tally.total} quotes found in the source`,
      tally.ok === tally.total ? 'done' : 'flag')
    at = 3

    const facts = reconcile(x, reqs)
    const moved = facts.filter((f) => f.kind === 'milestone' && f.data.original).length
    const gone = facts.filter((f) => f.kind === 'requirement' && f.data.withdrawn).length
    done(3, parsed.some((f) => f.role === 'addendum') ? `${moved} dates moved · ${gone} requirements withdrawn` : 'No addendum in this package')
    at = 4

    const flags = facts.filter((f) => f.kind === 'flag')
    const knock = facts.filter((f) => f.kind === 'requirement' && f.data.knockout && !f.data.withdrawn).length
    done(4, flags.length ? `${flags.length} flagged: ${flags.map((f) => f.data.text).join('; ')}` : `No conflicts · ${knock} pass-or-fail requirements`, flags.length ? 'flag' : 'done')
    at = 5

    for (const f of facts) run('INSERT INTO facts (proposal_id, kind, data) VALUES (?, ?, ?)', pid, f.kind, JSON.stringify(f.data))
    if (lessons.lines.length) run('INSERT INTO facts (proposal_id, kind, data) VALUES (?, ?, ?)', pid, 'lessons', JSON.stringify({ lines: lessons.lines }))
    run('INSERT INTO facts (proposal_id, kind, data) VALUES (?, ?, ?)', pid, 'stats', JSON.stringify(tally))
    const buyer = x.buyer.name.trim()
    if (buyer) run('UPDATE proposals SET name = ? WHERE id = ?', buyer, pid)
    steps[5] = { ...steps[5], state: 'done', result: 'Contact map, time zones, section order · every line sourced' }
    save('ready')
  } catch (e) {
    if (db.isTransaction) db.exec('ROLLBACK')
    steps[at] = { ...steps[at], state: 'error', result: (e as Error).message }
    save('error', (e as Error).message)
  }
}

export const proposalRow = (pid: number) =>
  get<{ id: number; name: string; status: string; steps: string; error: string | null; skipped: string; created_at: string }>(
    'SELECT * FROM proposals WHERE id = ?', pid)
