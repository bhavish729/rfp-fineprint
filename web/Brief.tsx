// The brief Daniel reads between calls: deadlines first, then go/no-go, actions and the deal plan. Every fact carries its source.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { api, type Brief, type ProposalDetail } from './api.ts'
import { Avatar, Chip, Src, TopBar } from './ui.tsx'
import Chat from './Chat.tsx'
import './brief.css'

type Tab = 'Brief' | 'Requirements' | 'Commercial' | 'Timeline' | 'Sources'
const TABS: Tab[] = ['Brief', 'Requirements', 'Commercial', 'Timeline', 'Sources']
const BAR_COLORS = ['#2563EB', '#7C3AED', '#F59E0B']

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
    <button type="button" className={primary ? 'btn primary' : 'btn'} onClick={copy}>
      {copied ? 'Copied' : label}
    </button>
  )
}

/** A collapsed section: native details/summary, so keyboard and screen readers work with no extra code. */
const Fold = ({ title, count, children }: { title: string; count?: number; children: ReactNode }) => (
  <details className="fold">
    <summary>
      <span className="grow">{title}</span>
      {count != null && <span className="chip grey">{count}</span>}
    </summary>
    <div className="fold-body stack-sm">{children}</div>
  </details>
)

const Empty = ({ children }: { children: ReactNode }) => <p className="muted small">{children}</p>

function AssignOwner({ topic, names, save }: { topic: string; names: string[]; save: (topic: string, who: string) => Promise<unknown> }) {
  const [v, setV] = useState('')
  const [err, setErr] = useState('')
  return (
    <form
      className="row"
      onSubmit={(e) => {
        e.preventDefault()
        if (v.trim()) save(topic, v.trim()).catch((x: Error) => setErr(x.message))
      }}
    >
      <input className="date" list={`owners-${topic}`} placeholder={`Who owns ${topic}?`} value={v} maxLength={60} onChange={(e) => setV(e.target.value)} />
      <datalist id={`owners-${topic}`}>{names.map((n) => <option key={n} value={n} />)}</datalist>
      <button type="submit" className="btn">Assign</button>
      {err && <span className="muted small">{err}</span>}
    </form>
  )
}

export default function BriefPage({ id }: { id: number }) {
  const [p, setP] = useState<ProposalDetail | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('Brief')
  const reload = useCallback(
    () =>
      void api
        .proposal(id)
        .then((d) => (setP(d), setError('')))
        .catch((e: Error) => setError(e.message)),
    [id],
  )
  useEffect(reload, [reload])

  if (error && !p)
    return (
      <div className="page">
        <p>
          Could not load this brief: {error}. <a href="#/">Back to proposals</a>
        </p>
      </div>
    )
  if (!p) return <div className="page muted">Loading the brief…</div>
  const b = p.brief
  if (!b)
    return (
      <div className="page">
        <p>
          {p.status === 'error' ? `Building this brief failed${p.error ? `: ${p.error}` : '.'}` : 'This brief is still being built.'}{' '}
          <a href={`#/proposals/${id}`}>See the progress</a>
        </p>
      </div>
    )

  const setAsOf = (value: string | null) => api.savePref({ proposal_id: null, key: 'as_of', value }).then(reload)
  const done = (item: { key: string; done: boolean }) => (
    <label className="done">
      <input type="checkbox" checked={item.done} onChange={(e) => api.task(id, item.key, e.target.checked).then(reload)} /> Done
    </label>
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
      <span className="row">
        {d !== 0 && <Chip tone="violet">{d < 0 ? 'Moved up' : 'Moved down'} · your preference</Chip>}
        <button type="button" className="btn" aria-label="Move block up" disabled={i === 0} onClick={() => move(k, -1)}>↑</button>
        <button type="button" className="btn" aria-label="Move block down" disabled={i === b.deal_order.length - 1} onClick={() => move(k, 1)}>↓</button>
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

  const blocks: Record<string, ReactNode> = {
    terms: (
      <div className="card" key="terms">
        <div className="row">
          <span className="card-title grow">Unusual terms for Deal Desk and Legal</span>
          <Mover k="terms" />
        </div>
        {b.terms.length ? (
          <>
            {b.terms.map((t, i) => (
              <div className="line row" key={i}>
                <Chip tone={t.owner === 'Legal' ? 'violet' : 'blue'}>{t.owner}</Chip>
                <span className="grow fill">{t.text}</span>
                <Src src={t.src} />
              </div>
            ))}
            <div className="row">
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
      </div>
    ),
    groups: (
      <div className="stack" key="groups">
        <div className="row">
          <span className="card-title grow">Buying groups</span>
          <Mover k="groups" />
        </div>
        {b.groups.length ? (
          <div className="groups">
            {b.groups.map((g, i) => (
              <div className="card stack-sm" key={i}>
                <span className="gbar" style={{ background: BAR_COLORS[i % 3] }} />
                <b>{g.name}</b>
                <span className="muted small">{g.size}</span>
                <span>{g.wants}</span>
                <div className="row">
                  <span className="tag">
                    Lead with: <b>{g.lead_with}</b>
                  </span>
                  <Src src={g.src} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty>No buying groups found.</Empty>
        )}
        {b.also_scoring && (
          <div className="muted small">
            Also scoring: {b.also_scoring.text} <Src src={b.also_scoring.src} />
          </div>
        )}
      </div>
    ),
    team: (
      <div className="card" key="team">
        <div className="row">
          <span className="card-title grow">Who on our team looks at what</span>
          <Mover k="team" />
        </div>
        {b.team.length ? (
          b.team.map((t, i) => (
            <div className="line row" key={i}>
              <span className="row role">
                <Avatar name={t.role} />
                <b>{t.role}</b>
              </span>
              <span className="grow fill">{t.task}</span>
              <Src src={t.src} />
            </div>
          ))
        ) : (
          <Empty>No team tasks found.</Empty>
        )}
      </div>
    ),
  }

  const reqRows = (rows: any[], tone: 'red' | 'amber' | 'grey', withdrawn = false) =>
    rows.length ? (
      rows.map((r) => (
        <div className="line row" key={r.id}>
          <b>{r.id}</b>
          <span className="grow fill">{r.text}</span>
          <Chip tone={tone}>{r.priority}</Chip>
          {withdrawn && <Chip>Withdrawn</Chip>}
          <Src src={r.src} />
        </div>
      ))
    ) : (
      <Empty>None.</Empty>
    )

  return (
    <>
      <TopBar>
        <span className="muted">
          <span className="crumb">Proposals / </span><b className="ink">{p.name}</b>
        </span>
        <span className="grow" />
        <details className="bar-more">
          <summary className="btn">Brief info</summary>
          <div className="bar-pop card stack-sm">
            {b.buyer?.rfp_reference && <Chip>{b.buyer.rfp_reference}</Chip>}
            <Chip tone="blue">{b.files.length} files read</Chip>
            <Chip tone={b.stats.ok === b.stats.total ? 'green' : 'amber'}>
              {b.stats.ok} of {b.stats.total} quotes verified
            </Chip>
            <a className="btn" href={`#/proposals/${id}`}>All proposals</a>
            <label className="row small muted">
              As of
              <input type="date" className="date" value={b.as_of} onChange={(e) => e.target.value && setAsOf(e.target.value)} />
            </label>
            {b.as_of_fixed && (
              <button type="button" className="btn" onClick={() => setAsOf(null)}>Today</button>
            )}
          </div>
        </details>
      </TopBar>

      <div className="page brief">
        <main className="brief-main">
          {b.as_of_fixed && (
            <div className="demo-date row">
              <Chip tone="amber">Demo date</Chip>
              <span className="grow">Counted from {b.as_of}, not today.</span>
              <button type="button" className="btn" onClick={() => setAsOf(null)}>Use today</button>
            </div>
          )}
          <div className="next">
            {nd ? (
              <>
                <span className="pill">Next deadline · {inDays(nd.days)}</span>
                <b className="next-name">{nd.name}</b>
                <div className="next-when">
                  {nd.ae === nd.client ? (
                    <div>{nd.ae}</div>
                  ) : (
                    <>
                      <div><b>{nd.ae}</b> {b.zones.ae.label}</div>
                      <div>{nd.client} {b.zones.client.label}</div>
                    </>
                  )}
                </div>
                <Src src={nd.src} />
              </>
            ) : (
              <span>No upcoming deadlines as of {b.as_of}</span>
            )}
          </div>

          <div role="tablist" aria-label="Brief sections" className="tabs">
            {TABS.map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>

          {tab === 'Brief' && (
            <div className="sections">
              <div className={`card gonogo ${fitTone}`}>
                <Chip tone={fitTone}>{b.fit.assessed === 0 ? 'Not assessed' : b.fit.met === b.fit.total ? 'All met' : 'Check'}</Chip>
                <span className="grow fill">
                  <b>{b.fit.total === 0 ? 'No knock-outs found' : b.fit.assessed === 0 ? `${b.fit.total} knock-outs, no capability data` : `${b.fit.met} of ${b.fit.total} knock-outs met`}</b>
                  {checks.length > 0 && <span> · check {checks.map((k) => k.id).join(', ')} before bidding</span>}
                </span>
                <Chip tone="amber">Sample Orbit data</Chip>
              </div>

              <section className="stack-sm" aria-labelledby="watch-h">
                <h2 id="watch-h" className="h-sm">Watch out for</h2>
                {b.watch.length ? (
                  b.watch.slice(0, 3).map((w, i) => (
                    <div className="watch" key={i}>
                      <span className={w.conflict ? 'dot red' : 'dot'} />
                      <span className="fill">
                        {w.conflict && <Chip tone="red">Conflict</Chip>} {w.text} <Src src={w.src} />
                      </span>
                    </div>
                  ))
                ) : (
                  <Empty>Nothing to watch out for.</Empty>
                )}
              </section>

              {b.do_next && (
                <div className="card do-next row">
                  <span className="pill">Do this next · {inDays(b.do_next.days)}</span>
                  <div className="grow fill">
                    <b>{b.do_next.name}</b>
                    <div className="muted small">
                      {when(b.do_next, b)} <Src src={b.do_next.src} />
                    </div>
                  </div>
                  {b.contacts[0]?.email && (
                    <a
                      className="btn primary"
                      href={`mailto:${b.contacts[0].email}?subject=${encodeURIComponent(`${b.do_next.name} - ${b.buyer?.rfp_reference ?? ''}`)}`}
                    >
                      Draft email
                    </a>
                  )}
                  {done(b.do_next)}
                </div>
              )}

              <div className="buyer-line">
                <h1>{b.buyer ? `${b.buyer.name}: ${b.buyer.buying}` : p.name}</h1>
                {b.buyer && <Src src={b.buyer.src} />}
                {b.headline[0] && (
                  <div>
                    {b.headline[0].label}: <b>{b.headline[0].value}</b> <Src src={b.headline[0].src} />
                  </div>
                )}
              </div>

              <div className="folds">
                {b.learned.length > 0 && (
                  <Fold title="Learned from you" count={b.learned.length}>
                    {b.learned.map((l) => (
                      <div className="row line" key={l.id}>
                        <span className="grow">
                          {l.what}
                          {l.was && <span className="muted small"> (was {l.was})</span>}
                          <div className="muted small">
                            {l.carried ? `Carried over from ${l.from ?? 'another brief'}` : l.from ? `You told me on ${l.from}` : 'You told me'} · {l.at} · {l.scope}
                            {l.wording && ' · applies when this package is read again'}
                          </div>
                        </span>
                        <button type="button" className="btn" onClick={() => api.undoPref(l.id).then(reload)}>Undo</button>
                      </div>
                    ))}
                  </Fold>
                )}

                <Fold title="All watch-outs" count={b.watch.length}>
                  {b.watch.map((w, i) => (
                    <div className="line watch" key={i}>
                      <span className={w.conflict ? 'dot red' : 'dot'} />
                      <span className="fill">
                        {w.conflict && <Chip tone="red">Conflict</Chip>} {w.text} <Src src={w.src} />
                      </span>
                    </div>
                  ))}
                </Fold>

                <Fold title="Knock-outs" count={b.fit.total}>
                  {b.fit.items.length ? (
                    b.fit.items.map((k) => (
                      <div className="line row nowrap" key={k.id}>
                        <Chip tone={k.status === 'Met' ? 'green' : 'amber'}>{k.status}</Chip>
                        <span className="grow fill">
                          <b>{k.id}</b> {k.text}
                        </span>
                        <Chip tone="red">{k.priority}</Chip>
                        <Src src={k.src} />
                      </div>
                    ))
                  ) : (
                    <Empty>No pass-or-fail requirements found.</Empty>
                  )}
                  <div className="muted small">{b.fit.labels.join(', ')}: pass or fail</div>
                </Fold>

                <Fold title={`How ${buyer} scores`} count={b.scoring.length}>
                  {b.scoring.length ? (
                    b.scoring.map((s, i) => (
                      <div className="score" key={i}>
                        <div className="row nowrap">
                          <span className="grow">{s.criterion}</span>
                          <b>{s.weight_pct}%</b>
                        </div>
                        <div className="track">
                          <div style={{ width: `${Math.min(100, s.weight_pct * 4)}%` }} />
                        </div>
                        <div className="muted small">
                          {s.where_assessed} <Src src={s.src} />
                        </div>
                      </div>
                    ))
                  ) : (
                    <Empty>No scoring weights found.</Empty>
                  )}
                </Fold>

                <Fold title="All deadlines" count={b.deadlines.length}>
                  {b.deadlines.length ? (
                    <div className="scroll">
                      <table className="dl">
                        <thead>
                          <tr>
                            <th>Due in</th>
                            <th>Milestone</th>
                            <th>Your time ({b.zones.ae.label})</th>
                            <th>Client time ({b.zones.client.label})</th>
                            <th>Source</th>
                            <th>Done</th>
                          </tr>
                        </thead>
                        <tbody>
                          {b.deadlines.map((d) => (
                            <tr key={d.key}>
                              <td>
                                <Chip tone={d.days <= 14 ? 'amber' : 'grey'}>{days(d.days)}</Chip>
                              </td>
                              <td>
                                <b>{d.name}</b>
                                {d.moved_from && <div className="muted small">was {d.moved_from}</div>}
                              </td>
                              {d.ae === d.client ? (
                                <td colSpan={2}>{d.ae}</td>
                              ) : (
                                <>
                                  <td>{d.ae}</td>
                                  <td>{d.client}</td>
                                </>
                              )}
                              <td>
                                <Src src={d.src} />
                              </td>
                              <td>{done(d)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <Empty>No upcoming deadlines.</Empty>
                  )}
                  {b.passed.length > 0 && (
                    <p className="muted small">
                      {b.passed.length} passed: {b.passed.map((d) => `${d.name} (${d.ae})`).join(', ')}
                    </p>
                  )}
                </Fold>

                <Fold title="Questions for our team" count={b.questions.length}>
                  <Chip tone="violet">Routed by your contact map</Chip>
                  {b.questions.length ? (
                    b.questions.map((q) => (
                      <div className="line stack-sm" key={q.key}>
                        <div className="row small">
                          <span className="tag">{q.topic}</span>
                          {q.requirement_id && <b>{q.requirement_id}</b>}
                          <Src src={q.src} />
                        </div>
                        <div>{q.question}</div>
                        <div className="row">
                          <span className="row grow">
                            <Avatar name={q.owner} />
                            {q.owner === 'Unassigned' ? (
                              <span>
                                <b>Unassigned</b> <AssignOwner topic={q.topic} names={owners} save={assign} />
                              </span>
                            ) : (
                              <span>
                                <b>{q.owner}</b> <span className="muted">· {q.topic} owner</span>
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

                <Fold title={`Who we may contact at ${buyer}`} count={b.contacts.length}>
                  {b.contacts.length ? (
                    b.contacts.map((c, i) => (
                      <div className="line" key={i}>
                        <b>{c.name}</b> · {c.role}
                        <div className="row">
                          {c.email && <a className="tap" href={`mailto:${c.email}`}>{c.email}</a>}
                          <Src src={c.src} />
                        </div>
                      </div>
                    ))
                  ) : (
                    <Empty>No contacts found.</Empty>
                  )}
                  {b.contact_rule && (
                    <div className="rule">
                      {b.contact_rule.text} <Src src={b.contact_rule.src} />
                    </div>
                  )}
                </Fold>

                <Fold title="Deal plan" count={b.deal_order.length}>
                  {b.deal_order.map((k: string) => blocks[k])}
                </Fold>

                {b.headline.length > 1 && (
                  <Fold title="Goals and volumes" count={b.headline.length - 1}>
                    {b.headline.slice(1).map((h, i) => (
                      <div className="line" key={i}>
                        {h.label}: <b>{h.value}</b> <Src src={h.src} />
                      </div>
                    ))}
                  </Fold>
                )}
              </div>
            </div>
          )}

          {tab === 'Requirements' && (
            <div className="card">
              <div className="card-title">{b.requirements.total} requirements with a priority</div>
              <h3>Pass or fail</h3>
              {reqRows(b.requirements.knockouts, 'red')}
              <h3>Sounds mandatory, but is not</h3>
              {reqRows(b.requirements.sounds_mandatory, 'amber')}
              <h3>Withdrawn</h3>
              {reqRows(b.requirements.withdrawn, 'grey', true)}
            </div>
          )}

          {tab === 'Commercial' && blocks.terms}

          {tab === 'Timeline' && (
            <div className="card">
              <div className="card-title">Full timeline</div>
              {b.timeline.length ? (
                b.timeline.map((d) => (
                  <div className={d.passed ? 'line row passed' : 'line row'} key={d.key}>
                    <span className="grow fill">
                      <b>{d.name}</b> {d.passed && <Chip>Passed</Chip>}
                      <div className="small">{when(d, b)}</div>
                      {d.moved_from && <div className="muted small">was {d.moved_from}</div>}
                    </span>
                    <Src src={d.src} />
                  </div>
                ))
              ) : (
                <Empty>No dates found.</Empty>
              )}
            </div>
          )}

          {tab === 'Sources' && (
            <div className="card">
              <div className="card-title">Sources read</div>
              {b.files.map((f, i) => (
                <div className="line row" key={i}>
                  <b>{f.label}</b>
                  <span className="grow fill">{f.name}</span>
                  <Chip>{f.kind}</Chip>
                  <Chip>{f.role}</Chip>
                  {f.tabs > 0 && <span className="muted small">{f.tabs} tabs</span>}
                </div>
              ))}
              <p className="muted small">
                {b.stats.ok} of {b.stats.total} quotes were found word for word at the location they cite.
              </p>
            </div>
          )}
        </main>

        <aside className="brief-aside">
          <Chat proposalId={id} brief={b} reload={reload} />
        </aside>
      </div>
    </>
  )
}
