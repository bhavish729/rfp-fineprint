import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { expandUploads, parsePackage } from './parse.ts'
import { reconcile, verify } from './pipeline.ts'
import { instant } from './brief.ts'
import { build } from '../fixtures/acme-extraction.ts'

async function acme() {
  const { files } = expandUploads([{ name: 'a.zip', bytes: readFileSync(new URL('../fixtures/Acme_Co_RFP.zip', import.meta.url)) }])
  const parsed = await parsePackage(files)
  const text = new Map<string, string>()
  const refOf = new Map<string, string>()
  const reqs: any[] = []
  let n = 0
  for (const f of parsed) {
    const refs = f.chunks.map((c) => {
      const ref = `c${++n}`
      text.set(ref, c.text)
      refOf.set(`${f.label}|${c.loc}`, ref)
      return ref
    })
    for (const r of f.requirements) reqs.push({ ...r, ref: refs[r.chunk] })
  }
  return { text, reqs, x: build((label, loc) => refOf.get(`${label}|${loc}`) ?? 'missing') }
}

test('quotes are checked against the cited chunk', async () => {
  const { text, x } = await acme()
  const tally = verify(x, text)
  assert.equal(tally.ok, tally.total) // the hand-written reading quotes the files exactly
  x.contact_rule.src[0].quote = 'vendors may contact anyone at Acme' // an invented quote
  x.buyer.src[0].ref = 'c99999' // a chunk that does not exist
  const bad = verify(x, text)
  assert.equal(bad.total - bad.ok, 2)
  assert.equal(x.contact_rule.src[0].ok, false)
})

test('addendum wins, conflicts are flagged, labels come from the sheet', async () => {
  const { reqs, x } = await acme()
  const facts = reconcile(x, reqs)
  const of = (kind: string) => facts.filter((f) => f.kind === kind).map((f) => f.data)
  const ms = (name: string) => of('milestone').find((m) => m.name.startsWith(name))

  assert.equal(ms('Proposals due').when.date, '2026-12-11')
  assert.equal(ms('Proposals due').original.date, '2026-12-04')
  assert.match(ms('Proposals due').when.src[0].quote, /December 11/)
  // 2025 vs 2026: flagged, and the brief uses the date that fits the rest of the timetable
  assert.equal(ms('Intent to bid').when.date, '2026-11-13')
  assert.equal(of('flag').length, 1)
  assert.match(of('flag')[0].text, /Intent to bid.*2026.*2025|Intent to bid.*2025.*2026/)

  const knock = of('requirement').filter((r) => r.knockout && !r.withdrawn)
  assert.deepEqual(knock.map((r) => r.id), ['AI-4', 'TS-1', 'TS-3', 'TS-8', 'TS-12'])
  assert.deepEqual(of('requirement').filter((r) => r.withdrawn).map((r) => r.id), ['BR-BC-1', 'BR-BC-2', 'BR-BC-3'])
  const ts5 = of('requirement').find((r) => r.id === 'TS-5')
  assert.deepEqual([ts5.priority, ts5.knockout, ts5.sounds_mandatory], ['High', false, true])

  // with no requirements sheet, pass-or-fail items stated in a document count, but only with a quote that checked out
  x.stated_knockouts = [
    { id: 'M-1', text: 'Vendor must hold SOC 2', src: [{ ref: 'c1', quote: 'Vendor must hold SOC 2', ok: true }] },
    { id: 'M-2', text: 'made up', src: [{ ref: 'c1', quote: 'not in the source', ok: false }] },
  ]
  assert.deepEqual(reconcile(x, []).filter((f) => f.kind === 'requirement').map((f) => [f.data.id, f.data.knockout]), [['M-1', true]])
  assert.equal(reconcile(x, reqs).filter((f) => f.kind === 'requirement' && f.data.id === 'M-1').length, 0) // the sheet wins

  // a withdrawn id that is not in the sheet, and weights that do not add up, are both flagged
  x.withdrawn[0].requirement_ids.push('ZZ-9')
  x.scoring[0].weight_pct = 30
  const flags = reconcile(x, reqs).filter((f) => f.kind === 'flag').map((f) => f.data.text)
  assert.ok(flags.some((t) => /ZZ-9/.test(t)))
  assert.ok(flags.some((t) => /105%/.test(t)))
})

test('time zones: 5:00 PM Eastern on Dec 11 is 3:30 AM in India on Dec 12', () => {
  const at = instant({ date: '2026-12-11', time: '17:00', tz: 'America/New_York' }, 'UTC')!
  assert.equal(new Date(at).toISOString(), '2026-12-11T22:00:00.000Z')
  const ist = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(at)
  assert.equal(ist.replace(/ /g, ' '), 'Dec 12, 3:30 AM')
  // summer time is handled: 5:00 PM Eastern in July is 21:00 UTC
  assert.equal(new Date(instant({ date: '2026-07-01', time: '17:00', tz: 'America/New_York' }, 'UTC')!).toISOString(), '2026-07-01T21:00:00.000Z')
})
