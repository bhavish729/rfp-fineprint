import { useEffect, useState, type ChangeEvent } from 'react'
import { api, type Proposal, type ProposalDetail } from './api.ts'
import { Chip, FilePick, TopBar } from './ui.tsx'
import { UploadIcon } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

const STATUS = {
  ready: <Chip tone="green">Brief ready</Chip>,
  processing: <Chip tone="blue">Reading files</Chip>,
  error: <Chip tone="red">Needs attention</Chip>,
}

function meta(p: Proposal) {
  if (p.status === 'processing') return `Step ${p.steps.findIndex((s) => s.state === 'running') + 1 || 1} of ${p.steps.length}`
  if (p.status === 'error') return (p.error ?? '').slice(0, 60)
  return p.next ? `Next: ${p.next.name} · ${p.next.ae} · ${p.files} files` : `${p.files} files`
}

const DOT = { done: '', flag: '!', error: '×', running: '', todo: '' }
const DOT_TONE = { done: 'bg-primary text-primary-foreground', flag: 'bg-warning-strong text-foreground', error: 'bg-destructive text-white', running: 'border-2 border-primary bg-card', todo: 'bg-secondary text-secondary-foreground' }

export default function Proposals({ openId }: { openId?: number }) {
  const [list, setList] = useState<Proposal[]>([])
  const [open, setOpen] = useState<ProposalDetail | null>(null)
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [drag, setDrag] = useState(false)

  const load = () => {
    api.proposals().then(setList, (e) => setErr(e.message))
    if (openId)
      api.proposal(openId).then(
        (p) => { setOpen(p); setMissing(false) },
        () => { setOpen(null); setMissing(true) },
      )
  }

  useEffect(() => {
    setOpen(null); setMissing(false); setErr('')
    load()
  }, [openId])

  const processing = list.some((p) => p.status === 'processing') || open?.status === 'processing'
  useEffect(() => {
    if (!processing) return
    const t = setInterval(load, 1000)
    return () => clearInterval(t)
  }, [processing, openId])

  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setErr('')
    try { await fn() } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }

  const upload = (files: File[], id?: number) => files.length && act(async () => {
    const r = await api.upload(files, id)
    if (id) load()
    else location.hash = '#/proposals/' + r.id
  })
  const picked = (e: ChangeEvent<HTMLInputElement>, id?: number) => {
    upload([...(e.target.files ?? [])], id)
    e.target.value = ''
  }

  const alert = err && <Alert variant="destructive" className="mt-2 bg-danger"><AlertDescription className="text-danger-foreground">{err}</AlertDescription></Alert>

  return (
    <>
      <TopBar>
        <a className="inline-flex min-h-11 items-center" href="#/">All deals</a>
        <span className="flex-1" />
      </TopBar>
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-start gap-6 p-4 md:p-6">
        <Card role="complementary" aria-label="Proposals" className="min-w-0 flex-[1_1_280px] gap-1.5 p-3 lg:max-w-[340px]">
            <div className="flex items-center gap-2 px-1 pb-2">
              <span className="flex-1 font-semibold">Proposals</span>
              <a className={buttonVariants({ size: 'sm' })} href="#/new">+ New</a>
            </div>
            {list.map((p) => (
              <a key={p.id} href={`#/proposals/${p.id}`} aria-current={p.id === openId ? 'page' : undefined}
                className="flex min-h-11 flex-col gap-0.5 rounded-lg p-2.5 text-foreground no-underline hover:bg-accent aria-[current]:bg-accent">
                <span className="flex items-center gap-2">
                  <b className="min-w-0 flex-1 [overflow-wrap:anywhere]">{p.name}</b>
                  {STATUS[p.status]}
                </span>
                {p.rfp && <span className="text-xs">{p.rfp}</span>}
                <span className="text-xs text-muted-foreground">{meta(p)}</span>
              </a>
            ))}
        </Card>

        <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-5 max-[911px]:order-first">
          {!openId ? (
            <>
              <div>
                <h1 className="text-2xl font-bold tracking-tight">New proposal</h1>
                <p className="mt-1 mb-0 text-foreground/80">Drop the whole RFP package. We read every file and build the brief.</p>
              </div>
              <div
                className={cn('flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-7 text-center', drag ? 'border-primary bg-info' : 'border-primary/40 bg-info/50')}
                onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); if (!busy) upload([...e.dataTransfer.files]) }}
              >
                <UploadIcon className="size-7 text-primary" aria-hidden="true" />
                <b>Drop RFP files here</b>
                <span className="text-[13px] text-foreground/80">Word, Excel, PowerPoint, PDF, Markdown, text, CSV or a .zip · addenda welcome, any time</span>
                <FilePick busy={busy} onChange={(e) => picked(e)} label="Choose files" busyLabel="Uploading…" variant="default" />
              </div>
              {alert}
            </>
          ) : missing ? (
            <p>That proposal was not found. <a className="underline" href="#/">Back to all deals</a></p>
          ) : open && (
            <>
              <h1 className="text-2xl font-bold tracking-tight [overflow-wrap:anywhere]">{open.name}</h1>
              <Card role="region" aria-label={`Pipeline · ${open.name}`} className="gap-0 px-4 py-4">
                  <div className="flex items-center gap-2">
                    <h2 className="min-w-0 flex-1 text-sm font-semibold">Pipeline · {open.name}</h2>
                    {STATUS[open.status]}
                  </div>
                  <ol className="m-0 mt-1.5 list-none p-0" aria-live="polite">
                    {open.steps.map((s, i) => (
                      <li key={i} className="flex items-start gap-3 border-t py-2.5">
                        <span className={cn('flex size-[26px] flex-none items-center justify-center rounded-full text-xs font-bold', DOT_TONE[s.state])} aria-busy={s.state === 'running' || undefined}>
                          {s.state === 'running' ? <span className="size-3 animate-spin rounded-full border-2 border-info border-t-primary motion-reduce:animate-none" /> : DOT[s.state] || i + 1}
                        </span>
                        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                          <b>{s.title}</b>
                          {s.result && <span className="block text-[13px] text-foreground/80">{s.result}</span>}
                        </span>
                      </li>
                    ))}
                  </ol>
                  <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                    {open.status === 'ready' && <a className={buttonVariants()} href={`#/p/${open.id}`}>Open brief</a>}
                    {open.status !== 'processing' && (
                      <Button variant="outline" disabled={busy} onClick={() => act(async () => { await api.run(open.id); load() })}>Run again</Button>
                    )}
                    <FilePick busy={busy} onChange={(e) => picked(e, open.id)} label="Add an addendum or more files" busyLabel="Uploading…" />
                    <Button variant="outline" disabled={busy}
                      onClick={() => window.confirm('Delete this proposal and its files? This cannot be undone.') &&
                        act(async () => { await api.remove(open.id); location.hash = '#/' })}
                    >Delete</Button>
                  </div>
                  {alert}
              </Card>
              {open.skipped.length > 0 && (
                <Card className="gap-1 px-4 py-4">
                  <h2 className="text-sm font-semibold">Files we did not read</h2>
                  <ul className="m-0 mt-2 pl-[18px] text-foreground/80">
                    {open.skipped.map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </Card>
              )}
            </>
          )}
        </main>
      </div>
    </>
  )
}
