import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// a throwaway database, never data/app.db
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'prefs-'))
const { run, prefsFor, effective, savePref, DEFAULTS } = await import('./db.ts')
const { buildBrief } = await import('./brief.ts')

run("INSERT INTO proposals (id, name, status) VALUES (1, 'Acme Co', 'ready'), (2, 'Globex', 'ready')")

test('what he teaches on one proposal carries to the next, with where it came from', () => {
  assert.equal(prefsFor(1, 2).contact_map.Security, DEFAULTS.contact_map.Security) // nothing learned yet
  savePref(1, null, 'contact_map', { Security: 'Priya Nair' }, 1)
  savePref(1, null, 'deal_order', ['team', 'terms', 'groups'], 1)
  savePref(1, null, 'wording', 'Say vendor, not supplier', 1)
  const p = prefsFor(1, 2)
  assert.equal(p.contact_map.Security, 'Priya Nair')
  assert.equal(p.contact_map.Privacy, 'Person C') // untouched topics keep their default
  assert.deepEqual(p.deal_order, ['team', 'terms', 'groups'])
  assert.deepEqual(p.wording, ['Say vendor, not supplier'])
  const l = buildBrief(2).learned
  assert.equal(l.length, 3)
  assert.ok(l.every((x) => x.carried && x.from === 'Acme Co'))
  assert.equal(l.find((x) => x.what.startsWith('Security'))!.was, 'Person B')
})

test('merge: this brief overrides every brief, a repeat replaces, other topics are kept, undo goes back', () => {
  savePref(1, 2, 'contact_map', { Security: 'Sam Lee' }, 2)
  assert.equal(prefsFor(1, 2).contact_map.Security, 'Sam Lee')
  assert.equal(prefsFor(1, 1).contact_map.Security, 'Priya Nair') // this-brief-only does not leak
  savePref(1, null, 'deal_order', ['terms', 'team', 'groups'], 1)
  assert.equal(effective(1, null).filter((r) => r.key === 'deal_order').length, 1) // replaced, not stacked
  savePref(1, null, 'contact_map', { privacy: 'Ana Ruiz' }, 1) // topic match ignores case
  assert.equal(prefsFor(1, 1).contact_map.Privacy, 'Person C')
  assert.equal(prefsFor(1, 1).contact_map.privacy, 'Ana Ruiz')
  assert.equal(prefsFor(1, 1).contact_map.Security, 'Priya Nair') // the earlier topic survived the second save
  const own = effective(1, 2).find((r) => r.proposal_id === 2)!
  run('DELETE FROM preferences WHERE id = ?', own.id)
  assert.equal(prefsFor(1, 2).contact_map.Security, 'Priya Nair')
})

test('facts and buyer labels are not learnable keys', () => {
  assert.deepEqual(Object.keys(DEFAULTS).sort(), ['as_of', 'contact_map', 'deal_order', 'tz_ae', 'tz_client', 'wording'])
})

test('wording swaps rewrite prose, never quotes, labels or the buyer name', async () => {
  const { swap, applySwaps } = await import('./brief.ts')
  assert.deepEqual(swap('Say vendor, not supplier'), ['supplier', 'vendor'])
  assert.deepEqual(swap('supplier -> vendor'), ['supplier', 'vendor'])
  assert.deepEqual(swap('Use vendor instead of supplier.'), ['supplier', 'vendor'])
  assert.equal(swap('Keep it short and friendly'), null)
  assert.equal(applySwaps('Suppliers must sign. Supplier Inc is our buyer.', [['supplier', 'vendor']], 'Supplier Inc'), 'Vendors must sign. Supplier Inc is our buyer.')
  run("INSERT INTO facts (proposal_id, kind, data) VALUES (2, 'term', ?)", JSON.stringify({ owner: 'Legal', text: 'The supplier is liable.', src: [{ ref: 'x', quote: 'The supplier is liable.' }] }))
  const t = buildBrief(2).terms[0]
  assert.equal(t.text, 'The vendor is liable.')
  assert.equal(t.src[0].quote, 'The supplier is liable.') // the buyer's own words stay verbatim
})

test('client zone: what he said, else the buyer\'s own zone, else the default; as_of is a clock, not a lesson', () => {
  run("INSERT INTO facts (proposal_id, kind, data) VALUES (2, 'milestone', ?)", JSON.stringify({ name: 'Q&A', vendor_action: true, when: { date: '2026-12-01', time: '12:00', tz: 'America/Chicago', as_written: 'Dec 1' }, src: [] }))
  assert.equal(buildBrief(2).zones.client.tz, 'America/Chicago') // from the RFP
  assert.equal(buildBrief(2).zones.client.from_rfp, true)
  assert.equal(buildBrief(1).zones.client.tz, DEFAULTS.tz_client) // no buyer zone known: old default
  savePref(1, 2, 'tz_client', 'Europe/London', 2)
  assert.equal(buildBrief(2).zones.client.tz, 'Europe/London') // said it, this brief only
  assert.equal(buildBrief(1).zones.client.tz, DEFAULTS.tz_client)
  const n = buildBrief(2).learned.length
  savePref(1, null, 'as_of', '2026-01-01', 1)
  assert.equal(buildBrief(2).as_of_fixed, true)
  assert.equal(buildBrief(2).learned.length, n) // never listed as learned
  savePref(1, null, 'as_of', null)
  assert.equal(buildBrief(2).as_of_fixed, false)
})
