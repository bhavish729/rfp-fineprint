// Daniel's home screen: every deal at once. Built only from each deal's brief, so it shows the same facts and sources.
// Pure: no database, no clock. "Today" is each brief's own as_of, so the demo date works.
import type { Brief } from './brief.ts'

type Deal = { id: number; name: string; brief: Brief }

const inDays = (n: number) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export function dashboard(deals: Deal[]) {
  const deadlines = deals
    .flatMap(({ id, name, brief: b }) => {
      const conflicts = b.watch.filter((w: any) => w.conflict)
      return b.timeline.flatMap((t) => {
        const overdue = t.passed && t.vendor_action && !t.done
        const donePast = t.passed && t.vendor_action && t.done // kept so a tick can be undone
        if (t.passed && !overdue && !donePast) return [] // passed buyer-side dates are history
        return [{
          deal: { id, name },
          key: t.key,
          name: t.name,
          at: t.at,
          days: t.days,
          overdue,
          past: t.passed,
          vendor_action: !!t.vendor_action,
          done: t.done,
          ae: t.ae,
          client: t.client,
          zones: { ae: b.zones.ae.label, client: b.zones.client.label },
          moved_from: t.moved_from,
          // the documents disagree about this date, so "overdue" may be wrong: say so next to it
          conflict: conflicts.some((w: any) => String(w.text).startsWith(t.name)),
          src: t.src,
        }]
      })
    })
    // overdue vendor actions first, then upcoming soonest first, then ticked-off past ones (most recent first)
    .sort((a, b) => +b.overdue - +a.overdue || +a.past - +b.past || (a.done && a.past ? b.at - a.at : a.at - b.at))

  const summaries = deals.map(({ id, name, brief: b }) => {
    const todo = b.timeline.filter((t) => t.vendor_action && !t.done)
    const overdue = todo.filter((t) => t.passed)
    const next = b.do_next // soonest upcoming vendor action not ticked done
    const f = b.fit
    const checks = f.items.filter((k) => k.status !== 'Met').map((k) => ({ id: k.id, text: k.text, priority: k.priority, src: k.src }))
    // The call. Only three honest states: we have no "not met" data, so it is never red.
    const call =
      f.total === 0 ? { tone: 'grey', label: 'No knock-outs found' }
      : f.assessed === 0 ? { tone: 'grey', label: 'Not assessed' }
      : checks.length === 0 ? { tone: 'green', label: 'All knock-outs met' }
      : { tone: 'amber', label: `Check ${checks.length} before bidding` }
    const level = overdue.length || (next && next.days <= 1) ? 'now' : next && next.days <= 7 ? 'soon' : 'later'
    return {
      id,
      name,
      buying: b.buyer?.buying ?? '',
      attention: {
        level,
        why: overdue.length
          ? `${plural(overdue.length, 'vendor deadline')} passed, not marked done`
          : next ? `${next.name} ${inDays(next.days)}` : 'No vendor deadlines left',
      },
      overdue: overdue.length,
      next: next && { key: next.key, name: next.name, days: next.days, at: next.at, ae: next.ae, client: next.client, zones: { ae: b.zones.ae.label, client: b.zones.client.label }, src: next.src },
      fit: { ...call, met: f.met, total: f.total, assessed: f.assessed, checks },
      conflicts: b.watch.filter((w: any) => w.conflict).map((w: any) => ({ text: w.text as string, src: w.src })),
      open_questions: b.questions.filter((q) => !q.done).length,
      deal_desk_terms: b.terms.length,
      buying_groups: b.groups.length,
    }
  })
  // who needs him first: anything overdue, then the soonest vendor action; ties go to the deal with more unresolved checks
  const key = (d: (typeof summaries)[number]) => [d.overdue ? 0 : 1, d.next?.at ?? Infinity, -d.fit.checks.length] as const
  summaries.sort((a, b) => {
    const [x, y] = [key(a), key(b)]
    return x[0] - y[0] || (x[1] === y[1] ? 0 : x[1] < y[1] ? -1 : 1) || x[2] - y[2] || a.name.localeCompare(b.name)
  })

  return { as_of: deals[0]?.brief.as_of ?? null, deadlines, deals: summaries }
}
export type Dashboard = ReturnType<typeof dashboard>
