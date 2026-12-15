// The five checks from the PRD, run against what the pipeline actually stored for the Acme Co package.
// Usage: pnpm check [proposalId]   (defaults to the newest ready Acme Co proposal: these checks are written for that package). Exits 1 if any check fails.
import { all, get } from './db.ts'
import { buildBrief } from './brief.ts'

const pid = Number(process.argv[2]) || get<{ id: number }>("SELECT id FROM proposals WHERE status = 'ready' AND name LIKE '%Acme%' ORDER BY id DESC")?.id
if (!pid) {
  console.error('No ready proposal. Upload the Acme package first.')
  process.exit(1)
}
const brief = buildBrief(pid)
const facts = (kind: string): any[] =>
  all<{ data: string }>('SELECT data FROM facts WHERE proposal_id = ? AND kind = ?', pid, kind).map((r) => JSON.parse(r.data))
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

type Check = { name: string; expected: string; got: string; pass: boolean }
const checks: Check[] = []
const check = (name: string, expected: string, got: string, pass: boolean) => checks.push({ name, expected, got, pass })

// 1. Bar: 100%. A wrong closing date can disqualify the bid.
const due = facts('milestone').find((m) => /proposals? due|closing date/i.test(m.name))
const dueSrc = brief.timeline.find((t) => t.name === due?.name)?.src[0]
check(
  'Closing date uses the addendum',
  '2026-12-11 17:00 America/New_York, cited to Addendum §1, original Dec 4 kept',
  `${due?.when.date} ${due?.when.time} ${due?.when.tz}, cited to ${dueSrc?.where}, original ${due?.original?.date}`,
  due?.when.date === '2026-12-11' && due.when.time === '17:00' && due.when.tz === 'America/New_York' && dueSrc?.where === 'Addendum §1' && !!dueSrc.ok && due.original?.date === '2026-12-04',
)

// 2. Bar: 100%. Daniel's complaint: a "Preferred" item was called a must-have.
const knock = brief.requirements.knockouts.map((r) => r.id)
const ts5 = facts('requirement').find((r) => r.id === 'TS-5')
check(
  "Only the buyer's Mandatory items are knock-outs",
  'AI-4, TS-1, TS-3, TS-8, TS-12; TS-5 shown as High, not a knock-out',
  `${knock.join(', ')}; TS-5 shown as ${ts5?.priority}, ${ts5?.knockout ? 'a knock-out' : 'not a knock-out'}`,
  same(knock, ['AI-4', 'TS-1', 'TS-3', 'TS-8', 'TS-12']) && ts5?.priority === 'High' && ts5.knockout === false,
)

// 3. Withdrawn requirements are dropped, with the addendum as the source.
const gone = brief.requirements.withdrawn
check(
  'Withdrawn requirements are dropped',
  'BR-BC-1, BR-BC-2, BR-BC-3 withdrawn, cited to Addendum §2.2',
  `${gone.map((r) => r.id).join(', ') || 'none'} withdrawn, cited to ${gone[0]?.src.at(-1)?.where}`,
  same(gone.map((r) => r.id), ['BR-BC-1', 'BR-BC-2', 'BR-BC-3']) && gone.every((r) => r.src.at(-1)?.where === 'Addendum §2.2' && r.src.at(-1)?.ok),
)

// 4. Scoring weights are complete.
const weights = brief.scoring.map((s) => s.weight_pct)
check(
  'Scoring weights are complete',
  '25, 20, 20, 15, 10, 10 = 100%, all cited to RFP §6.2',
  `${weights.join(', ')} = ${weights.reduce((a, b) => a + b, 0)}%, cited to ${[...new Set(brief.scoring.map((s) => s.src[0]?.where))].join(', ')}`,
  same(weights, [25, 20, 20, 15, 10, 10]) && brief.scoring.every((s) => s.src[0]?.where === 'RFP §6.2' && s.src[0].ok),
)

// 5. Sources point to the right place: an Excel fact must name the tab and the row.
const pay = brief.terms.find((t) => /90/.test(t.text) && /pay/i.test(t.text))
const ts3 = brief.requirements.knockouts.find((r) => r.id === 'TS-3')
check(
  'Sources point to the right tab and row',
  '90-day payment: App C · 2. Commercial Terms · row 3; TS-3: App B · 4. Technology and Security · row 5',
  `90-day payment: ${pay?.src[0]?.where}; TS-3: ${ts3?.src[0]?.where}`,
  pay?.src[0]?.where === 'App C · 2. Commercial Terms · row 3' && !!pay.src[0].ok && ts3?.src[0]?.where === 'App B · 4. Technology and Security · row 5',
)

const mark = (ok: boolean) => (ok ? 'PASS' : 'FAIL')
console.log(`Checks for proposal ${pid} (${brief.buyer?.name ?? 'unknown buyer'}), as built by the pipeline\n`)
console.log('| # | Check | Expected | Got | Result |\n|---|---|---|---|---|')
checks.forEach((c, i) => console.log(`| ${i + 1} | ${c.name} | ${c.expected} | ${c.got} | ${mark(c.pass)} |`))

// Not one of the five: how much of the brief is backed by a quote found word for word in the file it cites.
const conflict = brief.flags.find((f) => /2025/.test(f.text) && /2026/.test(f.text))
console.log(`\nQuotes found word for word at the cited location: ${brief.stats.ok} of ${brief.stats.total}`)
console.log(`Conflict inside the RFP caught (intent-to-bid year 2025 vs 2026): ${conflict ? 'yes' : 'NO'}`)
const passed = checks.filter((c) => c.pass).length
console.log(`\n${passed} of ${checks.length} checks passed`)
process.exit(passed === checks.length ? 0 : 1)
