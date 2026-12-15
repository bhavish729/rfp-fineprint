// Small pieces every screen shares.
import { Fragment, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { api, type Source, type SourceView, type Verdict } from './api.ts'
import { findQuote } from './quote.ts'
import { signOut, useMe } from './user.ts'
import { Badge } from '@/components/ui/badge'
import { Avatar as UiAvatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const Original = lazy(() => import('./Original.tsx'))

export type Tone = 'grey' | 'amber' | 'green' | 'red' | 'violet' | 'blue'
const VARIANT = { grey: 'secondary', amber: 'warning', green: 'success', red: 'danger', violet: 'learned', blue: 'info' } as const
/** A shadcn Badge in one of the six tones; each colour means one thing (see tailwind.css). */
export const Chip = ({ tone = 'grey', children, className }: { tone?: Tone; children: ReactNode; className?: string }) => (
  <Badge variant={VARIANT[tone]} className={className}>{children}</Badge>
)

/** Initials in a circle, e.g. "Person B" -> PB. Decorative: the name is always printed next to it. */
export const Avatar = ({ name, src }: { name: string; src?: string }) => (
  <UiAvatar className="size-7" aria-hidden="true">
    {src && <AvatarImage src={src} alt="" />}
    <AvatarFallback className="bg-info text-info-foreground text-[11px] font-bold">
      {name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
    </AvatarFallback>
  </UiAvatar>
)

/**
 * Where a fact came from. Shows the location ("RFP §5.1", "App B · 4. Technology and Security · row 5");
 * tapping it opens the original at that address with the quote highlighted, plus feedback for the fact.
 * A quote the pipeline could not find in the file is marked unverified.
 */
export function Src({ src, className }: { src: Source[]; className?: string }) {
  const [open, setOpen] = useState<Source | null>(null)
  if (!src.length) return null
  return (
    <span className={cn('text-xs text-muted-foreground', className)}>
      {src.map((s, i) => (
        <Fragment key={i}>
          {i > 0 && ' · '}
          {/* one line of text, but a 44px tap area; data-where lets the chat find and point at this fact */}
          <button type="button" data-where={s.where} onClick={() => setOpen(s)} aria-haspopup="dialog"
            className="-my-3 inline-block px-0.5 py-3 text-left underline decoration-dotted underline-offset-3 hover:text-primary">
            {s.where}
            {!s.ok && <span className="font-semibold text-danger-foreground">{s.ref ? ' · unverified' : ' · not found in the package'}</span>}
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

/** The uploaded package as its folders were, with this file marked: hundreds of files stay findable. */
function PackageTree({ view }: { view: SourceView }) {
  const folders = new Map<string, SourceView['package']>()
  for (const f of view.package) folders.set(f.folder, [...(folders.get(f.folder) ?? []), f])
  return (
    <details className="viewer-tree small">
      <summary>Package · {view.package.length} file{view.package.length === 1 ? '' : 's'}{folders.size > 1 ? ` in ${folders.size} folders` : ''}</summary>
      <ul>
        {[...folders].map(([folder, files]) => (
          <li key={folder}>
            <span className="muted">{folder ? `${folder}/` : 'Top level'}</span>
            <ul>
              {files.map((f) => (
                <li key={f.id} aria-current={f.id === view.file.id ? 'true' : undefined}>
                  {f.id === view.file.id ? <b>{f.name} ← this source</b> : f.name}
                  {f.label && <span className="muted"> · {f.label}</span>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </details>
  )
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
  const [plain, setPlain] = useState('') // why the original could not be shown; then the stored text is shown instead

  useEffect(() => {
    dlg.current?.showModal()
    if (s.pid && s.ref) api.source(s.pid, s.ref).then(setView, (e) => setErr(e.message))
    else setErr(`Not found in the package: no file has the text quoted above${s.where && s.where !== 'unknown source' ? ` (cited as ${s.where})` : ''}. Treat this as made up until you find it yourself.`)
  }, [s])
  // stored-text fallback only: bring the highlighted row or quote into view
  useEffect(() => {
    if (!view || !plain) return
    dlg.current?.querySelector('tr.focus, .focus .hl, .focus')?.scrollIntoView({ block: 'center' })
    const doc = dlg.current?.querySelector('.viewer-doc')
    if (doc) doc.scrollLeft = 0 // keep the Req # column readable; the row is already highlighted
  }, [view, plain])

  const send = async (verdict: Verdict) => {
    if (!s.pid || !s.ref) return
    setSendErr('')
    try {
      await api.feedback(s.pid, { ref: s.ref, quote: s.quote, verdict, note: note.trim() || undefined, right_locator: place.trim() || undefined, chat: s.chat })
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
          {view && (
            <div className="muted small">
              <span className="crumbs">{['Package', ...view.file.folder.split('/').filter(Boolean)].join(' / ')} / <b>{view.file.name}</b></span>
              {' · '}{view.file.kind.toUpperCase()}{view.file.size != null && ` · ${Math.max(1, Math.round(view.file.size / 1024))} KB`}
            </div>
          )}
        </div>
        <button type="button" className="btn" onClick={() => dlg.current?.close()} aria-label="Close">Close</button>
      </header>

      <div className={`viewer-status ${s.ok ? 'ok' : 'bad'}`} role="status">
        {s.ok ? 'Verified: this exact quote is in the file at this address.'
          : s.ref ? 'Unverified: this quote was not found at this address. Do not rely on it until you have checked the text below.'
          : 'Not found: no file in the package contains this quote.'}
      </div>
      <blockquote className="viewer-quote">“{s.quote}”</blockquote>
      {view && <PackageTree view={view} />}

      <div className="viewer-doc">
        {err && <p className="bad">{err}</p>}
        {!view && !err && <p className="muted">Opening the document…</p>}
        {view && !plain && (
          <Suspense fallback={<p className="muted">Opening the document…</p>}>
            <Original pid={s.pid!} view={view} quote={s.quote} ok={s.ok} onFail={(why) => setPlain(why || 'unknown error')} />
          </Suspense>
        )}
        {plain && <p className="small bad">The original file could not be shown ({plain}). This is the text we read from it.</p>}
        {plain && view?.mode === 'table' && (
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
        {plain && view?.mode === 'doc' &&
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

/** The signed-in account executive, with the way back to the picker. */
function Me() {
  const me = useMe()
  if (!me) return null
  return (
    <span className="inline-flex items-center gap-2 text-xs">
      <Avatar name={me.name} src={me.photo_url} />
      <span>{me.name}</span>
      <a className={cn(buttonVariants({ variant: 'link', size: 'sm' }), 'px-1')} href="#/signin" onClick={() => signOut()}>Switch user</a>
    </span>
  )
}

/** The white bar at the top of every screen. `children` sits after the Orbit mark; put a <span className="grow" /> to push items right. */
export const TopBar = ({ children }: { children: ReactNode }) => (
  <header className="flex flex-wrap items-center gap-2 border-b bg-card px-4 py-1 md:gap-3 md:px-6">
    <a className="inline-flex min-h-11 items-center gap-2 font-bold text-foreground no-underline" href="#/">
      <span aria-hidden="true" className="size-6 rounded-md bg-primary" />Orbit
    </a>
    {children}
    <Me />
  </header>
)
