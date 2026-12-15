// Daniel's home screen across every live RFP, designed for a phone between calls (see PERSONA.md, pain 8 and pain 1).
// Reading order: how bad is it (3 numbers) -> what needs him now -> this week by day -> one scoreboard row per deal.
// Everything comes from GET /api/dashboard, built from each deal's brief, so facts and sources match the brief.
import { useCallback, useEffect, useState, type ChangeEvent, type ReactNode } from 'react'
import { api, type DashboardData } from './api.ts'
import { Chip, FilePick, Src, TopBar, type Tone } from './ui.tsx'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'

type Deadline = DashboardData['deadlines'][number]
type Deal = DashboardData['deals'][number]

const NOW_SHOWN = 3 // more than this and the loud block eats the screen; the rest is one tap away and counted in the tiles
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const COLORS = ['#1d4ed8', '#6d28d9', '#0f766e', '#b45309', '#be185d', '#4338ca'] // dark enough for white initials at 4.5:1
const LOGO = { xs: 'size-5 rounded-md text-[9px]', sm: 'size-[22px] rounded-md text-[10px]', md: 'size-11 rounded-xl text-base' }
/** A generated logo tile (initials on the deal's colour). Real logos are not available offline and Acme/Globex are placeholders. */
export function Logo({ name, id, size = 'md' }: { name: string; id: number; size?: 'xs' | 'sm' | 'md' }) {
  const c = COLORS[id % COLORS.length]
  const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  return <span className={cn('inline-flex flex-none items-center justify-center font-extrabold tracking-wide text-white shadow-sm', LOGO[size])} style={{ background: `linear-gradient(135deg, ${c}, ${c}b3)` }} aria-hidden="true">{ini}</span>
}
const inDays = (n: number) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)
/** "Mon Nov 30" from the brief's own "Nov 30, 2026, 1:00 PM"; null for free-text dates. */
const dayOf = (s: string) => {
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/.exec(s)
  return m ? `${DAY[new Date(Date.UTC(+m[3], MON.indexOf(m[1]), +m[2])).getUTCDay()]} ${m[1]} ${m[2]}` : null
}
const clock = (s: string) => /, (\d{1,2}:\d{2} [AP]M)$/.exec(s)?.[1] ?? null
const LEVEL: Record<Deal['attention']['level'], [Tone, string]> = { now: ['red', 'Today'], soon: ['amber', 'This week'], later: ['grey', 'Later'] }

/** His time first and biggest, the client's second, with the client's date only when it differs. */
function When({ d, date, inline }: { d: { ae: string; client: string; zones: { ae: string; client: string } }; date?: boolean; inline?: boolean }) {
  const t = clock(d.ae), c = clock(d.client)
  const wrap = cn('tabular-nums', inline ? 'inline' : 'mt-0.5 block')
  const big = inline ? 'font-semibold' : 'text-base font-bold'
  if (!t || !c) return <span className={wrap}><b className={big}>{d.ae}</b></span> // date only, or written out: both zones read the same
  const next = dayOf(d.client) !== dayOf(d.ae) ? ` (${dayOf(d.client)})` : ''
  return (
    <span className={wrap}>
      <b className={big}>{date && dayOf(d.ae) ? `${dayOf(d.ae)} · ` : ''}{t} {d.zones.ae}</b>
      <span className="text-muted-foreground"> · {c} {d.zones.client}{next}</span>
    </span>
  )
}

const Heading = ({ id, children, hint }: { id: string; children: ReactNode; hint?: string }) => (
  <h2 id={id} className="flex flex-col gap-0.5 border-l-4 border-chart-2 pl-2.5 text-lg font-semibold sm:flex-row sm:items-baseline sm:gap-2">
    {children}{hint && <span className="text-sm font-normal text-muted-foreground">{hint}</span>}
  </h2>
)

const TILE = {
  red: 'border-t-destructive bg-danger text-danger-foreground',
  amber: 'border-t-warning-strong bg-warning text-warning-foreground',
  blue: 'border-t-primary bg-info text-info-foreground',
  none: 'border-t-success-foreground bg-card text-foreground',
}
/** A count that says what it is about: the number, then the one thing behind it, and a tap to where it lives. */
const Tile = ({ n, label, tone, detail, href }: { n: number; label: string; tone: keyof typeof TILE; detail: ReactNode; href: string }) => (
  // hash routing: in-page targets scroll instead of changing the route
  <a href={href} onClick={href.startsWith('#/') ? undefined : (e) => (e.preventDefault(), document.getElementById(href.slice(1))?.scrollIntoView({ behavior: 'smooth' }))} className={cn('flex min-w-0 flex-col rounded-xl border border-t-4 px-3 py-2.5 text-inherit no-underline shadow-sm tabular-nums transition-shadow hover:shadow-md', TILE[tone])}>
    <span className="flex items-baseline gap-1.5">
      <b className="text-3xl leading-none tracking-tight">{n}</b>
      <span className="text-sm leading-tight font-semibold">{label}</span>
    </span>
    <span className="mt-1.5 line-clamp-2 text-xs leading-snug text-foreground/80">{detail}</span>
  </a>
)
const short = (name: string) => name.replace(/\s+(Corporation|Corp\.?|Co\.?|Inc\.?|Ltd\.?|LLC)$/i, '')

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [err, setErr] = useState('')
  const [only, setOnly] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [moreNow, setMoreNow] = useState(false)
  const load = useCallback(() => api.dashboard().then((d) => (setData(d), setErr('')), (e: Error) => setErr(e.message)), [])
  useEffect(() => void load(), [load])
  const reading = data?.pending.some((p) => p.status === 'processing')
  useEffect(() => {
    if (!reading) return
    const t = setInterval(load, 2000)
    return () => clearInterval(t)
  }, [reading, load])

  const tick = (d: Deadline, done: boolean) => {
    setData((x) => x && { ...x, deadlines: x.deadlines.map((r) => (r === d ? { ...r, done } : r)) }) // show it at once, the server confirms below
    return api.task(d.deal.id, d.key, done).then(load, (e: Error) => (setErr(e.message), load()))
  }
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (!files.length) return
    setBusy(true); setErr('')
    try { location.hash = '#/proposals/' + (await api.upload(files)).id } catch (x) { setErr((x as Error).message); setBusy(false) }
  }

  const all = data?.deadlines ?? []
  const open = all.filter((d) => !d.done)
  const shown = open.filter((d) => only == null || d.deal.id === only)
  const now = shown.filter((d) => d.vendor_action && (d.overdue || d.days <= 1)) // what he can still lose today
  const rest = shown.filter((d) => !now.includes(d))
  const week = rest.filter((d) => d.days <= 7)
  const later = rest.filter((d) => d.days > 7)
  const days: [string, Deadline[]][] = []
  for (const d of week) {
    const k = dayOf(d.ae) ?? d.ae
    const g = days.find(([x]) => x === k)
    g ? g[1].push(d) : days.push([k, [d]])
  }
  const doneRows = all.filter((d) => d.done && (only == null || d.deal.id === only))

  const row = (d: Deadline, date = false) => (
    <li key={d.deal.id + d.key} className={cn('flex items-start gap-1 border-t py-2.5 first:border-t-0', !d.vendor_action && 'text-foreground/80')}>
      {d.vendor_action ? (
        // a 44px tap area around a 24px box
        <label className="-my-1 -ml-2 flex size-11 flex-none cursor-pointer items-center justify-center" title="Mark done">
          <Checkbox className="size-6 bg-card" checked={d.done} aria-label={`Done: ${d.name}, ${d.deal.name}`} onCheckedChange={(v) => tick(d, v === true)} />
        </label>
      ) : <span className="-ml-2 w-11 flex-none" aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <b className="text-[15px] [overflow-wrap:anywhere]">{d.name}</b>
          <Chip tone={d.overdue ? 'red' : d.days <= 2 ? 'amber' : 'grey'}>{d.overdue ? `${-d.days}d overdue` : d.past ? 'Done' : inDays(d.days)}</Chip>
        </div>
        <When d={d} date={date} />
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px]">
          <Logo name={d.deal.name} id={d.deal.id} size="sm" />
          <a className="-my-3.5 inline-block py-3.5 font-bold text-foreground no-underline hover:underline" href={`#/p/${d.deal.id}`}>{d.deal.name}</a>
          {!d.vendor_action && <span className="text-muted-foreground"> · buyer date, nothing for you to do</span>}
        </div>
        {(d.conflict || d.moved_from) && (
          <div className="my-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {d.conflict && <Chip tone="red" className="whitespace-normal">Sources disagree: confirm the real date first</Chip>}
            {d.moved_from && <span className="text-[13px] text-muted-foreground">moved from {d.moved_from}</span>}
          </div>
        )}
        <Src src={d.src} />
      </div>
    </li>
  )

  const overdue = open.filter((d) => d.overdue)
  const overdueN = overdue.length
  const weekRows = open.filter((d) => d.vendor_action && !d.overdue && d.days <= 7)
  const weekN = weekRows.length
  const questions = data?.deals.reduce((n, d) => n + d.open_questions, 0) ?? 0
  const asks = [...(data?.deals ?? [])].filter((d) => d.open_questions).sort((a, b) => b.open_questions - a.open_questions)
  const oldest = overdue[0], next = weekRows[0]
  const ADD = <FilePick busy={busy} onChange={upload} label="+ New RFP" busyLabel="Uploading…" variant="default" />

  return (
    <>
      <TopBar>
        <span className="text-muted-foreground">All deals</span>
        <span className="flex-1" />
      </TopBar>
      <div className="mx-auto flex max-w-3xl flex-col gap-4 bg-gradient-to-b from-info/60 to-transparent to-[280px] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold tracking-tight">Your deals</h1>
            {data && <div className="text-[13px] text-muted-foreground">As of {data.as_of ?? 'today'} · {data.deals.length} live{data.pending.length ? ` · ${data.pending.length} not ready` : ''}</div>}
          </div>
          {ADD}
        </div>
        {err && (
          <Alert variant="destructive" className="border-destructive/40 bg-danger">
            <AlertDescription className="col-start-2 flex flex-wrap items-center gap-2 text-danger-foreground">{err}{!data && <Button type="button" size="sm" variant="outline" onClick={load}>Try again</Button>}</AlertDescription>
          </Alert>
        )}
        {!data && !err && <p className="text-muted-foreground">Loading your deals…</p>}

        {data && !data.deals.length && !data.pending.length && (
          <Card className="items-start px-5" aria-labelledby="empty-h" role="region">
            <h2 id="empty-h" className="text-lg font-semibold">No deals yet</h2>
            <p className="m-0 text-muted-foreground">Drop an RFP package (a zip, or the files themselves) and the brief appears here once it is read.</p>
            {ADD}
          </Card>
        )}

        {data && (data.deals.length > 0 || data.pending.length > 0) && (
          <>
            <div className="relative grid grid-cols-3 gap-2">
              <span className="sr-only" role="status">{overdueN} overdue, {weekN} for you in the next 7 days, {questions} open questions</span>
              <Tile n={overdueN} label="overdue" tone={overdueN ? 'red' : 'none'} href="#now-h"
                detail={oldest ? <><b>{oldest.name}</b> · {short(oldest.deal.name)} · {-oldest.days}d late</> : 'Nothing missed'} />
              <Tile n={weekN} label="due this week" tone={weekN ? 'amber' : 'none'} href="#week-h"
                detail={next ? <>Next: <b>{next.name}</b> · {short(next.deal.name)} · {inDays(next.days)}</> : 'Nothing due from you'} />
              <Tile n={questions} label="open questions" tone="blue" href={asks[0] ? `#/p/${asks[0].id}` : '#win-h'}
                detail={asks.length ? asks.map((d) => `${short(d.name)} ${d.open_questions}`).join(' · ') + ' · for your team' : 'No open questions'} />
            </div>

            {data.pending.map((p) => (
              <Card key={p.id} className="flex-row flex-wrap items-center gap-2 px-4 py-3">
                <b className="min-w-0 flex-1 [overflow-wrap:anywhere]">{p.name}</b>
                {p.status === 'processing' ? <Chip tone="blue">Reading files</Chip> : <Chip tone="red">Needs attention</Chip>}
                <a className={buttonVariants({ variant: 'outline' })} href={`#/proposals/${p.id}`}>{p.status === 'processing' ? 'See progress' : 'See what failed'}</a>
              </Card>
            ))}

            {data.deals.length > 1 && (
              // scrolls sideways when there are many deals
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]" role="group" aria-label="Show deadlines for">
                {[null, ...data.deals].map((d) => {
                  const on = d ? only === d.id : only == null
                  return (
                    <Button key={d?.id ?? 'all'} type="button" variant={on ? 'default' : 'outline'} aria-pressed={on} className="rounded-full pl-2 pr-3.5"
                      onClick={() => setOnly(d && only !== d.id ? d.id : null)}>
                      {d ? <><Logo name={d.name} id={d.id} size="xs" />{short(d.name)}</> : <span className="pl-1.5">All deals</span>}
                    </Button>
                  )
                })}
              </div>
            )}

            {now.length > 0 && (
              <section className="rounded-2xl border-2 border-destructive bg-danger px-3 pt-3 pb-1 shadow-md" aria-labelledby="now-h">
                <h2 id="now-h" className="mb-1 text-lg font-semibold text-danger-foreground">Needs you now</h2>
                <ul className="m-0 list-none p-0 [&_li]:border-destructive/20 [&_.text-muted-foreground]:text-foreground/75">{(moreNow ? now : now.slice(0, NOW_SHOWN)).map((d) => row(d, true))}</ul>
                {now.length > NOW_SHOWN && (
                  <Button type="button" variant="destructive" className="mt-1 mb-2 w-full bg-destructive" onClick={() => setMoreNow(!moreNow)}>
                    {moreNow ? 'Show fewer' : `Show ${now.length - NOW_SHOWN} more that need you now`}
                  </Button>
                )}
              </section>
            )}

            <section className="flex flex-col gap-3" aria-labelledby="week-h">
              <Heading id="week-h" hint={`your time (${data.deadlines[0]?.zones.ae ?? 'ET'}) first, then the client's`}>Next 7 days</Heading>
              {days.length === 0 && <p className="m-0 text-[13px] text-muted-foreground">Nothing else due this week{only != null ? ' for this deal' : ''}.</p>}
              {days.map(([k, rows]) => (
                <Card key={k} className="gap-0 px-3 pt-1 pb-2">
                  <h3 className="mt-2 flex items-center gap-2 text-sm font-semibold">
                    <span className={cn('inline-block rounded-lg px-2.5 py-0.5 text-[13px] font-bold tabular-nums', rows[0].days <= 1 ? 'bg-destructive text-white' : rows[0].days <= 3 ? 'bg-warning-strong text-foreground' : 'bg-info text-info-foreground')}>{k}</span>
                    <span className="font-normal text-muted-foreground">{inDays(rows[0].days)}</span>
                  </h3>
                  <ul className="m-0 list-none p-0">{rows.map((d) => row(d))}</ul>
                </Card>
              ))}
              {(later.length > 0 || doneRows.length > 0) && (
                <Accordion type="multiple" className="flex flex-col gap-3">
                  {later.length > 0 && (
                    <AccordionItem value="later" className="rounded-xl border bg-card px-3 last:border-b">
                      <AccordionTrigger className="font-semibold hover:no-underline">Later · {later.length} more</AccordionTrigger>
                      <AccordionContent><ul className="m-0 list-none p-0">{later.map((d) => row(d, true))}</ul></AccordionContent>
                    </AccordionItem>
                  )}
                  {doneRows.length > 0 && (
                    <AccordionItem value="done" className="rounded-xl border bg-card px-3 last:border-b">
                      <AccordionTrigger className="font-semibold hover:no-underline">{doneRows.length} done</AccordionTrigger>
                      <AccordionContent><ul className="m-0 list-none p-0">{doneRows.map((d) => row(d, true))}</ul></AccordionContent>
                    </AccordionItem>
                  )}
                </Accordion>
              )}
            </section>

            <section className="flex flex-col gap-3" aria-labelledby="win-h">
              <Heading id="win-h" hint="most urgent first · tap a deal for the detail">Can we win?</Heading>
              {data.deals.length === 0 && <p className="text-muted-foreground">No finished briefs yet.</p>}
              <Accordion type="multiple" className="flex flex-col gap-3" defaultValue={data.deals[0]?.attention.level === 'now' ? [String(data.deals[0].id)] : []}>
                {data.deals.map((d) => <DealCard key={d.id} d={d} />)}
              </Accordion>
            </section>
          </>
        )}
      </div>
    </>
  )
}

const EDGE = { green: 'border-success-foreground/30 from-success', amber: 'border-warning-strong from-warning', grey: 'from-secondary', red: 'border-destructive/40 from-danger' } as Record<string, string>

function DealCard({ d }: { d: Deal }) {
  const [tone, label] = LEVEL[d.attention.level]
  const f = d.fit
  const shown = f.assessed ? f.checks.slice(0, 3) : [] // no capability data: every knock-out is "unknown", not worth listing
  const score = !f.total ? 'No knock-outs found' : f.assessed ? `${f.met} of ${f.total} knock-outs met` : `${f.total} knock-outs, not checked`
  return (
    <AccordionItem value={String(d.id)} className={cn('overflow-hidden rounded-xl border bg-card shadow-sm last:border-b', EDGE[f.tone])}>
      <AccordionTrigger className="items-stretch gap-3 rounded-none bg-gradient-to-r to-card to-60% px-3 py-3 hover:no-underline [&>svg]:self-center">
        <Logo name={d.name} id={d.id} />
        <span className="flex min-w-0 flex-1 flex-col text-sm font-normal">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <b className="text-[15px] [overflow-wrap:anywhere]">{d.name}</b>
            <Chip tone={f.tone as Tone}>{f.label}</Chip>
          </span>
          <span className="mt-0.5 font-semibold">{score}</span>
          <span className="mt-1.5 flex flex-wrap gap-1">
            {d.conflicts.length > 0 && <Chip tone="red">{d.conflicts.length} conflict{d.conflicts.length > 1 ? 's' : ''}</Chip>}
            {d.overdue > 0 && <Chip tone="red">{d.overdue} overdue</Chip>}
            <Chip tone={d.open_questions ? 'amber' : 'grey'}>{d.open_questions} questions</Chip>
            {d.deal_desk_terms > 0 && <Chip tone="blue">{d.deal_desk_terms} for Deal Desk</Chip>}
            <Chip tone={tone}>{label === 'Today' ? 'Act today' : label}</Chip>
          </span>
        </span>
      </AccordionTrigger>
      <AccordionContent className="flex flex-col gap-2.5 border-t px-3.5 pt-3 pb-3.5 text-[13px]">
        {d.buying && <div className="text-muted-foreground">{d.buying}</div>}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <Chip tone="amber">Sample Orbit data</Chip>
          {f.total > 0 && !f.assessed && <span className="text-muted-foreground">No capability data for this deal's knock-outs yet: not a no-bid.</span>}
        </div>
        {shown.map((k) => (
          <div className="flex items-start gap-2 border-t pt-2" key={k.id}>
            <Chip tone="amber">Check</Chip>
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><b>{k.id}</b> {k.text}</span>
            <Chip tone="red">{k.priority}</Chip>
            <Src src={k.src} />
          </div>
        ))}
        {f.assessed > 0 && f.checks.length > shown.length && <div className="text-muted-foreground">+{f.checks.length - shown.length} more in the brief</div>}
        {d.conflicts.slice(0, 1).map((c, i) => (
          <div className="border-t pt-2" key={i}><Chip tone="red">Conflict</Chip> {c.text} <Src src={c.src} /></div>
        ))}
        {d.conflicts.length > 1 && <div className="text-muted-foreground">+{d.conflicts.length - 1} more conflicts in the brief</div>}
        <div>
          {d.next ? <>Next for you: <b>{d.next.name}</b> · <When d={d.next} date inline /> <Src src={d.next.src} /></> : <span className="text-muted-foreground">Nothing left for you to do before the deadline.</span>}
        </div>
        {d.buying_groups > 0 && <div className="text-muted-foreground">{d.buying_groups} buying groups to plan around</div>}
        <a className={cn(buttonVariants({ variant: 'outline' }), 'self-start')} href={`#/p/${d.id}`}>Open brief</a>
      </AccordionContent>
    </AccordionItem>
  )
}
