// Daniel's home screen across every live RFP, designed for a phone between calls (see PERSONA.md, pain 8 and pain 1).
// Reading order: how bad is it (3 numbers) -> what needs him now -> this week by day -> one scoreboard row per deal.
// Everything comes from GET /api/dashboard, built from each deal's brief, so facts and sources match the brief.
import { useCallback, useEffect, useState, type ChangeEvent } from 'react'
import { api, type DashboardData } from './api.ts'
import { Chip, Src, TopBar, type Tone } from './ui.tsx'
import './brief.css'
import './proposals.css'
import './dashboard.css'

type Deadline = DashboardData['deadlines'][number]
type Deal = DashboardData['deals'][number]

const NOW_SHOWN = 3 // more than this and the loud block eats the screen; the rest is one tap away and counted in the tiles
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** A generated logo tile (initials on the deal's colour). Real logos are not available offline and Acme/Globex are placeholders. */
function Logo({ name, id, size = 'md' }: { name: string; id: number; size?: 'xs' | 'sm' | 'md' }) {
  const c = COLORS[id % COLORS.length]
  const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  return <span className={`dash-logo ${size}`} style={{ background: `linear-gradient(135deg, ${c}, ${c}b3)` }} aria-hidden="true">{ini}</span>
}
const COLORS = ['#1d4ed8', '#6d28d9', '#0f766e', '#b45309', '#be185d', '#4338ca'] // dark enough for white initials at 4.5:1
const inDays = (n: number) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)
/** "Mon Nov 30" from the brief's own "Nov 30, 2026, 1:00 PM"; null for free-text dates. */
const dayOf = (s: string) => {
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/.exec(s)
  return m ? `${DAY[new Date(Date.UTC(+m[3], MON.indexOf(m[1]), +m[2])).getUTCDay()]} ${m[1]} ${m[2]}` : null
}
const clock = (s: string) => /, (\d{1,2}:\d{2} [AP]M)$/.exec(s)?.[1] ?? null
const LEVEL: Record<Deal['attention']['level'], [Tone, string]> = { now: ['red', 'Today'], soon: ['amber', 'This week'], later: ['grey', 'Later'] }

/** His time first and biggest, the client's second, with the client's date only when it differs. */
function When({ d, date }: { d: { ae: string; client: string; zones: { ae: string; client: string } }; date?: boolean }) {
  const t = clock(d.ae), c = clock(d.client)
  if (!t || !c) return <span className="dash-when"><b>{d.ae}</b></span> // date only, or written out: both zones read the same
  const next = dayOf(d.client) !== dayOf(d.ae) ? ` (${dayOf(d.client)})` : ''
  return (
    <span className="dash-when">
      <b>{date && dayOf(d.ae) ? `${dayOf(d.ae)} · ` : ''}{t} {d.zones.ae}</b>
      <span className="muted"> · {c} {d.zones.client}{next}</span>
    </span>
  )
}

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
    <li key={d.deal.id + d.key} className={'dash-row' + (d.overdue ? ' overdue' : '') + (d.vendor_action ? '' : ' buyer')}>
      {d.vendor_action ? (
        <label className="done dash-tick" title="Mark done">
          <input type="checkbox" checked={d.done} aria-label={`Done: ${d.name}, ${d.deal.name}`} onChange={(e) => tick(d, e.target.checked)} />
        </label>
      ) : <span className="dash-tick" aria-hidden="true" />}
      <div className="fill grow">
        <div className="dash-line1">
          <b className="dash-name">{d.name}</b>
          <Chip tone={d.overdue ? 'red' : d.days <= 2 ? 'amber' : 'grey'}>{d.overdue ? `${-d.days}d overdue` : d.past ? 'Done' : inDays(d.days)}</Chip>
        </div>
        <When d={d} date={date} />
        <div className="small dash-deal-line">
          <Logo name={d.deal.name} id={d.deal.id} size="sm" />
          <a href={`#/p/${d.deal.id}`}><b>{d.deal.name}</b></a>
          {!d.vendor_action && <span className="muted"> · buyer date, nothing for you to do</span>}
        </div>
        {(d.conflict || d.moved_from) && (
          <div className="dash-flags">
            {d.conflict && <span className="chip red dash-wrap">Sources disagree: confirm the real date first</span>}
            {d.moved_from && <span className="muted small">moved from {d.moved_from}</span>}
          </div>
        )}
        <Src src={d.src} />
      </div>
    </li>
  )

  const overdueN = open.filter((d) => d.overdue).length
  const weekN = open.filter((d) => d.vendor_action && !d.overdue && d.days <= 7).length
  const questions = data?.deals.reduce((n, d) => n + d.open_questions, 0) ?? 0

  return (
    <>
      <TopBar>
        <span className="muted">All deals</span>
        <span className="grow" />
      </TopBar>
      <div className="dash">
        <div className="row dash-head">
          <div className="grow">
            <h1>Your deals</h1>
            {data && <div className="muted small">As of {data.as_of ?? 'today'} · {data.deals.length} live{data.pending.length ? ` · ${data.pending.length} not ready` : ''}</div>}
          </div>
          <label className={'btn primary pr-file' + (busy ? ' off' : '')}>
            {busy ? 'Uploading…' : '+ New RFP'}
            <input type="file" multiple accept=".zip,.docx,.xlsx,.pptx,.pdf,.md,.markdown,.txt,.csv" disabled={busy} onChange={upload} />
          </label>
        </div>
        {err && <div role="alert" className="pr-alert">{err}{!data && <> <button type="button" className="btn" onClick={load}>Try again</button></>}</div>}
        {!data && !err && <p className="muted">Loading your deals…</p>}

        {data && !data.deals.length && !data.pending.length && (
          <section className="card stack dash-empty" aria-labelledby="empty-h">
            <h2 id="empty-h">No deals yet</h2>
            <p className="muted">Drop an RFP package (a zip, or the files themselves) and the brief appears here once it is read.</p>
            <label className={'btn primary pr-file' + (busy ? ' off' : '')}>
              {busy ? 'Uploading…' : '+ New RFP'}
              <input type="file" multiple accept=".zip,.docx,.xlsx,.pptx,.pdf,.md,.markdown,.txt,.csv" disabled={busy} onChange={upload} />
            </label>
          </section>
        )}

        {data && (data.deals.length > 0 || data.pending.length > 0) && (
          <>
            <div className="dash-tiles">
              <span className="dash-sr" role="status">{overdueN} overdue, {weekN} for you in the next 7 days, {questions} open questions</span>
              <div className={'dash-tile' + (overdueN ? ' red' : '')}><b>{overdueN}</b><span>overdue</span></div>
              <div className={'dash-tile' + (weekN ? ' amber' : '')}><b>{weekN}</b><span>for you in 7 days</span></div>
              <div className="dash-tile blue"><b>{questions}</b><span>open questions</span></div>
            </div>

            {data.pending.map((p) => (
              <div className="card row" key={p.id}>
                <b className="grow fill">{p.name}</b>
                {p.status === 'processing' ? <Chip tone="blue">Reading files</Chip> : <Chip tone="red">Needs attention</Chip>}
                <a className="btn" href={`#/proposals/${p.id}`}>{p.status === 'processing' ? 'See progress' : 'See what failed'}</a>
              </div>
            ))}

            {data.deals.length > 1 && (
              <div className="dash-filter" role="group" aria-label="Show deadlines for">
                <button type="button" aria-pressed={only == null} onClick={() => setOnly(null)}>All deals</button>
                {data.deals.map((d) => (
                  <button type="button" key={d.id} aria-pressed={only === d.id} onClick={() => setOnly(only === d.id ? null : d.id)}>
                    <Logo name={d.name} id={d.id} size="xs" />{d.name.replace(/\s+(Corporation|Corp\.?|Co\.?|Inc\.?|Ltd\.?|LLC)$/i, '')}
                  </button>
                ))}
              </div>
            )}

            {now.length > 0 && (
              <section className="dash-now" aria-labelledby="now-h">
                <h2 id="now-h">Needs you now</h2>
                <ul>{(moreNow ? now : now.slice(0, NOW_SHOWN)).map((d) => row(d, true))}</ul>
                {now.length > NOW_SHOWN && (
                  <button type="button" className="btn dash-more" onClick={() => setMoreNow(!moreNow)}>{moreNow ? 'Show fewer' : `Show ${now.length - NOW_SHOWN} more that need you now`}</button>
                )}
              </section>
            )}

            <section className="stack" aria-labelledby="week-h">
              <h2 id="week-h" className="sec">Next 7 days <span className="muted small">your time ({data.deadlines[0]?.zones.ae ?? 'ET'}) first, then the client's</span></h2>
              {days.length === 0 && <p className="muted small">Nothing else due this week{only != null ? ' for this deal' : ''}.</p>}
              {days.map(([k, rows]) => (
                <div className="card dash-list" key={k}>
                  <h3 className="dash-day"><span className={'dash-badge ' + (rows[0].days <= 1 ? 'red' : rows[0].days <= 3 ? 'amber' : 'blue')}>{k}</span> <span className="muted">{inDays(rows[0].days)}</span></h3>
                  <ul>{rows.map((d) => row(d))}</ul>
                </div>
              ))}
              {later.length > 0 && (
                <details className="card dash-list">
                  <summary>Later · {later.length} more</summary>
                  <ul>{later.map((d) => row(d, true))}</ul>
                </details>
              )}
              {doneRows.length > 0 && (
                <details className="card dash-list">
                  <summary>{doneRows.length} done</summary>
                  <ul>{doneRows.map((d) => row(d, true))}</ul>
                </details>
              )}
            </section>

            <section className="stack" aria-labelledby="win-h">
              <h2 id="win-h" className="sec">Can we win? <span className="muted small">most urgent first · tap a deal for the detail</span></h2>
              {data.deals.length === 0 && <p className="muted">No finished briefs yet.</p>}
              {data.deals.map((d, i) => <DealCard key={d.id} d={d} open={i === 0 && d.attention.level === 'now'} />)}
            </section>
          </>
        )}
      </div>
    </>
  )
}

function DealCard({ d, open }: { d: Deal; open: boolean }) {
  const [tone, label] = LEVEL[d.attention.level]
  const f = d.fit
  const shown = f.assessed ? f.checks.slice(0, 3) : [] // no capability data: every knock-out is "unknown", not worth listing
  const score = !f.total ? 'No knock-outs found' : f.assessed ? `${f.met} of ${f.total} knock-outs met` : `${f.total} knock-outs, not checked`
  return (
    <details className={`dash-deal ${f.tone}`} open={open}>
      <summary>
        <Logo name={d.name} id={d.id} />
        <span className="fill grow">
          <span className="dash-line1">
            <b className="dash-name">{d.name}</b>
            <Chip tone={f.tone as Tone}>{f.label}</Chip>
          </span>
          <span className="dash-score">{score}</span>
          <span className="dash-counts">
            {d.conflicts.length > 0 && <Chip tone="red">{d.conflicts.length} conflict{d.conflicts.length > 1 ? 's' : ''}</Chip>}
            {d.overdue > 0 && <Chip tone="red">{d.overdue} overdue</Chip>}
            <Chip tone={d.open_questions ? 'amber' : 'grey'}>{d.open_questions} questions</Chip>
            {d.deal_desk_terms > 0 && <Chip tone="blue">{d.deal_desk_terms} for Deal Desk</Chip>}
            <Chip tone={tone}>{label === 'Today' ? 'Act today' : label}</Chip>
          </span>
        </span>
        <span className="dash-chev" aria-hidden="true">›</span>
      </summary>

      <div className="dash-body">
        {d.buying && <div className="muted small fill">{d.buying}</div>}
        <div className="dash-call"><Chip tone="amber">Sample Orbit data</Chip>{f.total > 0 && !f.assessed && <span className="muted small">No capability data for this deal's knock-outs yet: not a no-bid.</span>}</div>
        {shown.map((k) => (
          <div className="line row nowrap" key={k.id}>
            <Chip tone="amber">Check</Chip>
            <span className="grow fill clamp"><b>{k.id}</b> {k.text}</span>
            <Chip tone="red">{k.priority}</Chip>
            <Src src={k.src} />
          </div>
        ))}
        {f.assessed > 0 && f.checks.length > shown.length && <div className="muted small">+{f.checks.length - shown.length} more in the brief</div>}
        {d.conflicts.slice(0, 1).map((c, i) => (
          <div className="line watch" key={i}>
            <span className="dot red" />
            <span className="fill"><Chip tone="red">Conflict</Chip> {c.text} <Src src={c.src} /></span>
          </div>
        ))}
        {d.conflicts.length > 1 && <div className="muted small">+{d.conflicts.length - 1} more conflicts in the brief</div>}
        <div className="small">
          {d.next ? <>Next for you: <b>{d.next.name}</b> · <When d={d.next} date /> <Src src={d.next.src} /></> : <span className="muted">Nothing left for you to do before the deadline.</span>}
        </div>
        {d.buying_groups > 0 && <div className="muted small">{d.buying_groups} buying groups to plan around</div>}
        <a className="btn" href={`#/p/${d.id}`}>Open brief</a>
      </div>
    </details>
  )
}
