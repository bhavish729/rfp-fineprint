// Every call the UI makes. The shapes come straight from the server code, so they cannot drift.
import type { Brief } from '../server/brief.ts'
import type { Dashboard } from '../server/dashboard.ts'
import { signOut } from './user.ts'
export type { Brief, Dashboard }

/** `chat`: set when the citation came from a chat answer, not a stored fact (its feedback records the answer). */
export type Source = { where: string; quote: string; ok: boolean; ref?: string; pid?: number; chat?: { title: string; detail: string } }
/** The original around a source's address, from the stored chunks. `focus` is the cited chunk. */
export type SourceView = {
  file: { id: number; name: string; label: string; kind: string; folder: string; size: number | null }
  package: { id: number; name: string; folder: string; kind: string; label: string }[] // every file, with its folder in the uploaded zip
  mode: 'table' | 'doc'
  focus: string
  where: string
  chunks: { ref: string; loc: string; text: string }[] // the stored text around the address; shown if the original cannot be
}
export type Sheet = { name: string; rows: string[][] } // rows[n-1] is row n, empty cells kept
export type Verdict = 'correct' | 'wrong_value' | 'wrong_place' | 'missing'
export type Step = { title: string; state: 'todo' | 'running' | 'done' | 'flag' | 'error'; result: string }
export type Proposal = {
  id: number
  name: string
  rfp: string // what the buyer is buying and the RFP number; empty until the brief is ready
  status: 'processing' | 'ready' | 'error'
  error: string | null
  steps: Step[]
  skipped: string[] // files we did not read, each with the reason
  files: number
  next: Brief['next_deadline'] // only when status is 'ready'
}
export type ProposalDetail = Proposal & { brief: Brief | null } // brief is null until status is 'ready'

/** `pending`: proposals still being read, or that failed; they have no brief yet. */
export type DashboardData = Dashboard & { pending: { id: number; name: string; status: 'processing' | 'error'; error: string | null }[] }

export type PrefKey = 'tz_ae' | 'tz_client' | 'contact_map' | 'deal_order' | 'wording' | 'as_of'
/** proposal_id null = remembered for every brief; a number = this brief only. */
export type PrefRow = { id: number; proposal_id: number | null; key: PrefKey; value: unknown }

async function j<T>(req: Promise<Response>): Promise<T> {
  const res = await req
  const body = await res.json().catch(() => ({}))
  if (res.status === 401) signOut() // the id was not recognised: back to the picker
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`)
  return body as T
}
const json = (method: string, body?: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

export const api = {
  health: () => j<{ model: string; key: boolean }>(fetch('/api/health')),
  dashboard: () => j<DashboardData>(fetch('/api/dashboard')),
  proposals: () => j<Proposal[]>(fetch('/api/proposals')),
  proposal: (id: number) => j<ProposalDetail>(fetch(`/api/proposals/${id}`)),
  /** New proposal, or more files (an addendum) for an existing one. The pipeline starts straight away. */
  upload(files: File[], id?: number) {
    const form = new FormData()
    for (const f of files) form.append('files', f)
    return j<{ id: number }>(fetch(id ? `/api/proposals/${id}/files` : '/api/proposals', { method: 'POST', body: form }))
  },
  run: (id: number) => j<{ id: number }>(fetch(`/api/proposals/${id}/run`, { method: 'POST' })),
  remove: (id: number) => j<{ ok: true }>(fetch(`/api/proposals/${id}`, { method: 'DELETE' })),
  /** Tick or untick a Done box. `key` is the item's own `key` field from the brief. */
  task: (id: number, key: string, done: boolean) => j<{ ok: true }>(fetch(`/api/proposals/${id}/tasks`, json('PUT', { key, done }))),
  /** The whole package as text, each chunk headed by its source location. Context for the chat. */
  packageText: (id: number) => fetch(`/api/proposals/${id}/package`).then((r) => r.text()),
  prefs: (proposalId: number) => j<PrefRow[]>(fetch(`/api/preferences?proposal=${proposalId}`)),
  savePref: (p: { proposal_id: number | null; origin?: number; key: PrefKey; value: unknown }) => j<{ id: number }>(fetch('/api/preferences', json('POST', p))),
  /** The original uploaded file, as is. */
  rawUrl: (pid: number, fileId: number) => `/api/proposals/${pid}/files/${fileId}/raw`,
  grid: (pid: number, fileId: number) => j<Sheet[]>(fetch(`/api/proposals/${pid}/files/${fileId}/grid`)),
  /** A citation the chat wrote, checked against the package. No `ref` back = not found anywhere. */
  cite: (pid: number, where: string, quote: string) =>
    j<Source>(fetch(`/api/proposals/${pid}/cite?where=${encodeURIComponent(where)}&quote=${encodeURIComponent(quote)}`)),
  source: (pid: number, ref: string) => j<SourceView>(fetch(`/api/proposals/${pid}/source/${encodeURIComponent(ref)}`)),
  /** One tap of feedback on a fact's source; `note` is required for 'missing'. */
  feedback: (pid: number, f: { ref: string; quote: string; verdict: Verdict; right_locator?: string; note?: string; chat?: Source['chat'] }) =>
    j<{ id: number }>(fetch(`/api/proposals/${pid}/feedback`, json('POST', f))),
  chipSuggestions: (proposal?: number) => j<{ suggestions: string[]; learned: number }>(fetch('/api/chat-suggestions' + (proposal ? `?proposal=${proposal}` : ''))),
  logChat: (proposal_id: number, text: string) => j<{ stored: boolean }>(fetch('/api/chat-suggestions', json('POST', { proposal_id, text }))),
  clearChat: () => j<{ ok: true }>(fetch('/api/chat-suggestions', { method: 'DELETE' })),
  /** Forget everything the signed-in AE taught or ticked; their deals stay. */
  resetMe: () => j<{ ok: true }>(fetch('/api/me/reset', { method: 'POST' })),
  undoPref: (id: number) => j<{ ok: true }>(fetch(`/api/preferences/${id}`, { method: 'DELETE' })),
}
