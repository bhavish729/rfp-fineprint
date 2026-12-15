// The large-package path (v2.2): retrieval through the Python sidecar (rag/), LlamaParse for .pdf/.pptx, then Claude reads only
// the chunks retrieved per topic. Nothing here decides anything: pipeline.ts still verifies quotes and reconciles.
import { extname } from 'node:path'
import { sortPackage, type ParsedFile, type Upload } from './parse.ts'
import { extractPart as claudePart, lift, type Extraction } from './extract.ts'
import type { Lessons } from './lessons.ts'

/** Above this many tokens of package text (about 4 characters each) the standard path would not fit one call, so retrieval is used. */
export const GATE_TOKENS = Number(process.env.RAG_GATE_TOKENS) || 150_000
export const tokensOf = (chars: number) => Math.ceil(chars / 4)

const LLAMA = new Set(['.pdf', '.pptx'])

/** Why a large package cannot be read, or null. Small packages never call this. */
export function ragProblem(files: { name: string }[]): string | null {
  const needsParse = files.some((f) => LLAMA.has(extname(f.name).toLowerCase()))
  const missing = [!process.env.RAG_URL && 'RAG_URL', needsParse && !process.env.LLAMA_CLOUD_API_KEY && 'LLAMA_CLOUD_API_KEY'].filter(Boolean)
  return missing.length
    ? `This package is too large to read in one pass, and the retrieval service is not set up (missing ${missing.join(' and ')}). Set ${missing.join(' and ')} in .env, start the service with "pnpm rag", then press Run again.`
    : null
}

async function post<T = any>(path: string, body: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(process.env.RAG_URL + path, { method: 'POST', body: JSON.stringify(body) })
  } catch (e) {
    throw new Error(`The retrieval service at ${process.env.RAG_URL} is not reachable (${(e as Error).message}). Start it with "pnpm rag".`)
  }
  const j: any = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`retrieval service ${path}: ${j.error ?? r.status}`)
  return j
}

/** PDF and PowerPoint go to LlamaParse (page and slide locators, OCR for scans); a failure keeps the local reading. Everything else stays local. */
export async function parseLarge(files: Upload[], parsed: ParsedFile[]): Promise<ParsedFile[]> {
  for (const [i, f] of files.entries()) {
    const ext = extname(f.name).toLowerCase()
    if (!LLAMA.has(ext)) continue
    try {
      const { pages } = await post<{ pages: { page: number; text: string }[] }>('/parse', { name: f.name, b64: Buffer.from(f.bytes).toString('base64') })
      const word = ext === '.pdf' ? 'page' : 'slide' // a deck's pages are its slides
      parsed[i].chunks = pages.filter((p) => p.text).map((p) => ({ loc: `${word} ${p.page}`, text: p.text }))
    } catch (e) {
      console.error(`LlamaParse failed for ${f.name}, keeping the local reading: ${(e as Error).message}`)
    }
  }
  parseLargeSort(parsed)
  return parsed
}

export function parseLargeSort(parsed: ParsedFile[]) {
  for (const f of parsed) f.role = 'other' // roles depend on what each file now says
  sortPackage(parsed, (name) => /\b(rfp|rfq|rfi|itt|tender|solicitation)\b|request for/i.test(name))
}

export type Row = { ref: string; label: string; loc: string; text: string; role: string }

// What each of the three extraction parts needs. Exact tokens (IDs, § numbers) are caught by the sidecar's exact-match lane.
const TOPICS: { queries: string[]; k: number }[] = [
  { k: 10, queries: [
    'proposal due date closing date submission deadline',
    'timetable key dates milestones schedule',
    'intent to bid notice of intent date',
    'questions from vendors deadline',
    'short-list notification finalist presentations award contract start date',
    'addendum revised dates changes to timetable',
    'RFP number issued by buyer name what is being procured',
    'why now background current contract expires goals volumes',
  ] },
  { k: 8, queries: [
    'evaluation criteria scoring weights percent',
    'mandatory requirements pass or fail priority labels',
    'requirements withdrawn removed in error no response required',
    'vendor contact rules who may be contacted communication',
    'key contact name email',
    'evaluation committee members also score',
  ] },
  { k: 8, queries: [
    'business units buying groups users headcount what they want',
    'payment terms net days invoicing',
    'termination for convenience fees price cap renewal increase',
    'free work proof of concept pilot at vendor cost service credits',
    'proposal validity period offer must remain open',
    'security compliance certifications SOC 2 data residency requirement',
    'implementation timeline go-live migration',
    'liability indemnity insurance contract terms',
  ] },
]

/** Index the chunks, retrieve per topic (plus every addendum chunk: an addendum overrides everything), let Claude read each part. */
export async function ragExtract(rows: Row[], proposal: string, wording: string[], extractPart: typeof claudePart = claudePart, lessons: Lessons = { lines: [], hints: [] }) {
  await post('/index', { proposal, chunks: rows })
  for (;;) { // a 20k-chunk build outlives any single HTTP wait
    const s = await post<{ state: string; error?: string }>('/index_status', { proposal })
    if (s.state === 'ready') break
    if (s.state !== 'building') throw new Error(`index ${s.state}: ${s.error ?? ''}`)
    await new Promise((r) => setTimeout(r, 2000))
  }
  const pinned = rows.filter((r) => r.role === 'addendum').slice(0, 40).map((r) => r.ref)
  const sent = new Set<string>()
  const tokens = { input: 0, output: 0 }
  const outs = await Promise.all(TOPICS.map(async (t, part) => {
    const r = await post<{ results: { hits: { ref: string }[] }[] }>('/retrieve', { proposal, queries: [...t.queries, ...lessons.hints], k: t.k, pool: 40 })
    const refs = new Set([...pinned, ...r.results.flatMap((q) => q.hits.map((h) => h.ref))])
    refs.forEach((x) => sent.add(x))
    const context = rows.filter((x) => refs.has(x.ref)).map((x) => `[${x.ref}] (${x.label}) ${x.loc}\n${x.text}`).join('\n\n')
    const { out, usage } = await extractPart(part, context, wording, lessons.lines)
    tokens.input += usage.input
    tokens.output += usage.output
    return out
  }))
  return { x: lift(Object.assign({}, ...outs)) as Extraction, sent: sent.size, tokens }
}
