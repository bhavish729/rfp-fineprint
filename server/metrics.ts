// System metrics for the portal: one JSON built from the rfp-rag experiment's results files and the feedback table.
// Read-only and defensive: a missing file or table gives null / zeros, never an error. Nothing from .env is read.
import { Hono } from 'hono'
import { existsSync, readFileSync } from 'node:fs'
import { all, type User } from './db.ts'
import { userMw } from './auth.ts'

const OUT = process.env.RAG_OUT ?? new URL('../../rfp-rag/out/', import.meta.url).pathname
const read = (name: string): any => {
  try { return existsSync(OUT + name) ? JSON.parse(readFileSync(OUT + name, 'utf8')) : null } catch { return null }
}
const PART = ['dates', 'rules', 'deal'] // the RAG results number the parts 0, 1, 2
const ORDER = ['rules', 'deal', 'dates'] // the order the brief is read in
const price = (u: { input: number; output: number }) => (u.input * 2 + u.output * 10) / 1e6 // Sonnet 5.5: $2 in / $10 out per MTok
const sum = (parts: any[] | undefined, k: string) => (parts ?? []).reduce((n, p) => n + (p.usage?.[k] ?? 0), 0)

const checks = (t: string) => ({ passed: (t.match(/\| PASS \|/g) ?? []).length, total: (t.match(/\| (PASS|FAIL) \|/g) ?? []).length, conflict: /\(intent-to-bid year[^)]*\): yes/.test(t) })

type Recall = { check: string; 'P@3': number; 'P@5': number; MRR: number; ranks: string; '@1': boolean; '@3': boolean; '@5': boolean; '@10': boolean }
type Prec = { part: number; sent: number; cited: number; precision: number; name: string }
const corpus = (label: string, r: any) => !r ? null : {
  label,
  checks: checks(r.checkOutput ?? ''),
  quotes: r.quotes as { ok: number; total: number },
  recall: r.recall as Recall[],
  contextPrecision: (r.contextPrecision as Omit<Prec, 'name'>[]).map((c): Prec => ({ ...c, name: PART[c.part] })).sort((a, b) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name)),
  wallS: r.wallMs / 1000,
  indexBuildS: r.metrics?.index?.build_s ?? null,
  chunks: r.metrics?.index?.chunks ?? r.totalChunks ?? null,
  cost: r.metrics ? price({ input: sum(r.metrics.parts, 'input'), output: sum(r.metrics.parts, 'output') }) : null,
}

export const metrics = (userId: number) => {
  const acme = corpus('Acme package', read('results-acme.json'))
  const scale = corpus('Acme + 1,000 pages', read('results-scale-1000.json'))
  const base = read('results-baseline.json')
  const fmt = read('results-formats.json')
  let feedback: Record<string, number> | null = null
  try {
    const rows = all<{ verdict: string; n: number }>('SELECT verdict, COUNT(*) n FROM fact_feedback WHERE user_id = ? GROUP BY verdict', userId)
    feedback = { correct: 0, wrong_value: 0, wrong_place: 0, missing: 0 }
    for (const r of rows) feedback[r.verdict] = r.n
  } catch { /* the source viewer's table does not exist yet */ }
  return {
    available: !!(acme || scale),
    corpora: [acme, scale].filter((c) => c != null),
    globex: fmt?.globex?.quotes ?? null,
    parseFidelity: fmt?.pptx ? { meanJaccard: fmt.pptx.meanJaccard, minJaccard: fmt.pptx.minJaccard, slides: fmt.pptx.localSlides } : null,
    v1: base && { cost: price({ input: sum(base.parts, 'input'), output: sum(base.parts, 'output') }), wallS: base.wallMs / 1000 },
    feedback,
  }
}
export type Metrics = ReturnType<typeof metrics>

export const metricsRoute = new Hono<{ Variables: { user: User } }>().use('/api/metrics', userMw).get('/api/metrics', (c) => c.json(metrics(c.get('user').id)))
