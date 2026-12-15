// "Reset" forgets what one AE taught or ticked and keeps their deals; nobody else is touched. No API key.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'reset-'))
const { all, run, savePref, logChat, resetUser } = await import('./db.ts')
const count = (t: string, u: number) => all<{ n: number }>(`SELECT COUNT(*) n FROM ${t} WHERE user_id = ?`, u)[0].n

test('reset clears one AE only and keeps deals and the demo date', () => {
  for (const u of [1, 2]) {
    const pid = Number(run('INSERT INTO proposals (user_id, name, status) VALUES (?, ?, ?)', u, 'Acme Co', 'ready').lastInsertRowid)
    savePref(u, null, 'as_of', '2026-11-26')
    savePref(u, null, 'wording', 'terminate -> cancel')
    logChat(u, pid, 'What are the payment terms?')
    run("INSERT INTO fact_feedback (user_id, proposal_id, ref, verdict, snapshot) VALUES (?, ?, 'c1', 'correct', '{}')", u, pid)
    run("INSERT INTO tasks (proposal_id, key, done) VALUES (?, 'deadline:x', 1)", pid)
  }
  const epoch = (u: number) => all<{ e: number }>('SELECT chat_epoch e FROM users WHERE id = ?', u)[0].e
  const [e1, e2] = [epoch(1), epoch(2)]
  resetUser(1)
  assert.equal(epoch(1), e1 + 1) // a new chat thread for Daniel
  assert.equal(epoch(2), e2)
  assert.deepEqual(all<{ key: string }>('SELECT key FROM preferences WHERE user_id = 1').map((r) => r.key), ['as_of'])
  for (const t of ['chat_log', 'chat_obs', 'fact_feedback']) assert.equal(count(t, 1), 0, t)
  assert.equal(all<{ n: number }>('SELECT COUNT(*) n FROM tasks t JOIN proposals p ON p.id = t.proposal_id WHERE p.user_id = 1')[0].n, 0)
  assert.equal(count('proposals', 1), 1)
  // user 2 untouched
  assert.equal(count('preferences', 2), 2)
  for (const t of ['chat_log', 'chat_obs', 'fact_feedback', 'proposals']) assert.equal(count(t, 2), 1, t)
})
