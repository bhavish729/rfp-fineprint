// Each AE sees only their own data: the self-learning loop is isolated per account executive. No API key.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// An old database: the schema from before users, with Daniel's rows in it. db.ts must migrate it on import.
const dir = mkdtempSync(join(tmpdir(), 'personas-'))
process.env.DATA_DIR = dir
const old = new DatabaseSync(join(dir, 'app.db'))
old.exec(`
  CREATE TABLE proposals (id INTEGER PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'processing', steps TEXT NOT NULL DEFAULT '[]', error TEXT, skipped TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE preferences (id INTEGER PRIMARY KEY, proposal_id INTEGER, key TEXT NOT NULL, value TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE chat_log (id INTEGER PRIMARY KEY, proposal_id INTEGER, text TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE chat_obs (key TEXT NOT NULL, proposal_id INTEGER NOT NULL, text TEXT NOT NULL, count INTEGER NOT NULL, last_id INTEGER NOT NULL, PRIMARY KEY (key, proposal_id));
  CREATE TABLE fact_feedback (id INTEGER PRIMARY KEY, proposal_id INTEGER NOT NULL, ref TEXT NOT NULL, fact_id INTEGER, verdict TEXT NOT NULL, right_locator TEXT, note TEXT, snapshot TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  INSERT INTO proposals (id, name, status) VALUES (1, 'Acme Co', 'ready'), (3, 'Globex', 'ready');
  INSERT INTO preferences (proposal_id, key, value) VALUES (NULL, 'wording', '"Say vendor, not supplier"');
  INSERT INTO chat_log (proposal_id, text) VALUES (1, 'Who is the security contact?');
  INSERT INTO chat_obs VALUES ('who is the security contact', 1, 'Who is the security contact?', 2, 1);
  INSERT INTO fact_feedback (proposal_id, ref, verdict, snapshot) VALUES (1, 'c1', 'correct', '{}');`)
old.close()

const { all, run, migrate, effective, prefsFor, savePref, logChat, topSuggestions, STARTERS } = await import('./db.ts')
const { buildBrief } = await import('./brief.ts')
const { source } = await import('./source.ts')
const { metrics } = await import('./metrics.ts')
const n = (sql: string) => all<{ n: number }>(sql)[0].n

test('migration: three AEs at Orbit; every old row goes to Daniel; running it again changes nothing', () => {
  assert.deepEqual(all<{ name: string }>('SELECT name FROM organizations').map((o) => o.name), ['Orbit'])
  assert.deepEqual(all<{ name: string }>('SELECT name FROM users ORDER BY id').map((u) => u.name), ['Daniel Ortiz', 'Marisol Vance', 'Theo Brandt'])
  const mine = () => ['proposals', 'preferences', 'chat_log', 'chat_obs', 'fact_feedback'].map((t) => [t, n(`SELECT COUNT(*) n FROM ${t} WHERE user_id = 1`), n(`SELECT COUNT(*) n FROM ${t}`)])
  const before = JSON.stringify(mine())
  assert.deepEqual(mine().map(([, d, total]) => Number(d) === Number(total) && Number(d) > 0), [true, true, true, true, true])
  migrate()
  migrate()
  assert.equal(JSON.stringify(mine()), before)
  assert.equal(n('SELECT COUNT(*) n FROM users'), 3)
  assert.equal(all<{ name: string }>('PRAGMA table_info(chat_obs)').filter((c) => c.name === 'user_id').length, 1)
})

test('a preference Daniel saved is not returned for another AE; "every brief" means every brief of that user', () => {
  run("INSERT INTO proposals (id, user_id, name, status) VALUES (10, 2, 'Initech', 'ready')")
  savePref(1, null, 'contact_map', { Security: 'Priya Nair' }, 1)
  assert.equal(prefsFor(1, 3).contact_map.Security, 'Priya Nair')
  assert.equal(prefsFor(2, 10).contact_map.Security, 'Person B')
  assert.deepEqual(prefsFor(2, 10).wording, [])
  assert.equal(effective(2, 10).length, 0)
  assert.deepEqual(buildBrief(10).learned, []) // the brief reads its owner's preferences
  assert.equal(buildBrief(3).learned.length, 2)
})

test("tz_ae defaults from the user's own zone; a saved one still wins", () => {
  assert.equal(prefsFor(1, null).tz_ae, 'America/New_York')
  assert.equal(prefsFor(2, null).tz_ae, 'America/Chicago')
  savePref(2, null, 'tz_ae', 'Europe/London')
  assert.equal(prefsFor(2, null).tz_ae, 'Europe/London')
  assert.equal(prefsFor(3, null).tz_ae, 'America/Los_Angeles')
})

test("Daniel's chat chips do not appear for another AE, and clearing is per user", () => {
  logChat(1, 1, 'Who owns the penetration test report?')
  logChat(1, 1, 'Who owns the penetration test report?')
  assert.equal(topSuggestions(1).learned, 2) // the migrated one and the new one
  assert.deepEqual(topSuggestions(2), { suggestions: STARTERS, learned: 0 })
  logChat(2, null, 'What is the renewal date here?')
  assert.equal(topSuggestions(2).suggestions[0], 'What is the renewal date here?')
  assert.ok(!topSuggestions(1).suggestions.includes('What is the renewal date here?'))
})

test('another AE gets 404 for a proposal that is not theirs, and 401 with no user', async () => {
  const as = (uid: number | null, url: string, init: RequestInit = {}) => source.request(url, { ...init, headers: uid ? { 'x-user-id': String(uid), 'content-type': 'application/json', ...init.headers } : {} })
  assert.equal((await as(1, '/api/proposals/1/cite?where=x&quote=y')).status, 200)
  assert.equal((await as(2, '/api/proposals/1/cite?where=x&quote=y')).status, 404)
  assert.equal((await as(2, '/api/proposals/1/source/c1')).status, 404)
  assert.equal((await as(2, '/api/proposals/1/files/1/raw')).status, 404)
  assert.equal((await as(2, '/api/proposals/1/feedback', { method: 'POST', body: '{}' })).status, 404)
  assert.equal((await as(null, '/api/proposals/1/cite?where=x&quote=y')).status, 401)
  assert.equal((await as(99, '/api/proposals/1/cite?where=x&quote=y')).status, 401)
})

test('feedback and its export and counts are per user', async () => {
  const as = (uid: number, url: string) => source.request(url, { headers: { 'x-user-id': String(uid) } })
  assert.equal((await (await as(1, '/api/feedback/export')).json()).length, 1)
  assert.deepEqual(await (await as(2, '/api/feedback/export')).json(), [])
  assert.deepEqual(await (await as(2, '/api/feedback/export?proposal=1')).json(), [])
  assert.equal(metrics(1).feedback?.correct, 1)
  assert.equal(metrics(2).feedback?.correct, 0)
})
