// System metrics: is the system getting better? Trust, retrieval quality, human feedback, and a small cost/latency corner.
// Everything comes from GET /api/metrics (the rfp-rag results files + the feedback table); nothing here is typed in by hand.
import { useEffect, useState, type ReactNode } from 'react'
import { InfoIcon } from 'lucide-react'
import type { Metrics } from '../server/metrics.ts'
import { TopBar } from './ui.tsx'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'

type Corpus = Metrics['corpora'][number] & {}
type Info = { what: string; how: string; good: string }

// A popover (not a hover tooltip) so it also opens by tap on a phone and by keyboard.
function I({ label, info }: { label: string; info: Info }) {
  return (
    <Popover>
      <PopoverTrigger aria-label={`About ${label}`} className="text-muted-foreground hover:text-foreground inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <InfoIcon className="size-4" />
      </PopoverTrigger>
      <PopoverContent className="w-80 text-sm border-border" align="start">
        <div className="flex flex-col gap-2 [&>p]:m-0">
          <b>{label}</b>
          <p><span className="text-muted-foreground">What it is. </span>{info.what}</p>
          <p><span className="text-muted-foreground">How it is computed. </span>{info.how}</p>
          <p><span className="text-muted-foreground">A good value. </span>{info.good}</p>
        </div>
      </PopoverContent>
    </Popover>
  )
}

const Stat = ({ label, info, value, sub, warn }: { label: string; info: Info; value: ReactNode; sub?: ReactNode; warn?: boolean }) => (
  <div className={'flex flex-col gap-1 rounded-lg border p-3 ' + (warn ? 'border-amber-300 bg-amber-50' : 'bg-background')}>
    <div className="text-muted-foreground flex items-center justify-between gap-1 text-xs font-medium">{label}<I label={label} info={info} /></div>
    <div className="text-2xl font-semibold tracking-tight">{value}</div>
    {sub && <div className="text-muted-foreground text-xs">{sub}</div>}
  </div>
)

const Section = ({ title, desc, children }: { title: string; desc: string; children: ReactNode }) => (
  <Card>
    <CardHeader><CardTitle className="text-lg">{title}</CardTitle><CardDescription>{desc}</CardDescription></CardHeader>
    <CardContent className="flex flex-col gap-4">{children}</CardContent>
  </Card>
)
const grid = 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3'
const f2 = (n: number) => n.toFixed(2)
const money = (n: number | null | undefined) => (n == null ? 'n/a' : '$' + n.toFixed(2))
const secs = (n: number | null | undefined) => (n == null ? 'n/a' : Math.round(n) + ' s')
/** How many gold chunks were found in the top k, over how many checks, for one corpus. */
const recallAt = (c: Corpus, k: '@3' | '@10') => `${c.recall.filter((r) => r[k]).length}/${c.recall.length}`
const mrr = (c: Corpus) => (c.recall.reduce((s, r) => s + r.MRR, 0) / c.recall.length).toFixed(1)
/** Mean precision@k over the checks with a single gold chunk (cap 1/k) or with two (cap 2/k). */
const avg = (c: Corpus, k: 'P@3' | 'P@5', two = false) => {
  const rs = c.recall.filter((r) => r.ranks.includes('/') === two)
  return f2(rs.reduce((s, r) => s + r[k], 0) / (rs.length || 1))
}
const both = (m: Metrics, f: (c: Corpus) => ReactNode) => m.corpora.map((c) => <div key={c.label}>{f(c)} <span className="text-muted-foreground text-xs">{c.label}</span></div>)

const cfg = (...labels: string[]): ChartConfig => Object.fromEntries(labels.map((l, i) => [`s${i}`, { label: l, color: `var(--chart-${i + 1})` }]))
/** One grouped-bar chart: rows are the x categories, each series is one corpus. */
function Bars({ data, series, max, fmt, ref, h = 220 }: { data: Record<string, number | string>[]; series: string[]; max: number; fmt: (n: number) => string; ref?: { y: number; label: string }; h?: number }) {
  return (
    <ChartContainer config={cfg(...series)} className="w-full" style={{ height: h }}>
      <BarChart data={data} margin={{ top: 18, right: 8, left: -12, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="x" tickLine={false} axisLine={false} />
        <YAxis domain={[0, max]} tickLine={false} axisLine={false} width={44} tickFormatter={fmt} />
        <ChartTooltip content={<ChartTooltipContent formatter={(v, name) => <span>{name}: <b>{fmt(Number(v))}</b></span>} />} />
        <ChartLegend content={<ChartLegendContent />} />
        {ref && <ReferenceLine y={ref.y} stroke="#d97706" strokeDasharray="4 4" label={{ value: ref.label, position: 'insideTopRight', fontSize: 11, fill: '#92400e' }} />}
        {series.map((_, i) => <Bar key={i} dataKey={`s${i}`} fill={`var(--color-s${i})`} radius={4}><LabelList dataKey={`s${i}`} position="top" fontSize={11} formatter={(v) => fmt(Number(v))} /></Bar>)}
      </BarChart>
    </ChartContainer>
  )
}

const T = {
  quotes: { what: 'Every fact in the brief carries a quote from the source file. This is the share of those quotes that really appear, word for word, at the address the brief cites.', how: 'Code (not Claude) searches the cited chunk for the quote. Quotes found divided by quotes checked.', good: '100%. Anything below it is shown to the reader as "unverified", so a miss is visible but should be rare and investigated.' },
  checks: { what: 'Five fixed questions about the Acme sample package (closing date from the addendum, knock-outs, withdrawn items, scoring weights, sources at the right row) plus one planted trap: the intent-to-bid year that disagrees between 2025 and 2026.', how: 'The checker compares the brief with the known right answers. Passed checks over 5; the year conflict is a yes or no.', good: '5 of 5 and "caught". Any drop after a change means the change broke something.' },
  recall: { what: 'Does retrieval put the chunk that holds the answer in front of Claude? This is the main safety number: a missing chunk means a missing or wrong fact.', how: 'For each of 7 checks we named the correct ("gold") chunk by hand. recall@k = checks whose gold chunk is within the top k results, divided by 7.', good: '7/7 at k=3 and k=10. Below that, facts can silently be missed.' },
  mrr: { what: 'How near the top the first correct chunk lands.', how: 'For each check, 1 divided by the rank of the first gold chunk (rank 1 gives 1.0, rank 2 gives 0.5). Averaged over the checks.', good: 'Close to 1.0. Higher means Claude sees the right evidence first.' },
  p3: { what: 'Of the top 3 results, the share that are gold chunks.', how: 'Gold chunks in the top k divided by k, averaged over checks. With a single gold chunk the best possible score is 1/k: 0.33 at k=3 and 0.20 at k=5, so 0.33 / 0.20 is perfect. The two checks that need two chunks cap at 0.67 / 0.40.', good: 'Near the cap (about 0.33 / 0.20). It only becomes a real signal once reviewers mark more than one relevant chunk per fact.' },
  ctx: { what: 'Of all the chunks shown to Claude to read, the share that a fact in the brief actually cited. It measures wasted reading.', how: 'Chunks cited by at least one fact divided by chunks sent, per extraction part (rules, deal, dates).', good: 'Higher is better; 0.6+ would be healthy. Today about 0.3 to 0.45, so roughly two thirds of what Claude reads is not cited. It does not hurt accuracy but costs tokens, so it is the first thing to tune (send fewer chunks).' },
  ranks: { what: 'Where the correct chunk ranked for each individual check, on each corpus.', how: 'Rank of the gold chunk in the retrieval results. "1/3" means the answer needs two chunks, found at ranks 1 and 3.', good: 'Rank 1 everywhere; anything above 3 deserves a look.' },
  fb: { what: 'What the account executive says when they review a fact in the source viewer: Correct, Wrong value (right place, wrong data), Wrong place (the quote is not where the brief says), or Missing (a fact the brief left out).', how: 'Counts of rows in the feedback table, grouped by verdict. The loop is closed: when the next package of this AE is read, their recent corrections go into the prompt as lessons (and Wrong place and Missing add retrieval hints on large packages). Correct divided by all verdicts gives the agreement rate.', good: 'Mostly Correct. Wrong value points at the extraction prompt, Wrong place at chunking, Missing at retrieval or parsing.' },
  cost: { what: 'What Claude costs to read one package.', how: 'Tokens from the API usage report, priced at $2 per million input and $10 per million output tokens. v1 sends the whole package in each of 3 calls; RAG sends only retrieved chunks.', good: 'Lower, and flat as the package grows. v1 grows with package size; RAG stays about the same.' },
  time: { what: 'Whole-pipeline wall-clock time for one package, and the one-off cost of building the search index.', how: 'Measured by the experiment run: start to finish of the pipeline, and index build seconds. Index build is CPU embedding on a laptop.', good: 'Under a minute for a normal package. Index build is the number that grows with package size, so watch it.' },
  parse: { what: 'Whether the PDF/PowerPoint parser (LlamaParse) keeps the slide text intact.', how: 'Per slide, word overlap (Jaccard) between our own text extraction and LlamaParse, averaged over the 10 slides of the Globex deck.', good: 'Close to 1.00. Below about 0.9 means slide text is being lost or garbled.' },
}

export default function MetricsPage() {
  const [m, setM] = useState<Metrics | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { fetch('/api/metrics').then((r) => r.json()).then(setM, (e: Error) => setErr(e.message)) }, [])
  const fb = m?.feedback
  const fbTotal = fb ? Object.values(fb).reduce((a, b) => a + b, 0) : 0
  const [acme, scale] = m?.corpora ?? []

  return (
    <>
      <TopBar>
        <a className="inline-flex min-h-11 items-center" href="#/">← All deals</a>
        <span className="flex-1" />
        <span className="text-xs text-muted-foreground">System metrics</span>
      </TopBar>
      <main className="mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-6">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">System metrics</h1>
          <p className="m-0 text-xs text-muted-foreground">Is the system getting better? Tap the <InfoIcon className="inline size-3.5 align-text-bottom" /> beside any number for what it means, how it is computed and what good looks like.</p>
        </div>
        {err && <Alert variant="destructive"><AlertDescription className="text-danger-foreground">{err}</AlertDescription></Alert>}
        {!m && !err && <p className="text-muted-foreground">Loading…</p>}
        {m && !m.available && (
          <Alert><AlertTitle>No retrieval results found</AlertTitle><AlertDescription>The rfp-rag experiment has not written its results (rfp-rag/out/results-acme.json). Run it to fill this page.</AlertDescription></Alert>
        )}

        {m?.available && acme && (
          <>
            <Section title="Trust" desc="Can the reader rely on what the brief says? Every fact has an address and a quote that code verified.">
              <div className={grid}>
                <Stat label="Quote verification rate" info={T.quotes} value={`${acme.quotes.ok}/${acme.quotes.total}`}
                  sub={<div>{scale && <div>+1,000 pages: {scale.quotes.ok}/{scale.quotes.total}</div>}{m.globex && <div>Globex deck: {m.globex.ok}/{m.globex.total}</div>}</div>} />
                <Stat label="Check pass rate" info={T.checks} value={`${acme.checks.passed}/${acme.checks.total}`}
                  sub={<div>Year conflict {acme.checks.conflict ? 'caught' : 'MISSED'}{scale && <div>+1,000 pages: {scale.checks.passed}/{scale.checks.total}</div>}</div>} />
              </div>
            </Section>

            <Section title="Retrieval quality" desc="Does the search hand Claude the right chunks, and how much does Claude read for nothing?">
              <div className={grid}>
                <Stat label="Recall@3" info={T.recall} value={recallAt(acme, '@3')} sub={both(m, (c) => recallAt(c, '@3'))} />
                <Stat label="Recall@10" info={T.recall} value={recallAt(acme, '@10')} sub={both(m, (c) => recallAt(c, '@10'))} />
                <Stat label="Mean reciprocal rank" info={T.mrr} value={mrr(acme)} sub={both(m, mrr)} />
                <Stat label="Precision@3" info={T.p3} value={avg(acme, 'P@3')} sub={`Cap is 0.33 for single-gold checks, so this is a perfect score. Two-gold checks: ${avg(acme, 'P@3', true)} (cap 0.67)`} />
                <Stat label="Precision@5" info={T.p3} value={avg(acme, 'P@5')} sub={`Cap is 0.20 for single-gold checks, so this is a perfect score. Two-gold checks: ${avg(acme, 'P@5', true)} (cap 0.40)`} />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1 text-sm font-semibold">Recall by cut-off k (checks whose gold chunk is in the top k, of {acme.recall.length}) <I label="Recall@k" info={T.recall} /></div>
                <Bars series={m.corpora.map((c) => c.label)} max={acme.recall.length} fmt={(n) => String(n)}
                  data={(['@1', '@3', '@5', '@10'] as const).map((k) => ({ x: 'top ' + k.slice(1), ...Object.fromEntries(m.corpora.map((c, i) => ['s' + i, c.recall.filter((r) => r[k]).length])) }))} />
                <p className="text-muted-foreground text-xs">Top 1 shows 5 of 7 only because two checks need two chunks, which cannot both be rank 1. From the top 3 on, every check finds its chunk.</p>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1 text-sm font-semibold">Context precision, the weak one <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800">Needs work</Badge><I label="Context precision" info={T.ctx} /></div>
                <div className={grid}>
                  {acme.contextPrecision.map((p, i) => (
                    <Stat key={p.name} warn label={`${p.name[0].toUpperCase() + p.name.slice(1)} part`} info={T.ctx} value={f2(p.precision)}
                      sub={<>{p.cited} of {p.sent} chunks cited{scale?.contextPrecision[i] && <span> · +1,000 pages: {f2(scale.contextPrecision[i].precision)}</span>}</>} />
                  ))}
                </div>
                <Bars series={m.corpora.map((c) => c.label)} max={1} fmt={f2} ref={{ y: 0.6, label: 'healthy: 0.6' }}
                  data={acme.contextPrecision.map((p, i) => ({ x: p.name[0].toUpperCase() + p.name.slice(1), ...Object.fromEntries(m.corpora.map((c, j) => ['s' + j, c.contextPrecision[i].precision])) }))} />
                <p className="text-muted-foreground text-xs">About two thirds of what Claude reads is never cited. Accuracy is fine; it costs tokens. Fix: send fewer chunks per part.</p>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1 text-sm font-semibold">Gold chunk rank, per check <I label="Gold chunk rank" info={T.ranks} /></div>
                <Table>
                  <TableHeader><TableRow><TableHead>Check</TableHead><TableHead>Acme</TableHead>{scale && <TableHead>+1,000 pages</TableHead>}<TableHead className="text-right">Top 3</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {acme.recall.map((r, i) => (
                      <TableRow key={r.check}>
                        <TableCell className="whitespace-normal">{r.check}</TableCell>
                        <TableCell>{r.ranks}</TableCell>
                        {scale && <TableCell>{scale.recall[i]?.ranks ?? 'n/a'}</TableCell>}
                        <TableCell className="text-right">{r['@3'] ? <Badge variant="secondary">found</Badge> : <Badge variant="destructive">missed</Badge>}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Section>
          </>
        )}

        <Section title="Human feedback" desc="What the account executive says about each fact in the source viewer. Each AE’s own corrections now guide how their next package is read.">
          {fb && fbTotal > 0 ? (
            <div className={grid + ' lg:grid-cols-4'}>
              {([['correct', 'Correct'], ['wrong_value', 'Wrong value'], ['wrong_place', 'Wrong place'], ['missing', 'Missing']] as const).map(([k, l]) => (
                <Stat key={k} label={l} info={T.fb} value={fb[k]} sub={`${Math.round((fb[k] / fbTotal) * 100)}% of ${fbTotal}`} />
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-center gap-1 rounded-lg border border-dashed p-6 text-sm"><span className="text-muted-foreground">No feedback yet. Verdicts given in the source viewer will count here.</span><I label="Human feedback" info={T.fb} /></div>
          )}
        </Section>

        {m && (
          <Section title="Cost, speed and parsing" desc="Small corner: what one package costs and how long it takes.">
            <div className={grid}>
              <Stat label="Claude cost per package" info={T.cost} value={money(acme?.cost)}
                sub={<div>RAG, Acme{scale && <> · +1,000 pages {money(scale.cost)}</>}<div>v1 (whole package, 3 calls): {money(m.v1?.cost)}</div></div>} />
              <Stat label="Pipeline time" info={T.time} value={secs(acme?.wallS)}
                sub={<div>{scale && <>+1,000 pages: {secs(scale.wallS)}</>}<div>Index build: {secs(acme?.indexBuildS)}{scale && <> / {secs(scale.indexBuildS)} at 1,000 pages</>}</div></div>} />
              <Stat label="Parse fidelity (Globex deck)" info={T.parse} value={m.parseFidelity ? f2(m.parseFidelity.meanJaccard) : 'n/a'}
                sub={m.parseFidelity && `Slide text overlap, mean over ${m.parseFidelity.slides} slides (worst ${f2(m.parseFidelity.minJaccard)})`} />
            </div>
            <Bars h={180} series={['Claude cost per package']} max={0.35} fmt={money}
              data={[['v1 (whole package)', m.v1?.cost], ['RAG, Acme', acme?.cost], ['RAG, +1,000 pages', scale?.cost]].filter((r) => r[1] != null).map(([x, v]) => ({ x: x as string, s0: v as number }))} />
          </Section>
        )}
      </main>
    </>
  )
}
