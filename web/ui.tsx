// Small pieces every screen shares.
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { api, type Source, type SourceView, type Verdict } from './api.ts'
import { findQuote } from './quote.ts'

export type Tone = 'grey' | 'amber' | 'green' | 'red' | 'violet' | 'blue'
export const Chip = ({ tone = 'grey', children }: { tone?: Tone; children: ReactNode }) => <span className={`chip ${tone}`}>{children}</span>

/** Initials in a circle, e.g. "Person B" -> PB. Decorative: the name is always printed next to it. */
export const Avatar = ({ name }: { name: string }) => (
  <span className="avatar" aria-hidden="true">
    {name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
  </span>
)

/**
 * Where a fact came from. Shows the location ("RFP §5.1", "App B · 4. Technology and Security · row 5");
 * tapping it opens the original at that address with the quote highlighted, plus feedback for the fact.
 * A quote the pipeline could not find in the file is marked unverified.
 */
export function Src({ src }: { src: Source[] }) {
  const [open, setOpen] = useState<Source | null>(null)
  if (!src.length) return null
  return (
    <span className="src">
      {src.map((s, i) => (
        <Fragment key={i}>
          {i > 0 && ' · '}
          <button type="button" className="src-link" onClick={() => setOpen(s)} aria-haspopup="dialog">
            {s.where}
            {!s.ok && <span className="bad"> · unverified</span>}
          </button>
        </Fragment>
      ))}
      {open && createPortal(<SourceViewer s={open} onClose={() => setOpen(null)} />, document.body)}
    </span>
  )
}

const VERDICTS: { v: Verdict; label: string }[] = [
  { v: 'correct', label: 'Correct' },
  { v: 'wrong_value', label: 'Wrong value' },
  { v: 'wrong_place', label: 'Wrong place' },
  { v: 'missing', label: 'Something missing' },
]

/** The text of one chunk, with the quote marked when it is found there. */
function Marked({ text, quote, on }: { text: string; quote: string; on: boolean }) {
  const at = on ? findQuote(text, quote) : null
  if (!at) return <>{text}</>
  return <>{text.slice(0, at[0])}<mark className="hl">{text.slice(...at)}</mark>{text.slice(at[1])}</>
}

function SourceViewer({ s, onClose }: { s: Source; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null)
  const [view, setView] = useState<SourceView | null>(null)
  const [err, setErr] = useState('')
  const [pick, setPick] = useState<Verdict | null>(null)
  const [note, setNote] = useState('')
  const [place, setPlace] = useState('')
  const [sent, setSent] = useState<Verdict | null>(null)
  const [sendErr, setSendErr] = useState('')

  useEffect(() => {
    dlg.current?.showModal()
    if (s.pid && s.ref) api.source(s.pid, s.ref).then(setView, (e) => setErr(e.message))
    else setErr('This source has no address in the package.')
  }, [s])
  // bring the highlighted row or quote into view once the document is on screen
  useEffect(() => {
    if (!view) return
    dlg.current?.querySelector('tr.focus, .focus .hl, .focus')?.scrollIntoView({ block: 'center' })
    const doc = dlg.current?.querySelector('.viewer-doc')
    if (doc) doc.scrollLeft = 0 // keep the Req # column readable; the row is already highlighted
  }, [view])

  const send = async (verdict: Verdict) => {
    if (!s.pid || !s.ref) return
    setSendErr('')
    try {
      await api.feedback(s.pid, { ref: s.ref, quote: s.quote, verdict, note: note.trim() || undefined, right_locator: place.trim() || undefined })
      setSent(verdict)
      setPick(null)
    } catch (e) {
      setSendErr((e as Error).message)
    }
  }
  const choose = (v: Verdict) => (v === 'correct' ? void send(v) : setPick(v))

  return (
    <dialog ref={dlg} className="viewer" onClose={onClose} aria-label={`Source: ${s.where}`}>
      <header className="viewer-head">
        <div className="grow">
          <div className="card-title">{s.where}</div>
          {view && <div className="muted small">{view.file.name}</div>}
        </div>
        <button type="button" className="btn" onClick={() => dlg.current?.close()} aria-label="Close">Close</button>
      </header>

      <div className={`viewer-status ${s.ok ? 'ok' : 'bad'}`} role="status">
        {s.ok ? 'Verified: this exact quote is in the file at this address.' : 'Unverified: this quote was not found at this address. Do not rely on it until you have checked the text below.'}
      </div>
      <blockquote className="viewer-quote">“{s.quote}”</blockquote>

      <div className="viewer-doc">
        {err && <p className="bad">{err}</p>}
        {!view && !err && <p className="muted">Opening the document…</p>}
        {view?.mode === 'table' && (
          // shortcut: cells come from the stored chunk joined with " | " (empty cells dropped), so columns can be ragged; read the file from disk if that matters
          <table className="sheet">
            <tbody>
              {view.chunks.map((c) => (
                <tr key={c.ref} className={c.ref === view.focus ? 'focus' : ''}>
                  <th scope="row">{c.loc.split(' · row ').pop()}</th>
                  {c.text.split(' | ').map((cell, i) => (
                    <td key={i}><Marked text={cell} quote={s.quote} on={c.ref === view.focus && s.ok} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {view?.mode === 'doc' &&
          view.chunks.map((c) => (
            <section key={c.ref} className={c.ref === view.focus ? 'focus' : 'near'}>
              <div className="muted small">{c.loc}</div>
              <p><Marked text={c.text} quote={s.quote} on={c.ref === view.focus && s.ok} /></p>
            </section>
          ))}
      </div>

      <footer className="viewer-feedback">
        <div className="small muted">Is this fact right?</div>
        <div className="row">
          {VERDICTS.map(({ v, label }) => (
            <button key={v} type="button" className={`btn${pick === v ? ' dark' : ''}`} aria-pressed={pick === v} onClick={() => choose(v)} disabled={!s.ref}>
              {label}
            </button>
          ))}
        </div>
        {pick && (
          <form className="stack" onSubmit={(e) => (e.preventDefault(), void send(pick))}>
            {pick === 'wrong_place' && (
              <label className="small">Where is it really? (optional)
                <input className="field" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Addendum §1 or App B · Tech · row 7" maxLength={200} />
              </label>
            )}
            <label className="small">{pick === 'missing' ? 'What is missing?' : 'Note (optional)'}
              <textarea className="field" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} required={pick === 'missing'}
                placeholder={pick === 'missing' ? 'e.g. the addendum moved this date; paste the sentence or name the section' : ''} />
            </label>
            <div><button type="submit" className="btn primary" disabled={pick === 'missing' && !note.trim()}>Send</button></div>
          </form>
        )}
        {sent && <p className="small" role="status">Saved: {VERDICTS.find((x) => x.v === sent)!.label}. Thanks, this goes into improving the reading.</p>}
        {sendErr && <p className="small bad" role="alert">{sendErr}</p>}
      </footer>
    </dialog>
  )
}

/** The white bar at the top of both screens. `children` sits after the Orbit mark; put a <span className="grow" /> to push items right. */
export const TopBar = ({ children }: { children: ReactNode }) => (
  <header className="topbar">
    <a className="brand" href="#/" style={{ color: 'inherit', textDecoration: 'none' }}>Orbit</a>
    {children}
  </header>
)
