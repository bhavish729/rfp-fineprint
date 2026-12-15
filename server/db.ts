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
  -- Daniel's own chat messages, local only; they only ever reorder the starter chips
  CREATE TABLE IF NOT EXISTS chat_log (
    id INTEGER PRIMARY KEY, proposal_id INTEGER, text TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  -- the "deriver" output: one observation per (question topic, proposal) with a count and last-seen
  CREATE TABLE IF NOT EXISTS chat_obs (
    key TEXT NOT NULL, proposal_id INTEGER NOT NULL, text TEXT NOT NULL, count INTEGER NOT NULL, last_id INTEGER NOT NULL,
    PRIMARY KEY (key, proposal_id));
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
  'America/Phoenix': 'AZ', 'America/Anchorage': 'AKT', 'Pacific/Honolulu': 'HT', 'America/Toronto': 'ET', 'Europe/Paris': 'CET', 'Europe/Berlin': 'CET',
  'Asia/Singapore': 'SGT', 'Asia/Tokyo': 'JST', 'Asia/Dubai': 'GST', 'Australia/Sydney': 'AET',
}
export const DEAL_BLOCKS = ['groups', 'terms', 'team'] as const
export type Prefs = {
  tz_ae: string
  tz_client: string
  contact_map: Record<string, string>
  deal_order: string[]
  wording: string[]
  as_of: string | null // a demo clock, not something learned
}
export const DEFAULTS: Prefs = {
  tz_ae: 'America/New_York',
  tz_client: 'Asia/Kolkata',
  // placeholders until Daniel names real people in chat
  contact_map: { Compliance: 'Person A', Security: 'Person B', Privacy: 'Person C' },
  deal_order: [...DEAL_BLOCKS],
  wording: [],
  as_of: null,
}

// older databases lack `origin`: the proposal Daniel was looking at when he said it
if (!all<{ name: string }>('PRAGMA table_info(preferences)').some((c) => c.name === 'origin')) db.exec('ALTER TABLE preferences ADD COLUMN origin INTEGER')

// where each file sat in the uploaded zip, so the source viewer can show the package's own folders
if (!all<{ name: string }>('PRAGMA table_info(files)').some((c) => c.name === 'folder')) db.exec("ALTER TABLE files ADD COLUMN folder TEXT NOT NULL DEFAULT ''")

export type PrefRow = { id: number; proposal_id: number | null; key: keyof Prefs; value: any; origin: number | null; created_at: string; from_name: string | null }

/** What is in force for this proposal: global rows, then its own, oldest first, later wins per key (per topic for contacts). Wording rules all stay. */
export function effective(proposalId: number | null): PrefRow[] {
  const rows = all<PrefRow & { value: string }>(
    `SELECT r.*, (SELECT name FROM proposals WHERE id = r.origin) AS from_name FROM preferences r
     WHERE proposal_id IS NULL OR proposal_id = ? ORDER BY proposal_id IS NOT NULL, id`,
    proposalId,
  )
  const out = new Map<string, PrefRow>()
  for (const r of rows) {
    const v = JSON.parse(r.value)
    if (r.key === 'contact_map') for (const [t, who] of Object.entries(v)) out.set('c:' + t.toLowerCase(), { ...r, value: { [t]: who } })
    else out.set(r.key === 'wording' ? 'w:' + r.id : r.key, { ...r, value: v })
  }
  return [...out.values()]
}

export function prefsFor(proposalId: number | null): Prefs {
  const p: Prefs = structuredClone(DEFAULTS)
  for (const r of effective(proposalId)) {
    if (r.key === 'contact_map') Object.assign(p.contact_map, r.value)
    else if (r.key === 'wording') p.wording.push(r.value)
    else (p as any)[r.key] = r.value
  }
  return p
}

/** Saves one preference. Saying the same thing again in the same scope replaces the old row, so Undo never resurrects a stale value. */
export function savePref(proposalId: number | null, key: keyof Prefs, value: unknown, origin: number | null = null) {
  const same = all<{ id: number; value: string }>('SELECT id, value FROM preferences WHERE key = ? AND proposal_id IS ?', key, proposalId)
  for (const r of same) {
    const old = JSON.parse(r.value)
    if (key === 'contact_map') {
      const mine = new Set(Object.keys(value as object).map((t) => t.toLowerCase()))
      const keep = Object.fromEntries(Object.entries(old).filter(([t]) => !mine.has(t.toLowerCase())))
      if (Object.keys(keep).length) run('UPDATE preferences SET value = ? WHERE id = ?', JSON.stringify(keep), r.id)
      else run('DELETE FROM preferences WHERE id = ?', r.id)
    } else if (key !== 'wording' || old === value) run('DELETE FROM preferences WHERE id = ?', r.id)
  }
  if (key === 'as_of' && value === null) return 0 // "Today" clears the demo clock instead of storing a null
  return Number(run('INSERT INTO preferences (proposal_id, key, value, origin) VALUES (?, ?, ?, ?)', proposalId, key, JSON.stringify(value), origin).lastInsertRowid)
}

// ---- implicit learning for the suggestion chips only (never touches the brief) ----
export const STARTERS = ['What could knock us out?', 'What changed in the addendum?', 'Put Deal Desk terms above buying groups']
const MAX_LEN = 200
const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()

/** Step 1, store: peer = Daniel, session = the proposal. Then derive. Skips very short or tool-ish text. */
export function logChat(proposalId: number | null, text: string): boolean {
  const t = text.trim().slice(0, MAX_LEN)
  if (t.length < 12 || norm(t).split(' ').length < 3 || /^[{[<]/.test(t)) return false
  const { lastInsertRowid } = run('INSERT INTO chat_log (proposal_id, text) VALUES (?, ?)', proposalId, t)
  derive(proposalId ?? 0, t, Number(lastInsertRowid))
  return true
}

/** Step 2, deriver: message -> observation (normalised topic, count, last seen). Dumb on purpose; a model-based deriver can replace this one function. */
function derive(proposalId: number, text: string, msgId: number) {
  run(
    `INSERT INTO chat_obs (key, proposal_id, text, count, last_id) VALUES (?, ?, ?, 1, ?)
     ON CONFLICT (key, proposal_id) DO UPDATE SET count = count + 1, last_id = excluded.last_id, text = excluded.text`,
    norm(text), proposalId, text, msgId,
  )
}

/** Step 3, query ("what should I suggest first?"): most asked, then asked on this proposal, then most recent; padded with the defaults up to n. */
export function topSuggestions(n = 3, proposalId?: number): { suggestions: string[]; learned: number } {
  const rows = all<{ text: string }>(
    `SELECT (SELECT text FROM chat_obs o WHERE o.key = t.key ORDER BY last_id DESC LIMIT 1) AS text
     FROM chat_obs t GROUP BY key
     ORDER BY SUM(count) DESC, SUM(CASE WHEN proposal_id = ? THEN count ELSE 0 END) DESC, MAX(last_id) DESC LIMIT ?`,
    proposalId ?? -1, n,
  )
  const learned = rows.map((r) => r.text)
  const have = new Set(learned.map(norm))
  return { suggestions: [...learned, ...STARTERS.filter((d) => !have.has(norm(d)))].slice(0, n), learned: learned.length }
}
export const clearChat = () => (run('DELETE FROM chat_log'), run('DELETE FROM chat_obs'))
