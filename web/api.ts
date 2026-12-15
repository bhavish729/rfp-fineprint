// Every call the UI makes. The shapes come straight from the server code, so they cannot drift.
import type { Brief } from '../server/brief.ts'
export type { Brief }

export type Source = { where: string; quote: string; ok: boolean }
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

export type PrefKey = 'tz_ae' | 'tz_client' | 'contact_map' | 'deal_order' | 'wording' | 'as_of'
/** proposal_id null = remembered for every brief; a number = this brief only. */
export type PrefRow = { id: number; proposal_id: number | null; key: PrefKey; value: unknown }

async function j<T>(req: Promise<Response>): Promise<T> {
  const res = await req
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`)
  return body as T
}
const json = (method: string, body?: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

export const api = {
  health: () => j<{ model: string; key: boolean }>(fetch('/api/health')),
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
  savePref: (p: { proposal_id: number | null; key: PrefKey; value: unknown }) => j<{ id: number }>(fetch('/api/preferences', json('POST', p))),
  undoPref: (id: number) => j<{ ok: true }>(fetch(`/api/preferences/${id}`, { method: 'DELETE' })),
}
