// The brief Daniel reads between calls, phone first: his top 3 things to do, then the 20% that drives his decisions
// (bid call, who wants what, unusual terms, who he may contact). Everything else sits in "Full brief" or one chat question away.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { api, type Brief, type ProposalDetail } from './api.ts'
import { PREFS_CHANGED } from './Profile.tsx'
import { Avatar, Chip, Src, TopBar } from './ui.tsx'
import Chat, { SECTIONS, type Focus, type Section } from './Chat.tsx'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

type Tab = 'Details' | 'Requirements' | 'Timeline' | 'Sources'
const TABS: Tab[] = ['Details', 'Requirements', 'Timeline', 'Sources']
const BAR_COLORS = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3']

const days = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `${n} days`)
const inDays = (n: number) => (n <= 1 ? days(n) : `in ${n} days`)
/** "ae ET · client IST", or the date once when it has no time (both zones read the same). */
const when = (d: { ae: string; client: string }, b: Brief) =>
  d.ae === d.client ? d.ae : `${d.ae} ${b.zones.ae.label} · ${d.client} ${b.zones.client.label}`

function CopyBtn({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const [copied, setCopied] = useState(false)
  const copy = () =>
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  return (
    <Button type="button" size="sm" variant={primary ? 'default' : 'outline'} onClick={copy}>
      {copied ? 'Copied' : label}
    </Button>
  )
}

/** One line of a list. `data-row` is what the chat rings when it points at a fact in it. */
const Row = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div data-row className={cn('flex flex-wrap items-center gap-2 border-t py-2 first:border-t-0', className)}>{children}</div>
)

/** A collapsed section. Always in the page (hidden when closed) so the chat can find a fact in it and open it. */
const Fold = ({ id, title, count, children }: { id: Section; title: string; count?: number; children: ReactNode }) => (
  <AccordionItem value={id} id={`sec-${id}`} data-fold={id} className="rounded-xl border bg-card px-4 last:border-b">
    <AccordionTrigger className="text-sm font-semibold hover:no-underline">
      <span className="flex flex-1 items-center gap-2">
        {title}
        {count != null && <Chip>{count}</Chip>}
      </span>
    </AccordionTrigger>
    <AccordionContent forceMount className="flex flex-col gap-1.5">{children}</AccordionContent>
  </AccordionItem>
)

const Empty = ({ children }: { children: ReactNode }) => <p className="text-xs text-muted-foreground">{children}</p>

function AssignOwner({ topic, names, save }: { topic: string; names: string[]; save: (topic: string, who: string) => Promise<unknown> }) {
  const [v, setV] = useState('')
  const [err, setErr] = useState('')
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (v.trim()) save(topic, v.trim()).catch((x: Error) => setErr(x.message))
      }}
    >
      <Input className="h-11 w-48" aria-label={`Who owns ${topic}?`} list={`owners-${topic}`} placeholder={`Who owns ${topic}?`} value={v} maxLength={60} onChange={(e) => setV(e.target.value)} />
      <datalist id={`owners-${topic}`}>{names.map((n) => <option key={n} value={n} />)}</datalist>
      <Button type="submit" size="sm" variant="outline">Assign</Button>
      {err && <span className="text-xs text-muted-foreground">{err}</span>}
    </form>
  )
}

export default function BriefPage({ id }: { id: number }) {
  const [p, setP] = useState<ProposalDetail | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('Details')
  const [open, setOpen] = useState<string[]>([])
  const [allTerms, setAllTerms] = useState(false) // 3 terms per team on the page, the rest one tap away
  const [allMet, setAllMet] = useState(false) // must-haves already met stay one tap away; the open ones always show
  const reload = useCallback(
    () =>
      api
        .proposal(id)
        .then((d) => (setP(d), setError('')))
        .catch((e: Error) => setError(e.message)),
    [id],
  )
  useEffect(() => void reload(), [reload])
  useEffect(() => {
    addEventListener(PREFS_CHANGED, reload) // an Undo in the profile sheet
    return () => removeEventListener(PREFS_CHANGED, reload)
  }, [reload])

  // The chat drives the panel through this: switch tab, open the fold, scroll to it and ring it for a moment.
  const main = useRef<HTMLElement>(null)
  const [target, setTarget] = useState<{ el: HTMLElement; label: string; n: number } | null>(null)
  const focus: Focus = useCallback(({ section, where }) => {
    const root = main.current
    if (!root) return false
    const sec = section ? root.querySelector<HTMLElement>(`#sec-${section}`) : null
    const hit = where ? (sec ?? root).querySelector<HTMLElement>(`[data-where="${CSS.escape(where)}"]`) : null
    const el = hit ?? sec
    if (!el) return false
    const t = el.closest<HTMLElement>('[data-tab]')?.dataset.tab as Tab | undefined
    const folds: string[] = []
    for (let n = el.closest<HTMLElement>('[data-fold]'); n; n = n.parentElement?.closest<HTMLElement>('[data-fold]') ?? null) folds.push(n.dataset.fold!)
    const f = folds[0]
    if (t) setTab(t)
    if (folds.length) setOpen((o) => [...new Set([...o, ...folds])])
    const label = (section && SECTIONS[section]) || (f && SECTIONS[f as Section]) || where || 'the brief'
    setTarget({ el: hit?.closest<HTMLElement>('[data-row]') ?? el, label, n: Date.now() })
    return true
  }, [])
  useEffect(() => {
    if (!target) return
    const raf = requestAnimationFrame(() => {
      const { el } = target
      el.classList.remove('flash')
      void el.offsetWidth // restart the animation when the same spot is shown twice
      el.classList.add('flash') // before scrolling: it carries the scroll margin
      el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    })
    const t = setTimeout(() => setTarget(null), 8000)
    return () => (cancelAnimationFrame(raf), clearTimeout(t))
  }, [target])

  if (error && !p)
    return (
      <div className="p-6">
        Could not load this brief: {error}. <a className="text-primary underline" href="#/">Back to proposals</a>
      </div>
    )
  if (!p) return <div className="p-6 text-muted-foreground">Loading the brief…</div>
  const b = p.brief
  if (!b)
    return (
      <div className="p-6">
        {p.status === 'error' ? `Building this brief failed${p.error ? `: ${p.error}` : '.'}` : 'This brief is still being built.'}{' '}
        <a className="text-primary underline" href={`#/proposals/${id}`}>See the progress</a>
      </div>
    )

  const setAsOf = (value: string | null) => api.savePref({ proposal_id: null, key: 'as_of', value }).then(reload)
  const done = (item: { key: string; done: boolean }) => (
    <Label className="min-h-11 cursor-pointer font-normal text-muted-foreground">
      <Checkbox className="size-5" checked={item.done} onCheckedChange={(v) => api.task(id, item.key, v === true).then(reload)} /> Done
    </Label>
  )
  const move = (k: string, d: -1 | 1) => {
    const o = [...b.deal_order]
    const i = o.indexOf(k)
    const j = i + d
    if (j < 0 || j >= o.length) return
    ;[o[i], o[j]] = [o[j], o[i]]
    api.savePref({ proposal_id: null, origin: id, key: 'deal_order', value: o }).then(reload)
  }
  const DEFAULT_ORDER = ['groups', 'terms', 'team']
  const Mover = ({ k }: { k: string }) => {
    const i = b.deal_order.indexOf(k)
    const d = i - DEFAULT_ORDER.indexOf(k)
    return (
      <span className="flex items-center gap-1">
        {d !== 0 && <Chip tone="violet">{d < 0 ? 'Moved up' : 'Moved down'} · your preference</Chip>}
        <Button type="button" variant="outline" size="icon" aria-label="Move block up" disabled={i === 0} onClick={() => move(k, -1)}>↑</Button>
        <Button type="button" variant="outline" size="icon" aria-label="Move block down" disabled={i === b.deal_order.length - 1} onClick={() => move(k, 1)}>↓</Button>
      </span>
    )
  }
  const buyer = b.buyer?.name ?? p.name
  // one tap saves the owner for every brief; the Learned card then shows it with Undo
  const assign = (topic: string, who: string) => api.savePref({ proposal_id: null, origin: id, key: 'contact_map', value: { [topic]: who } }).then(reload)
  const owners = [...new Set(Object.values(b.prefs.contact_map).filter((n) => !/^Person [A-Z]$/.test(n)))]
  const nd = b.next_deadline
  const checks = b.fit.assessed ? b.fit.items.filter((k) => k.status !== 'Met') : [] // not assessed is not a failure
  const fitTone = b.fit.assessed === 0 ? 'grey' : checks.length ? 'amber' : 'green'
  const termsText = (o: string) =>
    b.terms
      .filter((t) => t.owner === o)
      .map((t) => `- ${t.text} (${t.src.map((s: { where: string }) => s.where).join(', ')})`)
      .join('\n')
  // Your top 3: what he'd regret missing, in that order. Built from the brief's own facts, each keeping its source.
  type Top = { key: string; title: ReactNode; meta: ReactNode; src: Brief['watch'][number]['src']; badge?: string; loud?: boolean; action?: ReactNode }
  const unassigned = b.questions.filter((q) => q.owner === 'Unassigned' && !q.done)
  const deskTerms = b.terms.filter((t) => t.owner === 'Deal Desk')
  const top: Top[] = [
    ...(b.do_next
      ? [{
          key: 'next', loud: true, badge: `Due ${inDays(b.do_next.days)}`, title: b.do_next.name, meta: when(b.do_next, b), src: b.do_next.src,
          action: (
            <>
              {done(b.do_next)}
              {b.contacts[0]?.email && (
                <a className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                  href={`mailto:${b.contacts[0].email}?subject=${encodeURIComponent(`${b.do_next.name} - ${b.buyer?.rfp_reference ?? ''}`)}`}>Draft email</a>
              )}
            </>
          ),
        }]
      : []),
    ...b.watch.filter((w) => w.conflict).map((w, i) => {
      const at = w.text.indexOf(': ')
      return { key: `conflict${i}`, title: `Confirm the real date: ${at > 0 ? w.text.slice(0, at) : 'documents disagree'}`, meta: at > 0 ? w.text.slice(at + 2) : w.text, src: w.src }
    }),
    ...checks.map((k) => ({
      key: `ko-${k.id}`, title: `Check ${k.id} before bidding`, meta: k.text, src: k.src,
      action: <CopyBtn label="Copy for your SE" text={`${k.id} (${k.priority}): ${k.text} (${k.src.map((s: { where: string }) => s.where).join(', ')}). Can we meet this?`} />,
    })),
    ...(deskTerms.length
      ? [{ key: 'desk', title: `Get Deal Desk the ${deskTerms.length} unusual terms`, meta: deskTerms.slice(0, 3).map((t) => t.text).join(' · '), src: [], action: <CopyBtn label="Copy for Deal Desk" text={termsText('Deal Desk')} /> }]
      : []),
    ...(unassigned.length
      ? [{ key: 'assign', title: `Assign ${unassigned.length} open question${unassigned.length === 1 ? '' : 's'}`, meta: [...new Set(unassigned.map((q) => q.topic))].join(', '), src: [],
          action: <Button variant="outline" size="sm" onClick={() => focus({ section: 'questions' })}>Assign</Button> }]
      : []),
  ].slice(0, 3)
  const watchRow = (w: Brief['watch'][number], i: number) => (
    <div data-row className="flex items-start gap-2.5 py-1" key={i}>
      <span aria-hidden="true" className={cn('mt-1.5 size-2 flex-none rounded-full', w.conflict ? 'bg-destructive' : 'bg-warning-strong')} />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {w.conflict && <Chip tone="red">Conflict</Chip>} {w.text} <Src src={w.src} />
      </span>
    </div>
  )

  const blocks: Record<string, ReactNode> = {
    terms: (
      <Card key="terms" className="gap-2 py-4">
        <CardHeader className="flex-row flex-wrap items-center gap-2 px-4">
          <CardTitle className="flex-[1_1_10rem] leading-snug">Unusual terms for Deal Desk and Legal</CardTitle>
          <Mover k="terms" />
        </CardHeader>
        <CardContent className="flex flex-col px-4">
          {b.terms.length ? (
            <>
              {b.terms.map((t, i) => (
                <Row key={i}>
                  <Chip tone={t.owner === 'Legal' ? 'violet' : 'blue'}>{t.owner}</Chip>
                  <span className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]">{t.text}</span>
                  <Src src={t.src} />
                </Row>
              ))}
              <div className="flex flex-wrap gap-2 pt-2">
                {['Deal Desk', 'Legal'].map((o) => (
                  <CopyBtn
                    key={o}
                    label={`Copy for ${o}`}
                    text={b.terms
                      .filter((t) => t.owner === o)
                      .map((t) => `- ${t.text} (${t.src.map((s: { where: string }) => s.where).join(', ')})`)
                      .join('\n')}
                  />
                ))}
              </div>
            </>
          ) : (
            <Empty>No unusual terms found.</Empty>
          )}
        </CardContent>
      </Card>
    ),
    groups: (
      <div className="flex flex-col gap-3" key="groups">
        <div className="flex items-center gap-2">
          <h3 className="flex-1 font-semibold">Buying groups</h3>
          <Mover k="groups" />
        </div>
        {b.groups.length ? (
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
            {b.groups.map((g, i) => (
              <Card key={i} className="gap-1.5 px-4 py-4">
                <span aria-hidden="true" className={cn('h-1 w-10 rounded-full', BAR_COLORS[i % 3])} />
                <b>{g.name}</b>
                <span className="text-xs text-muted-foreground">{g.size}</span>
                <span>{g.wants}</span>
                <div data-row className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">Lead with: <b>{g.lead_with}</b></Badge>
                  <Src src={g.src} />
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <Empty>No buying groups found.</Empty>
        )}
        {b.also_scoring && (
          <div data-row className="text-xs text-muted-foreground">
            Also scoring: {b.also_scoring.text} <Src src={b.also_scoring.src} />
          </div>
        )}
      </div>
    ),
    team: (
      <Card key="team" className="gap-2 py-4">
        <CardHeader className="flex-row flex-wrap items-center gap-2 px-4">
          <CardTitle className="flex-[1_1_10rem] leading-snug">Who on our team looks at what</CardTitle>
          <Mover k="team" />
        </CardHeader>
        <CardContent className="flex flex-col px-4">
          {b.team.length ? (
            b.team.map((t, i) => (
              <Row key={i}>
                <span className="flex w-full items-center gap-2 sm:w-48">
                  <Avatar name={t.role} />
                  <b>{t.role}</b>
                </span>
                <span className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]">{t.task}</span>
                <Src src={t.src} />
              </Row>
            ))
          ) : (
            <Empty>No team tasks found.</Empty>
          )}
        </CardContent>
      </Card>
    ),
  }

  const reqRows = (rows: any[], tone: 'red' | 'amber' | 'grey', withdrawn = false) =>
    rows.length ? (
      rows.map((r) => (
        <Row key={r.id}>
          <b>{r.id}</b>
          <span className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]">{r.text}</span>
          <Chip tone={tone}>{r.priority}</Chip>
          {withdrawn && <Chip>Withdrawn</Chip>}
          <Src src={r.src} />
        </Row>
      ))
    ) : (
      <Empty>None.</Empty>
    )

  return (
    <>
      <TopBar brief={b} proposalId={id}>
        <span className="text-muted-foreground">
          <a className="hidden text-muted-foreground underline-offset-4 hover:underline md:inline" href="#/">Your deals</a>
          <span className="hidden md:inline"> / </span>
          <b className="text-foreground">{p.name}</b>
        </span>
        <span className="flex-1" />
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline">Brief info</Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="flex w-64 flex-col items-start gap-2">
            {b.buyer?.rfp_reference && <Chip>{b.buyer.rfp_reference}</Chip>}
            <Chip tone="blue">{b.files.length} files read</Chip>
            <Chip tone={b.stats.ok === b.stats.total ? 'green' : 'amber'}>
              {b.stats.ok} of {b.stats.total} quotes verified
            </Chip>
            <a className={buttonVariants({ variant: 'outline' })} href={`#/proposals/${id}`}>All proposals</a>
            <Label className="text-xs font-normal text-muted-foreground">
              As of
              <Input type="date" className="h-11 w-auto" value={b.as_of} onChange={(e) => e.target.value && setAsOf(e.target.value)} />
            </Label>
            {b.as_of_fixed && <Button variant="outline" onClick={() => setAsOf(null)}>Today</Button>}
          </PopoverContent>
        </Popover>
      </TopBar>

      <div className="mx-auto grid max-w-[1440px] items-start gap-6 p-4 md:grid-cols-[minmax(0,1fr)_minmax(340px,min(40%,520px))] md:p-6">
        <main ref={main} className="flex min-w-0 flex-col gap-4">
          <header id="sec-buyer" className="flex flex-col gap-1">
            <h1 className="text-xl leading-tight font-bold">{buyer}</h1>
            {b.buyer && (
              <p className="text-muted-foreground">
                {b.buyer.buying} <Src src={b.buyer.src} />
              </p>
            )}
          </header>

          <section id="sec-top" aria-labelledby="top-h" className="flex flex-col gap-2">
            <h2 id="top-h" className="text-base font-semibold">Your top 3</h2>
            {top.length ? (
              <ol className="flex flex-col gap-2">
                {top.map((t, i) => (
                  <li key={t.key} data-row className={cn('flex flex-col gap-2 rounded-xl border px-4 py-3', t.loud ? 'border-inverse bg-inverse text-inverse-foreground' : 'bg-card')}>
                    <div className="flex items-start gap-3">
                      <span aria-hidden="true" className={cn('mt-0.5 grid size-6 flex-none place-items-center rounded-full text-xs font-bold', t.loud ? 'bg-warning-strong text-foreground' : 'bg-muted')}>{i + 1}</span>
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        {t.badge && <Badge variant="urgent">{t.badge}</Badge>}
                        <b className="leading-snug">{t.title}</b>
                        <span className={cn('line-clamp-3 text-sm', t.loud ? 'text-inverse-muted' : 'text-muted-foreground')}>{t.meta}</span>
                        <Src src={t.src} className={t.loud ? 'text-inverse-muted' : undefined} />
                      </div>
                    </div>
                    {t.action && <div className={cn('flex flex-wrap items-center gap-2 pl-9', t.loud && '[&_label]:text-inverse-foreground')}>{t.action}</div>}
                  </li>
                ))}
              </ol>
            ) : (
              <Card className="px-4 py-3">Nothing needs you right now{nd ? `. Next date: ${nd.name}, ${when(nd, b)}` : ''}.</Card>
            )}
            {nd && b.do_next && nd.key !== b.do_next.key && (
              <p className="text-xs text-muted-foreground">Next date (no action for you): {nd.name}, {when(nd, b)} <Src src={nd.src} /></p>
            )}
          </section>

            <p className="-mt-2 text-xs text-muted-foreground">
              {b.files.length} files read · {b.stats.ok} of {b.stats.total} quotes verified
              {b.as_of_fixed && (
                <>
                  {' · '}counted from {b.as_of} (demo date){' '}
                  <Button variant="link" size="sm" className="h-auto min-h-11 px-1 text-xs" onClick={() => setAsOf(null)}>Use today</Button>
                </>
              )}
            </p>

          <section id="sec-dates" aria-labelledby="dates-h" className="flex flex-col gap-2">
            <h2 id="dates-h" className="text-base font-semibold">
              Key dates <span className="text-xs font-normal text-muted-foreground">your time ({b.zones.ae.label}) first</span>
            </h2>
            <Card className="gap-0 px-4 py-1">
              {b.deadlines.length ? (
                b.deadlines.map((d) => (
                  <Row key={d.key} className={d.done ? 'text-muted-foreground line-through' : undefined}>
                    <span className="w-20 flex-none"><Chip tone={d.days <= 14 ? 'amber' : 'grey'}>{days(d.days)}</Chip></span>
                    <span className="min-w-0 flex-[1_1_12rem]">
                      <b>{d.name}</b>
                      <span className="block text-xs text-muted-foreground">{when(d, b)}{d.moved_from && ` · moved, was ${d.moved_from}`}</span>
                    </span>
                    <Src src={d.src} />
                  </Row>
                ))
              ) : (
                <Empty>No upcoming deadlines as of {b.as_of}.</Empty>
              )}
            </Card>
          </section>

          <section id="sec-gonogo" aria-labelledby="bid-h" className="flex flex-col gap-2">
            <h2 id="bid-h" className="text-base font-semibold">Should we bid?</h2>
            <Card className="flex-row flex-wrap items-center gap-2 px-4 py-3">
              <Chip tone={fitTone}>{b.fit.assessed === 0 ? 'Not assessed' : b.fit.met === b.fit.total ? 'All met' : 'Check'}</Chip>
              <span className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]">
                <b>{b.fit.total === 0 ? 'No knock-outs found' : b.fit.assessed === 0 ? `${b.fit.total} knock-outs, no capability data yet` : `${b.fit.met} of ${b.fit.total} knock-outs met`}</b>
                {checks.length > 0 && <span> · check {checks.map((k) => k.id).join(', ')} before bidding</span>}
              </span>
              <Badge variant="outline">Sample Orbit data</Badge>
              {b.fit.items.length > 0 && (
                <div id="sec-knockouts" className="flex basis-full flex-col">
                  <span className="pt-1 text-xs text-muted-foreground">Must-haves ({b.fit.labels.join(', ')}: pass or fail)</span>
                  {b.fit.items.filter((k) => allMet || k.status !== 'Met').map((k) => (
                    <Row key={k.id}>
                      <Chip tone={k.status === 'Met' ? 'green' : 'amber'}>{k.status}</Chip>
                      <span className="line-clamp-2 min-w-0 flex-[1_1_12rem]"><b>{k.id}</b> {k.text}</span>
                      <Chip tone="red">{k.priority}</Chip>
                      <Src src={k.src} />
                    </Row>
                  ))}
                  {b.fit.items.some((k) => k.status === 'Met') && (
                    <Button variant="ghost" size="sm" className="self-start px-0" aria-expanded={allMet} onClick={() => setAllMet(!allMet)}>
                      {allMet ? 'Hide the met ones' : `Show ${b.fit.items.filter((k) => k.status === 'Met').length} met (${b.fit.items.filter((k) => k.status === 'Met').map((k) => k.id).join(', ')})`}
                    </Button>
                  )}
                </div>
              )}
            </Card>
            {b.headline[0] && (
              <p data-row>
                {b.headline[0].label}: <b>{b.headline[0].value}</b> <Src src={b.headline[0].src} />
              </p>
            )}
          </section>

          <section id="sec-scoring" aria-labelledby="score-h" className="flex flex-col gap-2">
            <h2 id="score-h" className="text-base font-semibold">How {buyer} scores</h2>
            <Card className="gap-0 px-4 py-1">
              {b.scoring.length ? (
                b.scoring.map((sc, i) => (
                  <Row key={i}>
                    <b className="w-10 flex-none text-right">{sc.weight_pct}%</b>
                    <span className="min-w-0 flex-[1_1_12rem]">
                      {sc.criterion}
                      <span className="block text-xs text-muted-foreground">{sc.where_assessed}</span>
                    </span>
                    <Src src={sc.src} />
                  </Row>
                ))
              ) : (
                <Empty>No scoring weights found.</Empty>
              )}
            </Card>
          </section>

          <section id="sec-wants" aria-labelledby="wants-h" className="flex flex-col gap-2">
            <h2 id="wants-h" className="text-base font-semibold">Who wants what at {buyer}</h2>
            <Card className="gap-0 px-4 py-1">
              {b.groups.length ? (
                b.groups.map((g, i) => (
                  <Row key={i}>
                    <span className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]">
                      <b>{g.name}</b>: {g.wants}. <span className="text-muted-foreground">Lead with: {g.lead_with}.</span>
                    </span>
                    <Src src={g.src} />
                  </Row>
                ))
              ) : (
                <Empty>No buying groups found.</Empty>
              )}
            </Card>
          </section>

          <section id="sec-terms" aria-labelledby="terms-h" className="flex flex-col gap-2">
            <h2 id="terms-h" className="text-base font-semibold">Unusual terms</h2>
            {b.terms.length ? (
              ['Deal Desk', 'Legal'].map((o) => {
                const ts = b.terms.filter((t) => t.owner === o)
                if (!ts.length) return null
                return (
                  <Card key={o} className="gap-0 px-4 py-2">
                    <div className="flex flex-wrap items-center gap-2 pb-1">
                      <Chip tone={o === 'Legal' ? 'violet' : 'blue'}>For {o} · {ts.length}</Chip>
                      <span className="flex-1" />
                      <CopyBtn label={`Copy for ${o}`} text={termsText(o)} />
                    </div>
                    {(allTerms ? ts : ts.slice(0, 3)).map((t, i) => (
                      <Row key={i}>
                        <span className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]">{t.text}</span>
                        <Src src={t.src} />
                      </Row>
                    ))}
                    {ts.length > 3 && (
                      <Button variant="ghost" size="sm" className="self-start px-0" aria-expanded={allTerms} onClick={() => setAllTerms(!allTerms)}>
                        {allTerms ? 'Show fewer' : `Show all ${ts.length}`}
                      </Button>
                    )}
                  </Card>
                )
              })
            ) : (
              <Empty>No unusual terms found.</Empty>
            )}
          </section>

          <section id="sec-contacts" aria-labelledby="contacts-h" className="flex flex-col gap-2">
            <h2 id="contacts-h" className="text-base font-semibold">Who you may contact</h2>
            {b.contact_rule && (
              <div data-row className="rounded-lg bg-danger px-3 py-2 text-danger-foreground">
                {b.contact_rule.text} <Src src={b.contact_rule.src} className="text-danger-foreground" />
              </div>
            )}
            <Card className="gap-0 px-4 py-1">
              {b.contacts.length ? (
                b.contacts.map((c, i) => (
                  <Row key={i}>
                    <span className="min-w-0 flex-[1_1_12rem]">
                      <b>{c.name}</b> · {c.role}
                    </span>
                    {c.email && <a className={cn(buttonVariants({ variant: 'link', size: 'sm' }), 'px-0')} href={`mailto:${c.email}`}>{c.email}</a>}
                    <Src src={c.src} />
                  </Row>
                ))
              ) : (
                <Empty>No contacts found.</Empty>
              )}
            </Card>
          </section>

          <Accordion type="multiple" value={open} onValueChange={setOpen}>
            <AccordionItem value="full" id="sec-full" data-fold="full" className="rounded-xl border bg-card px-4 last:border-b">
              <AccordionTrigger className="text-sm font-semibold hover:no-underline">
                <span className="flex-1">
                  Full brief
                  <span className="block text-xs font-normal text-muted-foreground">Done ticks and passed dates, all watch-outs, team questions, deal plan, {b.requirements.total} requirements, timeline, sources</span>
                </span>
              </AccordionTrigger>
              <AccordionContent forceMount className="flex flex-col gap-3">
          <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="gap-4">
            <TabsList aria-label="Full brief sections" className="w-full justify-start overflow-x-auto [scrollbar-width:none] md:w-fit">
              {TABS.map((t) => (
                <TabsTrigger key={t} value={t} className="flex-none px-3">{t}</TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="Details" forceMount data-tab="Details" className="flex flex-col gap-3">
              <Accordion type="multiple" value={open} onValueChange={setOpen} className="flex flex-col gap-2">
                {b.learned.length > 0 && (
                  <Fold id="learned" title="Learned from you" count={b.learned.length}>
                    {b.learned.map((l) => (
                      <Row key={l.id}>
                        <span className="min-w-0 flex-1">
                          {l.what}
                          {l.was && <span className="text-xs text-muted-foreground"> (was {l.was})</span>}
                          <div className="text-xs text-muted-foreground">
                            {l.carried ? `Carried over from ${l.from ?? 'another brief'}` : l.from ? `You told me on ${l.from}` : 'You told me'} · {l.at} · {l.scope}
                            {l.wording && ' · applies when this package is read again'}
                          </div>
                        </span>
                        <Button variant="outline" size="sm" onClick={() => api.undoPref(l.id).then(reload)}>Undo</Button>
                      </Row>
                    ))}
                  </Fold>
                )}

                <Fold id="watch-all" title="All watch-outs" count={b.watch.length}>
                  {b.watch.map(watchRow)}
                </Fold>

                <Fold id="deadlines" title="All deadlines" count={b.deadlines.length}>
                  {b.deadlines.length ? (
                    <Table className="min-w-[560px]">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Due in</TableHead>
                          <TableHead>Milestone</TableHead>
                          <TableHead>Your time ({b.zones.ae.label})</TableHead>
                          <TableHead>Client time ({b.zones.client.label})</TableHead>
                          <TableHead>Source</TableHead>
                          <TableHead>Done</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {b.deadlines.map((d) => (
                          <TableRow key={d.key} data-row className="align-top">
                            <TableCell><Chip tone={d.days <= 14 ? 'amber' : 'grey'}>{days(d.days)}</Chip></TableCell>
                            <TableCell className="whitespace-normal">
                              <b>{d.name}</b>
                              {d.moved_from && <div className="text-xs text-muted-foreground">was {d.moved_from}</div>}
                            </TableCell>
                            {d.ae === d.client ? (
                              <TableCell colSpan={2}>{d.ae}</TableCell>
                            ) : (
                              <>
                                <TableCell>{d.ae}</TableCell>
                                <TableCell>{d.client}</TableCell>
                              </>
                            )}
                            <TableCell className="whitespace-normal"><Src src={d.src} /></TableCell>
                            <TableCell>{done(d)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <Empty>No upcoming deadlines.</Empty>
                  )}
                  {b.passed.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {b.passed.length} passed: {b.passed.map((d) => `${d.name} (${d.ae})`).join(', ')}
                    </p>
                  )}
                </Fold>

                <Fold id="questions" title="Questions for our team" count={b.questions.length}>
                  <Chip tone="violet">Routed by your contact map</Chip>
                  {b.questions.length ? (
                    b.questions.map((q) => (
                      <div data-row className="flex flex-col gap-1.5 border-t py-2 first:border-t-0" key={q.key}>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <Badge variant="secondary">{q.topic}</Badge>
                          {q.requirement_id && <b>{q.requirement_id}</b>}
                          <Src src={q.src} />
                        </div>
                        <div>{q.question}</div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="flex flex-1 flex-wrap items-center gap-2">
                            <Avatar name={q.owner} />
                            {q.owner === 'Unassigned' ? (
                              <>
                                <b>Unassigned</b> <AssignOwner topic={q.topic} names={owners} save={assign} />
                              </>
                            ) : (
                              <span>
                                <b>{q.owner}</b> <span className="text-muted-foreground">· {q.topic} owner</span>
                              </span>
                            )}
                          </span>
                          {done(q)}
                          <CopyBtn
                            primary
                            label="Copy for Slack"
                            text={`@${q.owner} ${q.question} (${[q.requirement_id, q.src[0]?.where].filter(Boolean).join(', ')})`}
                          />
                        </div>
                      </div>
                    ))
                  ) : (
                    <Empty>No open questions for the team.</Empty>
                  )}
                </Fold>

                <Fold id="deal-plan" title="Deal plan" count={b.deal_order.length}>
                  <div className="flex flex-col gap-3">{b.deal_order.map((k: string) => blocks[k])}</div>
                </Fold>

                {b.headline.length > 1 && (
                  <Fold id="goals" title="Goals and volumes" count={b.headline.length - 1}>
                    {b.headline.slice(1).map((h, i) => (
                      <Row key={i}>
                        <span>{h.label}: <b>{h.value}</b> <Src src={h.src} /></span>
                      </Row>
                    ))}
                  </Fold>
                )}
              </Accordion>
            </TabsContent>

            <TabsContent value="Requirements" forceMount data-tab="Requirements" id="sec-requirements">
              <Card className="gap-1 px-4 py-4">
                <CardTitle>{b.requirements.total} requirements with a priority</CardTitle>
                <h3 className="mt-3 font-semibold">Pass or fail</h3>
                {reqRows(b.requirements.knockouts, 'red')}
                <h3 className="mt-3 font-semibold">Sounds mandatory, but is not</h3>
                {reqRows(b.requirements.sounds_mandatory, 'amber')}
                <h3 className="mt-3 font-semibold">Withdrawn</h3>
                {reqRows(b.requirements.withdrawn, 'grey', true)}
              </Card>
            </TabsContent>


            <TabsContent value="Timeline" forceMount data-tab="Timeline" id="sec-timeline">
              <Card className="gap-1 px-4 py-4">
                <CardTitle>Full timeline</CardTitle>
                {b.timeline.length ? (
                  b.timeline.map((d) => (
                    <Row key={d.key} className={d.passed ? 'text-muted-foreground' : ''}>
                      <span className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]">
                        <b>{d.name}</b> {d.passed && <Chip>Passed</Chip>}
                        <div className="text-xs">{when(d, b)}</div>
                        {d.moved_from && <div className="text-xs text-muted-foreground">was {d.moved_from}</div>}
                      </span>
                      <Src src={d.src} />
                    </Row>
                  ))
                ) : (
                  <Empty>No dates found.</Empty>
                )}
              </Card>
            </TabsContent>

            <TabsContent value="Sources" forceMount data-tab="Sources" id="sec-sources">
              <Card className="gap-1 px-4 py-4">
                <CardTitle>Sources read</CardTitle>
                {b.files.map((f, i) => (
                  <Row key={i}>
                    <b>{f.label}</b>
                    <span className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]">{f.name}</span>
                    <Chip>{f.kind}</Chip>
                    <Chip>{f.role}</Chip>
                    {f.tabs > 0 && <span className="text-xs text-muted-foreground">{f.tabs} tabs</span>}
                  </Row>
                ))}
                <p className="text-xs text-muted-foreground">
                  {b.stats.ok} of {b.stats.total} quotes were found word for word at the location they cite.
                </p>
              </Card>
            </TabsContent>
          </Tabs>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </main>

        <aside id="chat" className="min-w-0 md:sticky md:top-4 md:max-h-[calc(100vh-32px)] md:overflow-y-auto">
          <Chat proposalId={id} brief={b} reload={reload} focus={focus} />
        </aside>
      </div>

      {/* What the chat just pointed at: read out to screen readers; on a phone, a bar with the way back to the chat */}
      <div role="status" aria-live="polite" className={cn('fixed inset-x-0 bottom-0 z-10 md:sr-only', !target && 'sr-only')}>
        {target && (
          <div className="m-3 flex items-center gap-2 rounded-xl bg-inverse px-4 py-1 text-inverse-foreground shadow-lg">
            <span className="flex-1 text-sm">Showing in the brief: {target.label}</span>
            <Button variant="secondary" size="sm" onClick={() => (setTarget(null), document.getElementById('chat')?.scrollIntoView())}>Back to chat</Button>
          </div>
        )}
      </div>
    </>
  )
}
