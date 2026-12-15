// The brief Daniel reads between calls. "At a glance" is the 20% that drives his decisions, drawn rather than listed:
// every date in one band, then six tiles. Every other section is one click away in the row of tabs, and the chat holds the rest.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, Check, Copy, MessageCircle, TriangleAlert } from 'lucide-react'
import { api, type Brief, type ProposalDetail } from './api.ts'
import { PREFS_CHANGED } from './Profile.tsx'
import { Logo } from './Dashboard.tsx'
import { Avatar, Chip, Src, TopBar, type Tone } from './ui.tsx'
import Chat, { SECTIONS, type Focus, type Section } from './Chat.tsx'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

const VIEWS = {
  glance: 'At a glance',
  dates: 'Dates',
  musts: 'Can we bid?',
  scoring: 'Scoring',
  unusual: 'Things to watch',
  plan: 'Terms and buyers',
  questions: 'Questions',
  about: 'About',
} as const
type View = keyof typeof VIEWS
const BAR = ['bg-primary', 'bg-primary/80', 'bg-primary/60', 'bg-primary/45', 'bg-primary/30', 'bg-primary/20']
const BAR_COLORS = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3']

/** How soon: red within a week, amber within three, grey after. One rule for every countdown on the page. */
const urgency = (n: number): Tone => (n <= 7 ? 'red' : n <= 21 ? 'amber' : 'grey')
const BAND = { red: 'border-destructive/50 bg-danger/50', amber: 'border-warning-strong/70 bg-warning/50', grey: 'bg-card', green: 'bg-card', violet: 'bg-card', blue: 'bg-card' }
const days = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `${n} days`)
/** "ae ET · client IST", or the date once when it has no time (both zones read the same). */
const when = (d: { ae: string; client: string }, b: Brief) =>
  d.ae === d.client ? d.ae : `${d.ae} ${b.zones.ae.label} · ${d.client} ${b.zones.client.label}`
const where = (src: { where: string }[]) => src.map((s) => s.where).join(', ')
/** One source link per address, for a tile whose facts share a source. */
const uniq = <T extends { where: string }>(src: T[]) => src.filter((s, i) => src.findIndex((x) => x.where === s.where) === i)

function CopyBtn({ text, label, primary, icon }: { text: string; label: string; primary?: boolean; icon?: boolean }) {
  const [copied, setCopied] = useState(false)
  const copy = () =>
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  return (
    <Button type="button" size={icon ? 'icon' : 'sm'} variant={primary ? 'default' : 'outline'} onClick={copy} aria-label={icon ? (copied ? 'Copied' : label) : undefined} title={icon ? label : undefined}>
      {icon ? (copied ? <Check /> : <Copy />) : copied ? 'Copied' : label}
    </Button>
  )
}

/** One line of a list. `data-row` is what the chat rings when it points at a fact in it. */
const Row = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div data-row className={cn('flex flex-wrap items-center gap-2 border-t py-2 first:border-t-0', className)}>{children}</div>
)
const Empty = ({ children }: { children: ReactNode }) => <p className="text-xs text-muted-foreground">{children}</p>
/** A titled block inside a section; `id` is what the chat points at. */
const Block = ({ id, title, aside, children }: { id?: string; title: ReactNode; aside?: ReactNode; children: ReactNode }) => (
  <Card id={id} className="gap-1 px-4 py-4">
    <div className="flex flex-wrap items-center gap-2">
      <CardTitle className="flex-[1_1_10rem] leading-snug">{title}</CardTitle>
      {aside}
    </div>
    {children}
  </Card>
)

// Module level, not inside the page: a tile holds an open source viewer, which a re-render of the page must not close.
/** A glance tile: one drawn answer; its heading opens the full section. */
const Tile = ({ id: sec, title, hint, to, show, children }: { id?: string; title: string; hint: string; to: View; show: (v: View) => void; children: ReactNode }) => (
  <section id={sec} className="flex min-w-0 flex-col rounded-xl border bg-card">
    <h2>
      <button type="button" onClick={() => show(to)} className="group flex min-h-11 w-full items-center gap-2 rounded-t-xl px-4 text-left text-sm font-semibold hover:bg-accent">
        <span className="flex-1">{title}</span>
        <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5" />
      </button>
    </h2>
    <div className="flex flex-1 flex-col gap-2 px-4 pb-4">
      <p className="-mt-1.5 text-xs text-muted-foreground">{hint}</p>
      {children}
    </div>
  </section>
)
const Big = ({ children }: { children: ReactNode }) => <p className="text-2xl leading-tight font-bold tracking-tight tabular-nums">{children}</p>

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
  const [view, setView] = useState<View>('glance')
  const [chatOpen, setChatOpen] = useState(false) // phone only: the chat is a full screen one tap away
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

  // The chat drives the page through this: open the section the fact is in, scroll to it and ring it for a moment.
  const main = useRef<HTMLElement>(null)
  const [target, setTarget] = useState<{ el: HTMLElement; label: string; n: number } | null>(null)
  const focus: Focus = useCallback(({ section, where }) => {
    const root = main.current
    if (!root) return false
    const sec = section ? root.querySelector<HTMLElement>(`#sec-${section}`) : null
    const sel = where ? `[data-where="${CSS.escape(where)}"]` : ''
    // in the named section first; else the first place it shows (the glance comes first in the page)
    const hit = where ? (sec?.querySelector<HTMLElement>(sel) ?? (sec ? null : root.querySelector<HTMLElement>(sel))) : null
    const el = hit ?? sec
    if (!el) return false
    const v = (el.closest<HTMLElement>('[data-view]')?.dataset.view ?? 'glance') as View
    setView(v)
    setChatOpen(false) // on a phone the chat covers the page; step aside so he sees the ring
    setTarget({ el: hit?.closest<HTMLElement>('[data-row]') ?? el, label: (section && SECTIONS[section]) || VIEWS[v], n: Date.now() })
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
  const show = (v: View) => {
    setView(v)
    main.current?.scrollTo({ top: 0 }) // laptop: the page scrolls inside main
    if (matchMedia('(max-width: 767px)').matches) scrollTo({ top: 0 })
  }

  if (error && !p)
    return (
      <div className="p-6">
        Could not load this brief: {error}. <a className="text-primary underline" href="#/">Back to your deals</a>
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
  const done = (item: { key: string; done: boolean }, className?: string) => (
    <Label className={cn('min-h-11 cursor-pointer font-normal text-muted-foreground', className)}>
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
  const mover = (k: string) => {
    const i = b.deal_order.indexOf(k)
    const d = i - DEFAULT_ORDER.indexOf(k)
    return (
      <span className="flex items-center gap-1">
        {d !== 0 && <Chip tone="violet">{d < 0 ? 'Moved up' : 'Moved down'} · your preference</Chip>}
        <Button type="button" variant="outline" size="icon" aria-label="Move block up" disabled={i === 0} onClick={() => move(k, -1)}><ArrowUp /></Button>
        <Button type="button" variant="outline" size="icon" aria-label="Move block down" disabled={i === b.deal_order.length - 1} onClick={() => move(k, 1)}><ArrowDown /></Button>
      </span>
    )
  }
  const buyer = b.buyer?.name ?? p.name
  // one tap saves the owner for every brief; "Learned from you" then shows it with Undo
  const assign = (topic: string, who: string) => api.savePref({ proposal_id: null, origin: id, key: 'contact_map', value: { [topic]: who } }).then(reload)
  const owners = [...new Set(Object.values(b.prefs.contact_map).filter((n) => !/^Person [A-Z]$/.test(n)))]
  const checks = b.fit.assessed ? b.fit.items.filter((k) => k.status !== 'Met') : [] // not assessed is not a failure
  const termsText = (o: string) => b.terms.filter((t) => t.owner === o).map((t) => `- ${t.text} (${where(t.src)})`).join('\n')
  const unassigned = b.questions.filter((q) => q.owner === 'Unassigned' && !q.done)
  const priorities = [...new Set(b.fit.items.map((k) => k.priority))] // the buyer's own labels, as written
  /** The date the documents disagree on, when this is it. */
  const clash = (d: { name: string }) => b.flags.find((f) => f.text.startsWith(d.name + ':'))
  const hero = b.do_next ?? b.next_deadline
  const later = b.deadlines.filter((d) => d.key !== hero?.key)
  const weekday = (d: { at: number; ae: string; client: string }) =>
    d.ae === d.client ? '' : new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: b.zones.ae.tz }).format(d.at) + ' '
  const clashOf = (d: { name: string }) => {
    const f = clash(d)
    return f ? (
      <span className="flex flex-wrap items-center gap-x-2">
        <Chip tone="red">Documents disagree</Chip>
        <Src src={f.src} />
      </span>
    ) : null
  }

  const blocks: Record<string, ReactNode> = {
    terms: (
      <Block key="terms" id="sec-terms" title="Unusual terms for Deal Desk and Legal" aside={mover('terms')}>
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
              {['Deal Desk', 'Legal'].map((o) => <CopyBtn key={o} label={`Copy for ${o}`} text={termsText(o)} />)}
            </div>
          </>
        ) : (
          <Empty>No unusual terms found.</Empty>
        )}
      </Block>
    ),
    groups: (
      <Block key="groups" id="sec-wants" title={`Who wants what at ${buyer}`} aside={mover('groups')}>
        {b.groups.length ? (
          <div className="grid gap-x-6 gap-y-4 pt-2 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
            {b.groups.map((g, i) => (
              <div key={i} data-row className="flex flex-col gap-1.5">
                <span aria-hidden="true" className={cn('h-1 w-10 rounded-full', BAR_COLORS[i % 3])} />
                <b>{g.name}</b>
                <span className="text-xs text-muted-foreground">{g.size}</span>
                <span>{g.wants}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">Lead with: <b>{g.lead_with}</b></Badge>
                  <Src src={g.src} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty>No buying groups found.</Empty>
        )}
        {b.also_scoring && (
          <div data-row className="pt-2 text-xs text-muted-foreground">
            Also scoring: {b.also_scoring.text} <Src src={b.also_scoring.src} />
          </div>
        )}
      </Block>
    ),
    team: (
      <Block key="team" id="sec-team" title="Who on our team looks at what" aside={mover('team')}>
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
      </Block>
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
  const pane = (v: View) => ({ 'data-view': v, hidden: view !== v, className: 'flex flex-col gap-3' })

  return (
    <div className="brief-page flex flex-col md:h-dvh">
      <TopBar brief={b} proposalId={id}>
        <span className="text-muted-foreground">
          <a className="hidden text-muted-foreground underline-offset-4 hover:underline md:inline" href="#/">Your deals</a>
          <span className="hidden md:inline"> / </span>
          <b className="text-foreground">{p.name}</b>
        </span>
        <span className="flex-1" />
      </TopBar>

      <div className="md:grid md:min-h-0 md:flex-1 md:grid-cols-[minmax(0,1fr)_clamp(340px,34vw,480px)]">
        <main ref={main} className="@container min-w-0 p-4 pb-24 md:overflow-y-auto md:px-6 md:pt-0 md:pb-6">
          <div className="mx-auto flex max-w-[900px] flex-col gap-3">
            {/* the buyer and the section row stay put while a section scrolls under them (phone: the row only, and opening a section returns to the top) */}
            <div className="z-10 bg-background max-md:contents md:sticky md:top-0 md:-mx-6 md:px-6">
            <header id="sec-buyer" className="flex gap-3 md:pt-4">
              {/* the same generated logo tile the deal has on the dashboard */}
              <Logo name={p.name} id={id} />
              <div className="flex min-w-0 flex-col">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <h1 className="text-2xl leading-tight font-bold tracking-tight">{buyer}</h1>
                  {b.buyer?.rfp_reference && <span className="text-xs text-muted-foreground">{b.buyer.rfp_reference}</span>}
                </div>
                {b.buyer && (
                  <p data-row>
                    {b.buyer.buying} <Src src={b.buyer.src} />
                  </p>
                )}
                {b.headline[0] && (
                  <p data-row className="text-muted-foreground">
                    {b.headline[0].label}: {b.headline[0].value} <Src src={b.headline[0].src} />
                  </p>
                )}
              </div>
            </header>

            <nav aria-label="Sections of the brief" className="sticky top-0 z-10 -mx-4 flex gap-1 overflow-x-auto bg-background px-4 py-1 [scrollbar-width:none] md:static md:mx-0 md:px-0 md:pt-2">
              {(Object.keys(VIEWS) as View[]).map((v) => (
                <button key={v} type="button" aria-current={view === v ? 'page' : undefined} onClick={() => show(v)}
                  className={cn('min-h-11 flex-none rounded-full px-3 text-sm md:px-2.5 font-medium whitespace-nowrap transition-colors duration-150',
                    view === v ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}>
                  {VIEWS[v]}
                  {v === 'questions' && unassigned.length > 0 && <span className="ml-1.5 rounded-full bg-warning-strong px-1.5 text-xs font-bold text-foreground">{unassigned.length}</span>}
                </button>
              ))}
            </nav>
            </div>

            {/* ---------- at a glance: the 20% ---------- */}
            <div id="sec-top" {...pane('glance')}>
              <section id="sec-dates" aria-labelledby="dates-h" className={cn('rounded-xl border-2 px-4 pt-1 pb-3 shadow-sm @2xl:px-5', BAND[hero ? urgency(hero.days) : 'grey'])}>
                <div className="flex items-center gap-2">
                  <h2 id="dates-h" className="flex-1 text-sm font-semibold">
                    What is due and when <span className="font-normal text-muted-foreground">· your time ({b.zones.ae.label}) first</span>
                  </h2>
                  <Button variant="ghost" size="sm" className="-mr-2" onClick={() => show('dates')}>
                    All dates <ArrowRight />
                  </Button>
                </div>
                {hero ? (
                  <div className="grid gap-x-8 gap-y-3 @2xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
                    <div data-row className="flex flex-col gap-0.5">
                      <p className="flex items-baseline gap-2">
                        <span className="text-5xl leading-none font-bold tracking-tight tabular-nums">{hero.days}</span>
                        <span className="text-base font-semibold">{hero.days === 0 ? 'days left: due today' : hero.days === 1 ? 'day left' : 'days left'}</span>
                      </p>
                      <b className="pt-1 text-base leading-snug">{hero.name}</b>
                      <span>{weekday(hero)}{hero.ae}{hero.ae !== hero.client && ` ${b.zones.ae.label}`}</span>
                      {hero.ae !== hero.client && <span className="text-sm text-muted-foreground">{hero.client} {b.zones.client.label} for {buyer}</span>}
                      {hero.moved_from && <span className="text-sm text-muted-foreground">Moved, was {hero.moved_from}</span>}
                      {clashOf(hero)}
                      <Src src={hero.src} />
                    </div>
                    <ol className="flex flex-col text-sm">
                      {later.slice(0, 3).map((d) => (
                        <li key={d.key} data-row className={cn('flex items-baseline gap-3 border-t border-foreground/10 py-1.5 @2xl:first:border-t-0', !d.vendor_action && 'text-muted-foreground')}>
                          <Chip tone={urgency(d.days)} className="w-16 flex-none justify-center font-semibold tabular-nums">{days(d.days)}</Chip>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="flex flex-wrap items-baseline gap-x-2">
                              <b className={cn('leading-snug', d.done && 'line-through')}>{d.name}</b>
                              <Src src={d.src} />
                            </span>
                            <span className="text-muted-foreground">{when(d, b)}{d.moved_from && ` · moved, was ${d.moved_from}`}</span>
                            {clashOf(d)}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : (
                  <p className="text-muted-foreground">No upcoming dates as of {b.as_of}.</p>
                )}
              </section>

              <div className="grid gap-3 @md:grid-cols-2">
                <Tile show={show} id="sec-gonogo" title="Can we bid?" hint="Requirements the buyer marks pass or fail. Miss one and we are out." to="musts">
                  <Big>
                    {b.fit.total === 0 ? 'None found' : b.fit.assessed === 0 ? 'Not assessed' : b.fit.met === b.fit.total ? `All ${b.fit.total} met` : `${b.fit.met} of ${b.fit.total} met`}
                  </Big>
                  <div className="flex flex-wrap gap-x-1.5 gap-y-3 py-1">
                    {b.fit.items.map((k) => (
                      <Src key={k.id} src={k.src} label={
                        <Chip tone={b.fit.assessed === 0 ? 'grey' : k.status === 'Met' ? 'green' : 'amber'} className="h-7 px-2.5 text-xs font-semibold">{k.id}</Chip>
                      } />
                    ))}
                  </div>
                  {checks.map((k) => (
                    <p key={k.id} className="line-clamp-3"><b>Check {k.id}:</b> {k.text}</p>
                  ))}
                  <p className="mt-auto flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {priorities.map((l) => <Chip key={l} tone="red">{l}</Chip>)}
                    {b.fit.total > 0 && (b.fit.assessed === 0 ? `${b.fit.total} to pass, no capability data yet` : 'checked against sample Orbit data')}
                  </p>
                </Tile>

                <Tile show={show} title="How they pick a winner" hint="What share of the score each part of our answer gets." to="scoring">
                  {b.scoring.length ? (
                    <>
                      <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
                        {b.scoring.map((sc, i) => <span key={i} className={BAR[Math.min(i, BAR.length - 1)]} style={{ width: `${sc.weight_pct}%` }} />)}
                      </div>
                      <ul className="flex flex-col gap-0.5">
                        {b.scoring.map((sc, i) => (
                          <li key={i} className="flex gap-2">
                            <b className="w-9 flex-none text-right tabular-nums">{sc.weight_pct}%</b>
                            <span>{sc.criterion}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-auto flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                                                <Src src={uniq(b.scoring.flatMap((sc) => sc.src))} />
                      </p>
                    </>
                  ) : (
                    <Empty>No scoring weights found.</Empty>
                  )}
                </Tile>

                <Tile show={show} title="Things to watch" hint="Conflicts, moved dates and traps in the documents." to="unusual">
                  {b.watch.length ? (
                    <>
                      {b.watch.slice(0, 3).map((w, i) => (
                        <div key={i} data-row className="flex flex-col gap-0.5">
                          {w.conflict && <Chip tone="red" className="self-start">Documents disagree</Chip>}
                          <span className="line-clamp-2">{w.text}</span>
                          <Src src={w.src} />
                        </div>
                      ))}
                      {b.watch.length > 3 && <p className="mt-auto text-xs text-muted-foreground">+{b.watch.length - 3} more</p>}
                    </>
                  ) : (
                    <Empty>Nothing unusual found.</Empty>
                  )}
                </Tile>

                <Tile show={show} title="Contract terms to flag" hint="Payment and legal terms Deal Desk and Legal should see early." to="plan">
                  {b.terms.length ? (
                    <>
                      {/* who gets how many: one tinted box per team, in that team's colour */}
                      <div className="grid grid-cols-2 gap-2">
                        {['Deal Desk', 'Legal'].map((o) => (
                          <div key={o} className={cn('flex items-baseline gap-2 rounded-lg px-3 py-2', o === 'Legal' ? 'bg-learned text-learned-foreground' : 'bg-info text-info-foreground')}>
                            <span className="text-2xl leading-none font-bold tabular-nums">{b.terms.filter((t) => t.owner === o).length}</span>
                            <span className="text-sm font-medium">for {o}</span>
                          </div>
                        ))}
                      </div>
                      <ul className="flex flex-col divide-y">
                        {b.terms.slice(0, 3).map((t, i) => (
                          <li key={i} data-row className="flex flex-wrap items-baseline gap-x-2 py-1.5">
                            <Chip tone={t.owner === 'Legal' ? 'violet' : 'blue'}>{t.owner}</Chip>
                            <span className="min-w-0 flex-[1_1_12rem]">{t.text}</span>
                            <Src src={t.src} />
                          </li>
                        ))}
                      </ul>
                      {b.terms.length > 3 && <p className="mt-auto text-xs text-muted-foreground">+{b.terms.length - 3} more</p>}
                    </>
                  ) : (
                    <Empty>No unusual terms found.</Empty>
                  )}
                </Tile>

                <Tile show={show} title="Who is buying" hint="The groups at the buyer and what to lead with for each." to="plan">
                  {b.groups.length ? (
                    <>
                      <ul className="flex flex-col gap-2">
                        {b.groups.map((g, i) => (
                          <li key={i} className="flex min-w-0 flex-col">
                            <b>{g.name}</b>
                            <span>{g.wants}</span>
                            <span className="text-muted-foreground">Lead with: {g.lead_with}</span>
                          </li>
                        ))}
                      </ul>
                      <Src src={uniq(b.groups.flatMap((g) => g.src))} className="mt-auto" />
                    </>
                  ) : (
                    <Empty>No buying groups found.</Empty>
                  )}
                </Tile>

                <Tile show={show} title="Questions for our team" hint="What we need answered inside Orbit before we respond." to="questions">
                  {b.questions.length ? (
                    <>
                      <Big>{b.questions.filter((q) => !q.done).length} open</Big>
                      <ul className="flex flex-wrap gap-1.5">
                        {[...new Set(b.questions.filter((q) => !q.done).map((q) => q.owner))].map((o) => (
                          <li key={o}>
                            <Chip tone={o === 'Unassigned' ? 'amber' : 'grey'}>{o} · {b.questions.filter((q) => !q.done && q.owner === o).length}</Chip>
                          </li>
                        ))}
                      </ul>
                      {unassigned.length > 0 && (
                        <Button variant="outline" size="sm" className="mt-auto self-start" onClick={() => show('questions')}>Assign {unassigned.length}</Button>
                      )}
                    </>
                  ) : (
                    <Empty>No open questions for the team.</Empty>
                  )}
                </Tile>
              </div>

              <section id="sec-contacts" aria-label="Who you may contact" data-row className="flex items-start gap-3 rounded-xl border bg-card px-4 py-3">
                <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 flex-none text-warning-foreground" />
                <div className="flex min-w-0 flex-1 flex-col">
                  {b.contacts[0] ? (
                    <b>
                      Only contact {b.contacts[0].name}
                      {b.contacts.length > 1 && <span className="font-normal"> (backup: {b.contacts.slice(1).map((c) => c.name).join(', ')})</span>}
                    </b>
                  ) : (
                    <b>No buyer contact found</b>
                  )}
                  {b.contact_rule && <span>{b.contact_rule.text}</span>}
                  <span className="flex flex-wrap items-center gap-x-3">
                    {b.contacts[0]?.email && <a className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4 md:min-h-0" href={`mailto:${b.contacts[0].email}`}>{b.contacts[0].email}</a>}
                    <Src src={uniq([...(b.contact_rule?.src ?? []), ...b.contacts.flatMap((c) => c.src)])} />
                  </span>
                </div>
              </section>

              <p className="text-xs text-muted-foreground">
                {b.files.length} {b.files.length === 1 ? 'file' : 'files'} read · {b.stats.ok} of {b.stats.total} quotes verified
                {b.as_of_fixed && (
                  <>
                    {' · '}counted from {b.as_of} (demo date){' '}
                    <Button variant="link" size="sm" className="h-auto min-h-11 px-1 text-xs" onClick={() => setAsOf(null)}>Use today</Button>
                  </>
                )}
              </p>
            </div>

            {/* ---------- the rest, one click away. Always in the page (hidden) so the chat can find a fact and open its section ---------- */}
            <div {...pane('dates')}>
              <Block id="sec-deadlines" title={<>Still to come <span className="text-xs font-normal text-muted-foreground">· your time ({b.zones.ae.label}) first</span></>}>
                {b.deadlines.length ? (
                  b.deadlines.map((d) => (
                    <Row key={d.key}>
                      <span className="w-20 flex-none"><Chip tone={urgency(d.days)}>{days(d.days)}</Chip></span>
                      <span className={cn('flex min-w-0 flex-[1_1_12rem] flex-col', d.done && 'text-muted-foreground line-through')}>
                        <b>{d.name}</b>
                        <span className="text-xs text-muted-foreground">{when(d, b)}{d.moved_from && ` · moved, was ${d.moved_from}`}</span>
                      </span>
                      <span className="flex basis-full flex-wrap items-center justify-between gap-x-3 sm:basis-auto">
                        {clashOf(d)}
                        <Src src={d.src} />
                        {d.key === hero?.key && b.contacts[0]?.email && (
                          <Button asChild variant="outline" size="sm">
                            <a href={`mailto:${b.contacts[0].email}?subject=${encodeURIComponent(`${d.name} - ${b.buyer?.rfp_reference ?? ''}`)}`}>Draft email</a>
                          </Button>
                        )}
                        {done(d)}
                      </span>
                    </Row>
                  ))
                ) : (
                  <Empty>No upcoming deadlines as of {b.as_of}.</Empty>
                )}
              </Block>
              <Block id="sec-timeline" title="Full timeline">
                {b.timeline.length ? (
                  b.timeline.map((d) => (
                    <Row key={d.key} className={d.passed ? 'text-muted-foreground' : ''}>
                      <span className="flex min-w-0 flex-[1_1_12rem] flex-col [overflow-wrap:anywhere]">
                        <span><b>{d.name}</b> {d.passed && <Chip>Passed</Chip>}</span>
                        <span className="text-xs">{when(d, b)}{d.moved_from && ` · moved, was ${d.moved_from}`}</span>
                      </span>
                      {clashOf(d)}
                      <Src src={d.src} />
                    </Row>
                  ))
                ) : (
                  <Empty>No dates found.</Empty>
                )}
              </Block>
            </div>

            <div {...pane('musts')}>
              <Block id="sec-knockouts" title="Pass or fail" aside={b.fit.assessed > 0 ? <Badge variant="outline">Sample Orbit data</Badge> : <Chip>Not assessed</Chip>}>
                {b.fit.items.length ? (
                  b.fit.items.map((k) => (
                    <Row key={k.id}>
                      <span className="flex basis-full flex-wrap items-center gap-2">
                        <b>{k.id}</b>
                        {b.fit.assessed > 0 && <Chip tone={k.status === 'Met' ? 'green' : 'amber'}>{k.status}</Chip>}
                        <Chip tone="red">{k.priority}</Chip>
                        <Src src={k.src} />
                      </span>
                      <span className="min-w-0 flex-[1_1_16rem] [overflow-wrap:anywhere]">{k.text}</span>
                      {checks.includes(k) && <CopyBtn icon label="Copy for your SE" text={`${k.id} (${k.priority}): ${k.text} (${where(k.src)}). Can we meet this?`} />}
                    </Row>
                  ))
                ) : (
                  <Empty>No pass-or-fail requirements found.</Empty>
                )}
              </Block>
              <Block id="sec-requirements" title={`${b.requirements.total} requirements with a priority`}>
                <h3 className="mt-2 font-semibold">Sounds mandatory, but is not</h3>
                {reqRows(b.requirements.sounds_mandatory, 'amber')}
                <h3 className="mt-3 font-semibold">Withdrawn</h3>
                {reqRows(b.requirements.withdrawn, 'grey', true)}
              </Block>
            </div>

            <div {...pane('scoring')}>
              <Block id="sec-scoring" title={`How ${buyer} scores`}>
                {b.scoring.length ? (
                  b.scoring.map((sc, i) => (
                    <Row key={i}>
                      <b className="w-10 flex-none text-right tabular-nums">{sc.weight_pct}%</b>
                      <span className="flex min-w-0 flex-[1_1_12rem] flex-col">
                        {sc.criterion}
                        <span className="text-xs text-muted-foreground">{sc.where_assessed}</span>
                      </span>
                      <Src src={sc.src} />
                    </Row>
                  ))
                ) : (
                  <Empty>No scoring weights found.</Empty>
                )}
                {b.also_scoring && (
                  <div data-row className="pt-2 text-xs text-muted-foreground">
                    Who scores: {b.also_scoring.text} <Src src={b.also_scoring.src} />
                  </div>
                )}
              </Block>
            </div>

            <div {...pane('unusual')}>
              <Block id="sec-watch-all" title="Watch-outs">
                {b.watch.map((w, i) => (
                  <Row key={i}>
                    {w.conflict && <Chip tone="red">Documents disagree</Chip>}
                    <span className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]">{w.text}</span>
                    <Src src={w.src} />
                  </Row>
                ))}
              </Block>
            </div>

            <div id="sec-deal-plan" {...pane('plan')}>{b.deal_order.map((k: string) => blocks[k])}</div>

            <div {...pane('questions')}>
              <Block id="sec-questions" title="Questions for our team" aside={<Chip tone="violet">Routed by your contact map</Chip>}>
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
                        <CopyBtn primary label="Copy for Slack" text={`@${q.owner} ${q.question} (${[q.requirement_id, q.src[0]?.where].filter(Boolean).join(', ')})`} />
                      </div>
                    </div>
                  ))
                ) : (
                  <Empty>No open questions for the team.</Empty>
                )}
              </Block>
            </div>

            <div {...pane('about')}>
              <Block id="sec-goals" title="What they want">
                {b.headline.map((h, i) => (
                  <Row key={i}>
                    <span>{h.label}: <b>{h.value}</b> <Src src={h.src} /></span>
                  </Row>
                ))}
              </Block>
              <Block title="Who you may contact">
                {b.contacts.map((c, i) => (
                  <Row key={i}>
                    <span className="min-w-0 flex-[1_1_12rem]"><b>{c.name}</b> · {c.role}</span>
                    {c.email && <a className={cn(buttonVariants({ variant: 'link', size: 'sm' }), 'px-0')} href={`mailto:${c.email}`}>{c.email}</a>}
                    <Src src={c.src} />
                  </Row>
                ))}
              </Block>
              <Block id="sec-learned" title="Learned from you">
                {b.learned.length ? (
                  b.learned.map((l) => (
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
                  ))
                ) : (
                  <Empty>Nothing yet. Tell the chat what to change and it will remember.</Empty>
                )}
                {b.lessons.length > 0 && (
                  <div className="mt-2 text-xs text-muted-foreground">
                    <b className="text-foreground">Read with {b.lessons.length} lesson{b.lessons.length === 1 ? '' : 's'} from your past corrections:</b>
                    <ul className="list-disc pl-4">{b.lessons.map((l, i) => <li key={i}>{l}</li>)}</ul>
                  </div>
                )}
              </Block>
              <Block id="sec-sources" title="Sources read" aside={<Button asChild variant="outline" size="sm"><a href={`#/proposals/${id}`}>RFP package</a></Button>}>
                {b.files.map((f, i) => (
                  <Row key={i}>
                    <b>{f.label}</b>
                    <span className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]">{f.name}</span>
                    <Chip>{f.kind}</Chip>
                    <Chip>{f.role}</Chip>
                    {f.tabs > 0 && <span className="text-xs text-muted-foreground">{f.tabs} tabs</span>}
                  </Row>
                ))}
                <p className="text-xs text-muted-foreground">{b.stats.ok} of {b.stats.total} quotes were found word for word at the location they cite.</p>
                <div className="flex flex-wrap items-end gap-2 pt-2">
                  <Label className="flex-col items-start gap-1 text-xs font-normal text-muted-foreground">
                    Count days from
                    <Input type="date" className="h-11 w-auto" value={b.as_of} onChange={(e) => e.target.value && setAsOf(e.target.value)} />
                  </Label>
                  {b.as_of_fixed && <Button variant="outline" onClick={() => setAsOf(null)}>Use today</Button>}
                </div>
              </Block>
            </div>
          </div>
        </main>

        {/* one chat, never unmounted (a pending Approve card lives in it): beside the page on a laptop, a full screen on a phone */}
        <aside id="chat" aria-label="Ask about this RFP" className={cn('chat-pane flex min-h-0 flex-col max-md:fixed max-md:inset-0 max-md:z-40', !chatOpen && 'max-md:hidden')}>
          <Chat proposalId={id} brief={b} reload={reload} focus={focus} onClose={() => setChatOpen(false)} />
        </aside>
      </div>

      {!chatOpen && !target && (
        <Button variant="outline" className="fixed right-4 bottom-4 z-30 h-14 rounded-full bg-card px-5 text-base shadow-lg md:hidden" onClick={() => setChatOpen(true)}>
          <MessageCircle aria-hidden="true" className="size-5" /> Ask
        </Button>
      )}

      {/* What the chat just pointed at: read out to screen readers; on a phone, a bar with the way back to the chat */}
      <div role="status" aria-live="polite" className={cn('fixed inset-x-0 bottom-0 z-30 md:sr-only', !target && 'sr-only')}>
        {target && (
          <div className="m-3 flex items-center gap-2 rounded-xl border bg-card px-4 py-1 shadow-lg">
            <span className="flex-1 text-sm">Showing in the brief: {target.label}</span>
            <Button variant="outline" size="sm" onClick={() => (setTarget(null), setChatOpen(true))}>Back to chat</Button>
          </div>
        )}
      </div>
    </div>
  )
}
