import { useEffect, useState, type ChangeEvent } from 'react'
import { api, type Proposal, type ProposalDetail } from './api.ts'
import { Chip, TopBar } from './ui.tsx'
import './proposals.css'

const ACCEPT = '.zip,.docx,.xlsx,.pptx,.pdf,.md,.markdown,.txt,.csv'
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

  const alert = err && <div role="alert" className="pr-alert">{err}</div>

  return (
    <>
      <TopBar>
        <a className="muted" href="#/">All deals</a>
        <span className="grow" />
        <span className="muted small">Daniel Ortiz</span>
      </TopBar>
      <div className="page">
        <aside aria-label="Proposals" className="card pr-list">
          <div className="row pr-head">
            <span className="card-title grow">Proposals</span>
            <a className="btn dark" href="#/new">+ New</a>
          </div>
          {list.map((p) => (
            <a key={p.id} href={`#/proposals/${p.id}`} className="pr-item" aria-current={p.id === openId ? 'page' : undefined}>
              <span className="row">
                <b className="grow">{p.name}</b>
                {STATUS[p.status]}
              </span>
              {p.rfp && <span className="small">{p.rfp}</span>}
              <span className="muted small">{meta(p)}</span>
            </a>
          ))}
        </aside>

        <main className="stack pr-main">
          {!openId ? (
            <>
              <div>
                <h1>New proposal</h1>
                <p className="pr-lead">Drop the whole RFP package. We read every file and build the brief.</p>
              </div>
              <div
                className={'pr-drop' + (drag ? ' over' : '')}
                onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); if (!busy) upload([...e.dataTransfer.files]) }}
              >
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 16V4" /><path d="M6 10l6-6 6 6" /><path d="M4 20h16" />
                </svg>
                <b>Drop RFP files here</b>
                <span className="pr-sub">Word, Excel, PowerPoint, PDF, Markdown, text, CSV or a .zip · addenda welcome, any time</span>
                <label className={'btn primary pr-file' + (busy ? ' off' : '')}>
                  {busy ? 'Uploading…' : 'Choose files'}
                  <input type="file" multiple accept={ACCEPT} disabled={busy} onChange={(e) => picked(e)} />
                </label>
              </div>
              {alert}
            </>
          ) : missing ? (
            <p>That proposal was not found. <a href="#/">Back to all deals</a></p>
          ) : open && (
            <>
              <h1>{open.name}</h1>
              <section className="card">
                <div className="row">
                  <h2 className="card-title grow pr-h">Pipeline · {open.name}</h2>
                  {STATUS[open.status]}
                </div>
                <ol className="pr-steps" aria-live="polite">
                  {open.steps.map((s, i) => (
                    <li key={i} className="line pr-step">
                      <span className={`pr-dot ${s.state}`} aria-busy={s.state === 'running' || undefined}>
                        {s.state === 'running' ? <span className="pr-spin" /> : DOT[s.state] || i + 1}
                      </span>
                      <span>
                        <b>{s.title}</b>
                        {s.result && <span className="pr-result">{s.result}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
                <div className="row pr-actions">
                  {open.status === 'ready' && <a className="btn primary" href={`#/p/${open.id}`}>Open brief</a>}
                  {open.status !== 'processing' && (
                    <button className="btn" disabled={busy} onClick={() => act(async () => { await api.run(open.id); load() })}>Run again</button>
                  )}
                  <label className={'btn pr-file' + (busy ? ' off' : '')}>
                    {busy ? 'Uploading…' : 'Add an addendum or more files'}
                    <input type="file" multiple accept={ACCEPT} disabled={busy} onChange={(e) => picked(e, open.id)} />
                  </label>
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() => window.confirm('Delete this proposal and its files? This cannot be undone.') &&
                      act(async () => { await api.remove(open.id); location.hash = '#/' })}
                  >Delete</button>
                </div>
                {alert}
              </section>
              {open.skipped.length > 0 && (
                <section className="card">
                  <h2 className="card-title pr-h">Files we did not read</h2>
                  <ul className="pr-skipped">
                    {open.skipped.map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </>
  )
}
