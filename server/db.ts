import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'

export const DATA_DIR = process.env.DATA_DIR ?? 'data'
mkdirSync(DATA_DIR, { recursive: true })

export const db = new DatabaseSync(`${DATA_DIR}/app.db`)
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS proposals (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'processing',
    steps TEXT NOT NULL DEFAULT '[]', error TEXT, skipped TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS files (
    id INTEGER PRIMARY KEY, proposal_id INTEGER NOT NULL, name TEXT NOT NULL, path TEXT NOT NULL,
    kind TEXT, role TEXT, label TEXT, tabs TEXT NOT NULL DEFAULT '[]');
  CREATE TABLE IF NOT EXISTS chunks (
    id INTEGER PRIMARY KEY, proposal_id INTEGER NOT NULL, file_id INTEGER NOT NULL,
    ref TEXT NOT NULL, loc TEXT NOT NULL, text TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS facts (
    id INTEGER PRIMARY KEY, proposal_id INTEGER NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL);
  -- proposal_id NULL means "remember for every brief"
  CREATE TABLE IF NOT EXISTS preferences (
    id INTEGER PRIMARY KEY, proposal_id INTEGER, key TEXT NOT NULL, value TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS tasks (
    proposal_id INTEGER NOT NULL, key TEXT NOT NULL, done INTEGER NOT NULL, PRIMARY KEY (proposal_id, key));
`)

type P = string | number | null
export const all = <T>(sql: string, ...p: P[]) => db.prepare(sql).all(...p) as T[]
export const get = <T>(sql: string, ...p: P[]) => db.prepare(sql).get(...p) as T | undefined
export const run = (sql: string, ...p: P[]) => db.prepare(sql).run(...p)

// ---------- preferences: what the brief learns from one AE ----------
export const ZONE_LABELS: Record<string, string> = {
  'America/New_York': 'ET', 'America/Chicago': 'CT', 'America/Denver': 'MT', 'America/Los_Angeles': 'PT',
  'Asia/Kolkata': 'IST', 'Europe/London': 'UK', 'Europe/Dublin': 'IE', UTC: 'UTC',
}
export const DEAL_BLOCKS = ['groups', 'terms', 'team'] as const
export type Prefs = {
  tz_ae: string
  tz_client: string
  contact_map: Record<string, string>
  deal_order: string[]
  wording: string[]
  as_of: string | null
}
const DEFAULTS: Prefs = {
  tz_ae: 'America/New_York',
  tz_client: 'Asia/Kolkata',
  // placeholders until Daniel names real people in chat
  contact_map: { Compliance: 'Person A', Security: 'Person B', Privacy: 'Person C' },
  deal_order: [...DEAL_BLOCKS],
  wording: [],
  as_of: null,
}

/** Global preferences, then this proposal's own, oldest first: later rows win. */
export function prefsFor(proposalId: number | null): Prefs {
  const p: Prefs = structuredClone(DEFAULTS)
  const rows = all<{ key: keyof Prefs; value: string }>(
    'SELECT key, value FROM preferences WHERE proposal_id IS NULL OR proposal_id = ? ORDER BY proposal_id IS NOT NULL, id',
    proposalId,
  )
  for (const r of rows) {
    const v = JSON.parse(r.value)
    if (r.key === 'contact_map') Object.assign(p.contact_map, v)
    else if (r.key === 'wording') p.wording.push(v)
    else (p as any)[r.key] = v
  }
  return p
}
