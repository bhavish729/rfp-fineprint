// Builds the brief Daniel reads from stored facts plus his preferences. No model call: same facts in, same brief out.
import { readFileSync } from 'node:fs'
import { all, prefsFor, effective, ownerOf, userById, DEFAULTS, ZONE_LABELS, type Prefs } from './db.ts'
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

/** "X -> Y", "Say Y, not X", "Use Y instead of X" -> [X, Y]. Free-text rules return null and only reach the model on a re-read. */
export function swap(rule: string): [string, string] | null {
  const t = rule.trim().replace(/[.!]$/, '')
  const m = /^(.+?)\s*(?:->|→)\s*(.+)$/.exec(t) ?? /^(?:say|use)\s+(.+?),?\s+(?:not|instead of)\s+(.+)$/i.exec(t)
  if (!m) return null
  const [a, b] = /(?:->|→)/.test(t) ? [m[1], m[2]] : [m[2], m[1]] // "Say Y, not X" lists the new word first
  const ok = (x: string) => x.trim().length >= 2 && x.trim().length <= 40
  return ok(a) && ok(b) ? [a.trim(), b.trim()] : null
}
/** Whole-word, case-insensitive; keeps a leading capital. `keep` (the buyer's name) is left alone. */
export function applySwaps(text: string, pairs: [string, string][], keep = ''): string {
  if (typeof text !== 'string') return text
  const hold = keep && text.includes(keep) ? text.split(keep) : null
  const one = (s: string) =>
    pairs.reduce((acc, [from, to]) => acc.replace(new RegExp(`\\b${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(s)?\\b`, 'gi'), (w, pl) => (/^[A-Z]/.test(w) ? to[0].toUpperCase() + to.slice(1) : to) + (pl ?? '')), s)
  return hold ? hold.map(one).join(keep) : one(text)
}

const BLOCK: Record<string, string> = { groups: 'Buying groups', terms: 'Deal Desk terms', team: 'Team' }
const order = (a: string[]) => a.map((b) => BLOCK[b] ?? b).join(' → ')

/** Everything in force that Daniel taught the brief, each with what it replaced and where he said it. Facts and priority labels never appear: they cannot be learned. */
function learned(uid: number, pid: number) {
  return effective(uid, pid)
    .filter((r) => r.key !== 'as_of')
    .map((r) => {
      const v = r.value
      let what: string, short: string, was: string | null = null
      if (r.key === 'contact_map') {
        const [topic, who] = Object.entries(v as Record<string, string>)[0]
        what = `${topic} questions go to ${who}`
        short = `${topic} → ${who}`
        was = DEFAULTS.contact_map[topic] ?? 'Unassigned'
      } else if (r.key === 'deal_order') (what = `Deal plan order: ${order(v)}`), (short = order(v)), (was = order(DEFAULTS.deal_order))
      else if (r.key === 'wording') (what = `Wording: ${v}`), (short = String(v).replace(/\s*->\s*/, ' → '))
      else {
        what = `${r.key === 'tz_ae' ? 'Your' : "Client's"} time zone: ${label(v)}`
        short = `${r.key === 'tz_ae' ? 'You' : 'Client'}: ${label(v)}`
        was = label(r.key === 'tz_ae' ? userById(uid)?.tz ?? DEFAULTS.tz_ae : (DEFAULTS[r.key] as string))
      }
      return {
        id: r.id,
        key: r.key,
        what,
        short, // one line for the profile and the Learned card: "Security → Priya Nair"
        was,
        wording: r.key === 'wording' && !swap(v), // takes effect when the package is read again, not on this render
        scope: r.proposal_id == null ? 'every brief' : 'this brief only',
        from: r.from_name,
        carried: r.origin != null && r.origin !== pid,
        at: r.created_at.slice(0, 10),
      }
    })
}

// ---------- brief ----------
export function buildBrief(pid: number) {
  const uid = ownerOf(pid) // whose preferences shape this brief: the AE who owns the proposal
  const prefs: Prefs = prefsFor(uid, pid)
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
  // ref + pid let the source viewer open the original at this address
  const src = (s: Src[] = []) => s.map((x) => ({ where: where(x.ref), quote: x.quote, ok: x.ok !== false && chunks.has(x.ref), ref: x.ref, pid }))
  const withSrc = (items: any[]) => items.map((i) => ({ ...i, src: src(i.src) }))

  // time
  const ae = validTz(prefs.tz_ae) ? prefs.tz_ae : 'America/New_York'
  const milestones = of('milestone')
  const buyerTz = milestones.map((m) => m.when.tz).find(validTz) ?? ae
  // client column: what he said, else the buyer's own zone from the RFP, else the old default
  const said = effective(uid, pid).some((r) => r.key === 'tz_client') && validTz(prefs.tz_client)
  const client = said ? prefs.tz_client : buyerTz !== ae ? buyerTz : DEFAULTS.tz_client
  const asOf = prefs.as_of ? instant({ date: prefs.as_of, time: '09:00', tz: ae }, ae) ?? Date.now() : Date.now()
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

  // wording rules that parse as a swap rewrite model-written prose only: never quotes, buyer labels, requirement text, dates or names
  const pairs = prefs.wording.map(swap).filter((x): x is [string, string] => !!x)
  const buyerName: string = of('buyer')[0]?.name ?? ''
  const prose = <T extends object>(items: T[], keys: (keyof T)[]) =>
    items.map((i) => ({ ...i, ...Object.fromEntries(keys.map((k) => [k, applySwaps(i[k] as any, pairs, buyerName)])) }))

  const map = prefs.contact_map
  const owner = (topic: string) => Object.entries(map).find(([t]) => t.toLowerCase() === topic.toLowerCase())?.[1] ?? 'Unassigned'

  return {
    as_of: ymd(asOf, ae),
    as_of_fixed: !!prefs.as_of,
    zones: { ae: { tz: ae, label: label(ae) }, client: { tz: client, label: label(client), from_rfp: !said && buyerTz !== ae } },
    buyer: prose(withSrc(of('buyer')), ['buying'])[0] ?? null,
    headline: withSrc(of('headline')),
    files: files.map((f) => ({ name: f.name, kind: f.kind, role: f.role, label: f.label, tabs: JSON.parse(f.tabs).length })),
    stats: of('stats')[0] ?? { ok: 0, total: 0 },
    flags: withSrc(of('flag')),

    next_deadline: upcoming[0] ?? null,
    do_next: doNext,
    deadlines: upcoming.slice(0, 5),
    passed: timeline.filter((m) => m.passed),
    timeline,

    // assessed: how many knock-outs the sample capability file says anything about; 0 means "no data", not "we fail them all"
    fit: { met: knockouts.filter((k) => k.status === 'Met').length, total: knockouts.length, assessed: knockouts.filter((k) => k.id in SAMPLE_FIT).length, items: knockouts, labels: of('knockout_labels')[0]?.labels ?? [] },
    scoring: withSrc(of('scoring')).sort((a, b) => b.weight_pct - a.weight_pct),
    // conflicts first: they are the ones that cost a deal
    watch: [...withSrc(of('flag')).map((f) => ({ ...f, conflict: true })), ...prose(withSrc(of('watch')), ['text']).sort((a, b) => +!!b.generated - +!!a.generated)],

    questions: prose(withSrc(of('question')), ['question']).map((q) => ({ ...q, owner: owner(q.topic), done: tasks.get(`question:${q.question}`) ?? false, key: `question:${q.question}` })),
    contacts: withSrc(of('contact')),
    contact_rule: withSrc(of('contact_rule'))[0] ?? null,

    deal_order: prefs.deal_order,
    terms: prose(withSrc(of('term')), ['text']),
    groups: prose(withSrc(of('group')), ['wants', 'lead_with']),
    team: prose(withSrc(of('team_task')), ['task']),
    also_scoring: prose(withSrc(of('also_scoring')), ['text'])[0] ?? null,

    requirements: {
      total: reqs.length,
      knockouts,
      sounds_mandatory: reqs.filter((r) => r.sounds_mandatory),
      withdrawn: reqs.filter((r) => r.withdrawn),
    },
    learned: learned(uid, pid),
    lessons: (of('lessons')[0]?.lines ?? []) as string[], // from past fact corrections, applied when this package was read
    prefs: { contact_map: map, wording: prefs.wording, deal_order: prefs.deal_order },
  }
}
export type Brief = ReturnType<typeof buildBrief>
