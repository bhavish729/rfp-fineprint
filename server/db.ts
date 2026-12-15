import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'

export const DATA_DIR = process.env.DATA_DIR ?? 'data'
mkdirSync(DATA_DIR, { recursive: true })

export const db = new DatabaseSync(`${DATA_DIR}/app.db`)
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS organizations (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, name TEXT NOT NULL, title TEXT NOT NULL, photo_url TEXT NOT NULL, tz TEXT NOT NULL);
  -- user_id DEFAULT 1 (Daniel) is what the migration gives rows that predate users; every route passes the real one
  CREATE TABLE IF NOT EXISTS proposals (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL DEFAULT 1, name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'processing',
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
  -- proposal_id NULL means "remember for every brief of this user"
  CREATE TABLE IF NOT EXISTS preferences (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL DEFAULT 1, proposal_id INTEGER, key TEXT NOT NULL, value TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  -- each AE's own chat messages, local only; they only ever reorder that AE's starter chips
  CREATE TABLE IF NOT EXISTS chat_log (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL DEFAULT 1, proposal_id INTEGER, text TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  -- the "deriver" output: one observation per (question topic, proposal) with a count and last-seen
  CREATE TABLE IF NOT EXISTS chat_obs (
    key TEXT NOT NULL, user_id INTEGER NOT NULL DEFAULT 1, proposal_id INTEGER NOT NULL, text TEXT NOT NULL, count INTEGER NOT NULL, last_id INTEGER NOT NULL,
    PRIMARY KEY (key, user_id, proposal_id));
  -- Chunk refs and fact ids are rebuilt on every re-read, so each row keeps a snapshot of what the AE was looking at.
  CREATE TABLE IF NOT EXISTS fact_feedback (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL DEFAULT 1, proposal_id INTEGER NOT NULL, ref TEXT NOT NULL, fact_id INTEGER,
    verdict TEXT NOT NULL, right_locator TEXT, note TEXT, snapshot TEXT NOT NULL,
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

const cols = (t: string) => all<{ name: string }>(`PRAGMA table_info(${t})`).map((c) => c.name)

/** Idempotent: runs on every start. Older databases gain the columns; everything that predates users goes to Daniel (id 1). */
export function migrate() {
  // older databases lack `origin`: the proposal the AE was looking at when they said it
  if (!cols('preferences').includes('origin')) db.exec('ALTER TABLE preferences ADD COLUMN origin INTEGER')
  // where each file sat in the uploaded zip, so the source viewer can show the package's own folders
  if (!cols('files').includes('folder')) db.exec("ALTER TABLE files ADD COLUMN folder TEXT NOT NULL DEFAULT ''")
  // bumped by Reset: the chat thread id includes it, so the AE's next chat starts empty
  if (!cols('users').includes('chat_epoch')) db.exec('ALTER TABLE users ADD COLUMN chat_epoch INTEGER NOT NULL DEFAULT 0')
  for (const t of ['proposals', 'preferences', 'chat_log', 'fact_feedback'])
    if (!cols(t).includes('user_id')) db.exec(`ALTER TABLE ${t} ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1`)
  // user_id joins chat_obs's primary key, which SQLite can only change by rebuilding the table
  if (!cols('chat_obs').includes('user_id'))
    db.exec(`BEGIN;
      CREATE TABLE chat_obs_new (key TEXT NOT NULL, user_id INTEGER NOT NULL DEFAULT 1, proposal_id INTEGER NOT NULL, text TEXT NOT NULL, count INTEGER NOT NULL, last_id INTEGER NOT NULL, PRIMARY KEY (key, user_id, proposal_id));
      INSERT INTO chat_obs_new (key, user_id, proposal_id, text, count, last_id) SELECT key, 1, proposal_id, text, count, last_id FROM chat_obs;
      DROP TABLE chat_obs; ALTER TABLE chat_obs_new RENAME TO chat_obs; COMMIT`)
  db.exec(`INSERT OR IGNORE INTO organizations (id, name) VALUES (1, 'Orbit');
    INSERT OR IGNORE INTO users (id, org_id, name, title, photo_url, tz) VALUES
      (1, 1, 'Daniel Ortiz', 'Senior Account Executive, Financial Services', '/avatars/daniel.svg', 'America/New_York'),
      (2, 1, 'Marisol Vance', 'Account Executive, Healthcare', '/avatars/marisol.svg', 'America/Chicago'),
      (3, 1, 'Theo Brandt', 'Account Executive, Retail', '/avatars/theo.svg', 'America/Los_Angeles')`)
}
migrate()

export type User = { id: number; org_id: number; name: string; title: string; photo_url: string; tz: string; chat_epoch: number }
export const userById = (id: number) => get<User>('SELECT * FROM users WHERE id = ?', id)
/** Who owns this proposal; the brief and the pipeline read that person's preferences. */
export const ownerOf = (pid: number) => get<{ user_id: number }>('SELECT user_id FROM proposals WHERE id = ?', pid)?.user_id ?? 1

export type PrefRow = { id: number; proposal_id: number | null; key: keyof Prefs; value: any; origin: number | null; created_at: string; from_name: string | null }

/** What is in force for this user on this proposal: their every-brief rows, then the proposal's own, oldest first, later wins per key (per topic for contacts). Wording rules all stay. */
export function effective(userId: number, proposalId: number | null): PrefRow[] {
  const rows = all<PrefRow & { value: string }>(
    `SELECT r.*, (SELECT name FROM proposals WHERE id = r.origin) AS from_name FROM preferences r
     WHERE user_id = ? AND (proposal_id IS NULL OR proposal_id = ?) ORDER BY proposal_id IS NOT NULL, id`,
    userId, proposalId,
  )
  const out = new Map<string, PrefRow>()
  for (const r of rows) {
    const v = JSON.parse(r.value)
    if (r.key === 'contact_map') for (const [t, who] of Object.entries(v)) out.set('c:' + t.toLowerCase(), { ...r, value: { [t]: who } })
    else out.set(r.key === 'wording' ? 'w:' + r.id : r.key, { ...r, value: v })
  }
  return [...out.values()]
}

export function prefsFor(userId: number, proposalId: number | null): Prefs {
  const p: Prefs = structuredClone(DEFAULTS)
  p.tz_ae = userById(userId)?.tz ?? p.tz_ae // the AE's own zone, unless they saved another
  for (const r of effective(userId, proposalId)) {
    if (r.key === 'contact_map') Object.assign(p.contact_map, r.value)
    else if (r.key === 'wording') p.wording.push(r.value)
    else (p as any)[r.key] = r.value
  }
  return p
}

/** Saves one preference. Saying the same thing again in the same scope replaces the old row, so Undo never resurrects a stale value. */
export function savePref(userId: number, proposalId: number | null, key: keyof Prefs, value: unknown, origin: number | null = null) {
  const same = all<{ id: number; value: string }>('SELECT id, value FROM preferences WHERE key = ? AND user_id = ? AND proposal_id IS ?', key, userId, proposalId)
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
  return Number(run('INSERT INTO preferences (user_id, proposal_id, key, value, origin) VALUES (?, ?, ?, ?, ?)', userId, proposalId, key, JSON.stringify(value), origin).lastInsertRowid)
}

// ---- implicit learning for the suggestion chips only (never touches the brief) ----
export const STARTERS = ['What could knock us out?', 'What changed in the addendum?', 'Put Deal Desk terms above buying groups']
const MAX_LEN = 200
const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()

/** Step 1, store: peer = the AE, session = the proposal. Then derive. Skips very short or tool-ish text. */
export function logChat(userId: number, proposalId: number | null, text: string): boolean {
  const t = text.trim().slice(0, MAX_LEN)
  if (t.length < 12 || norm(t).split(' ').length < 3 || /^[{[<]/.test(t)) return false
  const { lastInsertRowid } = run('INSERT INTO chat_log (user_id, proposal_id, text) VALUES (?, ?, ?)', userId, proposalId, t)
  derive(userId, proposalId ?? 0, t, Number(lastInsertRowid))
  return true
}

/** Step 2, deriver: message -> observation (normalised topic, count, last seen). Dumb on purpose; a model-based deriver can replace this one function. */
function derive(userId: number, proposalId: number, text: string, msgId: number) {
  run(
    `INSERT INTO chat_obs (key, user_id, proposal_id, text, count, last_id) VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT (key, user_id, proposal_id) DO UPDATE SET count = count + 1, last_id = excluded.last_id, text = excluded.text`,
    norm(text), userId, proposalId, text, msgId,
  )
}

/** Step 3, query ("what should I suggest first?"): most asked, then asked on this proposal, then most recent; padded with the defaults up to n. */
export function topSuggestions(userId: number, n = 3, proposalId?: number): { suggestions: string[]; learned: number } {
  const rows = all<{ text: string }>(
    `SELECT (SELECT text FROM chat_obs o WHERE o.key = t.key AND o.user_id = t.user_id ORDER BY last_id DESC LIMIT 1) AS text
     FROM chat_obs t WHERE user_id = ? GROUP BY key
     ORDER BY SUM(count) DESC, SUM(CASE WHEN proposal_id = ? THEN count ELSE 0 END) DESC, MAX(last_id) DESC LIMIT ?`,
    userId, proposalId ?? -1, n,
  )
  const learned = rows.map((r) => r.text)
  const have = new Set(learned.map(norm))
  return { suggestions: [...learned, ...STARTERS.filter((d) => !have.has(norm(d)))].slice(0, n), learned: learned.length }
}
export const clearChat = (userId: number) => (run('DELETE FROM chat_log WHERE user_id = ?', userId), run('DELETE FROM chat_obs WHERE user_id = ?', userId))

/** "Reset": forget everything this AE taught or ticked, keep their deals and the demo date. Touches no other user. */
export function resetUser(userId: number) {
  run("DELETE FROM preferences WHERE user_id = ? AND key <> 'as_of'", userId)
  clearChat(userId)
  run('DELETE FROM fact_feedback WHERE user_id = ?', userId)
  run('DELETE FROM tasks WHERE proposal_id IN (SELECT id FROM proposals WHERE user_id = ?)', userId)
  run('UPDATE users SET chat_epoch = chat_epoch + 1 WHERE id = ?', userId) // new chat threads: past conversations are left behind
}
