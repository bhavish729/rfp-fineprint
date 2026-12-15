// Builds the brief Daniel reads from stored facts plus his preferences. No model call: same facts in, same brief out.
import { readFileSync } from 'node:fs'
import { all, prefsFor, ZONE_LABELS, type Prefs } from './db.ts'
import type { Src, When } from './pipeline.ts'
import { tabular } from './parse.ts'

const SAMPLE_FIT: Record<string, string> = JSON.parse(readFileSync(new URL('./orbit-capabilities.sample.json', import.meta.url), 'utf8'))

// ---------- time ----------
const validTz = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return !!tz
  } catch {
    return false
  }
}
function offset(ms: number, tz: string) {
  const p: Record<string, number> = {}
  for (const x of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(ms))
    p[x.type] = +x.value
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - ms
}
/** The moment a written date + time + zone refers to. Dates with no time count as end of that day. */
export function instant(w: Pick<When, 'date' | 'time' | 'tz'>, fallbackTz: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(w.date)
  if (!m) return null
  const [h, mi] = /^\d{1,2}:\d{2}$/.test(w.time) ? w.time.split(':').map(Number) : [23, 59]
  const tz = validTz(w.tz) ? w.tz : fallbackTz
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], h, mi)
  return guess - offset(guess - offset(guess, tz), tz)
}
const ymd = (ms: number, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(ms)
const fmt = (ms: number, tz: string, time: boolean) =>
  new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric', year: 'numeric', ...(time ? { hour: 'numeric', minute: '2-digit' } : {}) }).format(ms)
const label = (tz: string) => ZONE_LABELS[tz] ?? tz.split('/').pop()!.replaceAll('_', ' ')

// ---------- brief ----------
export function buildBrief(pid: number) {
  const prefs: Prefs = prefsFor(pid)
  const files = all<{ id: number; name: string; kind: string; role: string; label: string; tabs: string }>('SELECT * FROM files WHERE proposal_id = ?', pid)
  const chunks = new Map(all<{ ref: string; loc: string; file_id: number }>('SELECT ref, loc, file_id FROM chunks WHERE proposal_id = ?', pid).map((c) => [c.ref, c]))
  const fileBy = new Map(files.map((f) => [f.id, f]))
  const rows = all<{ kind: string; data: string }>('SELECT kind, data FROM facts WHERE proposal_id = ? ORDER BY id', pid)
  const of = (kind: string): any[] => rows.filter((r) => r.kind === kind).map((r) => JSON.parse(r.data))
  const tasks = new Map(all<{ key: string; done: number }>('SELECT key, done FROM tasks WHERE proposal_id = ?', pid).map((t) => [t.key, !!t.done]))

  /** "RFP §5.1", "App B · 4. Technology and Security · row 5" */
  const where = (ref: string) => {
    const c = chunks.get(ref)
    const f = c && fileBy.get(c.file_id)
    return c && f ? (tabular(f.kind) ? `${f.label} · ${c.loc}` : `${f.label} ${c.loc}`) : 'unknown source'
  }
  const src = (s: Src[] = []) => s.map((x) => ({ where: where(x.ref), quote: x.quote, ok: x.ok !== false && chunks.has(x.ref) }))
  const withSrc = (items: any[]) => items.map((i) => ({ ...i, src: src(i.src) }))

  // time
  const ae = validTz(prefs.tz_ae) ? prefs.tz_ae : 'America/New_York'
  const client = validTz(prefs.tz_client) ? prefs.tz_client : 'Asia/Kolkata'
  const asOf = prefs.as_of ? instant({ date: prefs.as_of, time: '09:00', tz: ae }, ae) ?? Date.now() : Date.now()
  const milestones = of('milestone')
  const buyerTz = milestones.map((m) => m.when.tz).find(validTz) ?? ae
  const today = Date.parse(ymd(asOf, ae))
  const timeline = milestones
    .map((m) => {
      const at = instant(m.when, buyerTz)!
      const timed = /^\d{1,2}:\d{2}$/.test(m.when.time)
      return {
        key: `deadline:${m.name}`,
        name: m.name,
        vendor_action: m.vendor_action,
        at,
        passed: at < asOf,
        days: Math.round((Date.parse(ymd(at, ae)) - today) / 86_400_000),
        written: m.when.as_written,
        ae: timed ? fmt(at, ae, true) : m.when.as_written,
        client: timed ? fmt(at, client, true) : m.when.as_written,
        moved_from: m.original?.as_written ?? null,
        done: tasks.get(`deadline:${m.name}`) ?? false,
        src: src(m.src),
      }
    })
    .filter((m) => Number.isFinite(m.at))
    .sort((a, b) => a.at - b.at)
  const upcoming = timeline.filter((m) => !m.passed)
  const doNext = upcoming.find((m) => m.vendor_action && !m.done) ?? null

  // requirements and fit
  const reqs = withSrc(of('requirement'))
  const knockouts = reqs.filter((r) => r.knockout && !r.withdrawn).map((r) => ({ ...r, status: SAMPLE_FIT[r.id] === 'Met' ? 'Met' : 'Check' }))

  const map = prefs.contact_map
  const owner = (topic: string) => Object.entries(map).find(([t]) => t.toLowerCase() === topic.toLowerCase())?.[1] ?? 'Unassigned'

  return {
    as_of: ymd(asOf, ae),
    as_of_fixed: !!prefs.as_of,
    zones: { ae: { tz: ae, label: label(ae) }, client: { tz: client, label: label(client) } },
    buyer: withSrc(of('buyer'))[0] ?? null,
    headline: withSrc(of('headline')),
    files: files.map((f) => ({ name: f.name, kind: f.kind, role: f.role, label: f.label, tabs: JSON.parse(f.tabs).length })),
    stats: of('stats')[0] ?? { ok: 0, total: 0 },
    flags: withSrc(of('flag')),

    next_deadline: upcoming[0] ?? null,
    do_next: doNext,
    deadlines: upcoming.slice(0, 5),
    passed: timeline.filter((m) => m.passed),
    timeline,

    fit: { met: knockouts.filter((k) => k.status === 'Met').length, total: knockouts.length, items: knockouts, labels: of('knockout_labels')[0]?.labels ?? [] },
    scoring: withSrc(of('scoring')).sort((a, b) => b.weight_pct - a.weight_pct),
    // conflicts first: they are the ones that cost a deal
    watch: [...withSrc(of('flag')).map((f) => ({ ...f, conflict: true })), ...withSrc(of('watch')).sort((a, b) => +!!b.generated - +!!a.generated)],

    questions: withSrc(of('question')).map((q) => ({ ...q, owner: owner(q.topic), done: tasks.get(`question:${q.question}`) ?? false, key: `question:${q.question}` })),
    contacts: withSrc(of('contact')),
    contact_rule: withSrc(of('contact_rule'))[0] ?? null,

    deal_order: prefs.deal_order,
    terms: withSrc(of('term')),
    groups: withSrc(of('group')),
    team: withSrc(of('team_task')),
    also_scoring: withSrc(of('also_scoring'))[0] ?? null,

    requirements: {
      total: reqs.length,
      knockouts,
      sounds_mandatory: reqs.filter((r) => r.sounds_mandatory),
      withdrawn: reqs.filter((r) => r.withdrawn),
    },
    prefs: { contact_map: map, wording: prefs.wording, deal_order: prefs.deal_order },
  }
}
export type Brief = ReturnType<typeof buildBrief>
