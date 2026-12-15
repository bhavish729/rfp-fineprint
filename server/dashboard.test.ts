import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dashboard } from './dashboard.ts'

// dashboard() only reads a brief, so these are hand-made briefs: no database, no clock.
const D = 86_400_000
const T0 = Date.UTC(2026, 10, 26, 14) // the demo "as of" moment
const src = [{ where: 'RFP §5.1', quote: 'q', ok: true }]
const ms = (name: string, days: number, o: any = {}) => ({
  key: `deadline:${name}`, name, at: T0 + days * D, days, passed: days < 0, vendor_action: true, done: false,
  ae: `d${days}`, client: `c${days}`, moved_from: null, src, ...o,
})
const brief = (timeline: any[], o: any = {}): any => ({
  as_of: '2026-11-26',
  zones: { ae: { label: 'ET' }, client: { label: 'CT' } },
  buyer: { buying: 'Things' },
  timeline,
  do_next: timeline.find((t) => !t.passed && t.vendor_action && !t.done) ?? null,
  watch: [],
  questions: [],
  terms: [],
  groups: [],
  fit: { met: 0, total: 0, assessed: 0, items: [] },
  ...o,
})
const ko = (id: string, status: string) => ({ id, status, text: id, priority: 'Mandatory', src })

test('merged deadlines: overdue vendor actions first, then soonest first, ticked past ones last; buyer history dropped', () => {
  const r = dashboard([
    { id: 1, name: 'Acme', brief: brief([ms('Intent', -13), ms('Questions', 4), ms('Published', 9, { vendor_action: false }), ms('Old buyer date', -5, { vendor_action: false }), ms('Ticked', -2, { done: true })]) },
    { id: 3, name: 'Globex', brief: brief([ms('Addendum', 2), ms('Missed', -1)]) },
  ])
  assert.deepEqual(r.deadlines.map((d) => d.name), ['Intent', 'Missed', 'Addendum', 'Questions', 'Published', 'Ticked'])
  assert.deepEqual(r.deadlines.filter((d) => d.overdue).map((d) => d.deal.name), ['Acme', 'Globex'])
  assert.equal(r.deadlines.at(-1)!.done, true) // stays listed so the tick can be undone
  assert.equal(r.deadlines[0].zones.client, 'CT')
  assert.equal(r.deadlines[0].src, src) // every deadline keeps its source
})

test('a ticked-off overdue action stops being overdue; a date the documents disagree on is marked', () => {
  const b = brief([ms('Intent', -13, { done: true }), ms('Questions', 3)], { watch: [{ conflict: true, text: 'Questions: the documents give 2 different dates', src }] })
  const r = dashboard([{ id: 1, name: 'Acme', brief: b }])
  assert.equal(r.deals[0].overdue, 0)
  assert.equal(r.deals[0].attention.level, 'soon')
  assert.equal(r.deadlines.find((d) => d.name === 'Questions')!.conflict, true)
  assert.equal(r.deadlines.find((d) => d.name === 'Intent')!.conflict, false)
})

test('per-deal call: never read missing capability data as a no-win, never red', () => {
  const fit = (items: any[], assessed: number) => ({ met: items.filter((k) => k.status === 'Met').length, total: items.length, assessed, items })
  const r = dashboard([
    { id: 1, name: 'A', brief: brief([ms('x', 5)], { fit: fit([ko('1', 'Met'), ko('2', 'Check')], 2) }) },
    { id: 2, name: 'B', brief: brief([ms('x', 5)], { fit: fit([ko('1', 'Check'), ko('2', 'Check')], 0) }) },
    { id: 3, name: 'C', brief: brief([ms('x', 5)], { fit: fit([ko('1', 'Met')], 1) }) },
    { id: 4, name: 'D', brief: brief([ms('x', 5)]) },
  ])
  const by = Object.fromEntries(r.deals.map((d) => [d.name, d.fit]))
  assert.deepEqual([by.A.tone, by.A.label, by.A.checks.map((c) => c.id)], ['amber', 'Check 1 before bidding', ['2']])
  assert.deepEqual([by.B.tone, by.B.label], ['grey', 'Not assessed'])
  assert.deepEqual([by.C.tone, by.C.label], ['green', 'All knock-outs met'])
  assert.deepEqual([by.D.tone, by.D.label], ['grey', 'No knock-outs found'])
  assert.equal(by.A.checks[0].src, src)
})

test('per-deal signals, and the deal that needs him first', () => {
  const r = dashboard([
    { id: 1, name: 'Later', brief: brief([ms('Q', 20)]) },
    { id: 2, name: 'Soon', brief: brief([ms('Q', 1)], { questions: [{ done: false }, { done: true }, { done: false }], terms: [{}, {}], groups: [{}], watch: [{ conflict: true, text: 'c', src }, { text: 'w', src }] }) },
    { id: 3, name: 'Overdue', brief: brief([ms('Intent', -3), ms('Q', 30)]) },
    { id: 4, name: 'Nothing', brief: brief([]) },
  ])
  assert.deepEqual(r.deals.map((d) => d.name), ['Overdue', 'Soon', 'Later', 'Nothing'])
  const [over, soon, , none] = r.deals
  assert.deepEqual([over.attention.level, over.attention.why], ['now', '1 vendor deadline passed, not marked done'])
  assert.deepEqual([soon.attention.level, soon.attention.why], ['now', 'Q tomorrow'])
  assert.deepEqual([soon.open_questions, soon.deal_desk_terms, soon.buying_groups, soon.conflicts.length], [2, 2, 1, 1])
  assert.equal(soon.conflicts[0].src, src)
  assert.equal(none.next, null)
  assert.equal(none.attention.why, 'No vendor deadlines left')
  assert.equal(dashboard([]).as_of, null)
})
