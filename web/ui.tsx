// Small pieces every screen shares.
import { Fragment, Suspense, lazy, useEffect, useRef, useState, type ChangeEventHandler, type ReactNode } from 'react'
import { api, type Brief, type Source, type SourceView, type Verdict } from './api.ts'
import { findQuote } from './quote.ts'
import { useMe } from './user.ts'
import { ProfileSheet } from './Profile.tsx'
import { Badge } from '@/components/ui/badge'
import { Avatar as UiAvatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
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
export function Src({ src, className, label }: { src: Source[]; className?: string; label?: ReactNode }) {
  const [open, setOpen] = useState<Source | null>(null)
  if (!src.length) return null
  return (
    <span className={cn('text-xs text-muted-foreground', className)}>
      {/* `label` draws the fact itself (a pip, an id) as the link to its first source; the address is its tooltip */}
      {(label ? src.slice(0, 1) : src).map((s, i) => (
        <Fragment key={i}>
          {i > 0 && ' · '}
          {/* one line of text, but a 44px tap area; data-where lets the chat find and point at this fact */}
          <button type="button" data-where={s.where} onClick={() => setOpen(s)} aria-haspopup="dialog" title={label ? `Source: ${s.where}` : undefined}
            className={cn('-my-3.5 inline-block px-0.5 py-3.5 text-left', !label && 'underline decoration-dotted underline-offset-3 hover:text-primary')}>
            {label ?? s.where}
            {!s.ok && <span className="font-semibold text-danger-foreground">{s.ref ? ' · unverified' : ' · not found in the package'}</span>}
          </button>
        </Fragment>
      ))}
      {open && <SourceViewer s={open} onClose={() => setOpen(null)} />}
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
    <Accordion type="single" collapsible className="mx-4 mt-2 text-xs text-foreground/80">
      <AccordionItem value="tree" className="border-b-0">
        <AccordionTrigger className="justify-start py-0 hover:no-underline">
          Package · {view.package.length} file{view.package.length === 1 ? '' : 's'}{folders.size > 1 ? ` in ${folders.size} folders` : ''}
        </AccordionTrigger>
        <AccordionContent className="max-h-44 overflow-auto pb-1">
          <ul className="m-0 my-1 list-none p-0">
            {[...folders].map(([folder, files]) => (
              <li key={folder}>
                <span className="text-muted-foreground">{folder ? `${folder}/` : 'Top level'}</span>
                <ul className="m-0 list-disc pl-5">
                  {files.map((f) => (
                    <li key={f.id} aria-current={f.id === view.file.id ? 'true' : undefined}>
                      {f.id === view.file.id ? <b>{f.name} ← this source</b> : f.name}
                      {f.label && <span className="text-muted-foreground"> · {f.label}</span>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}

/** A file picker that looks like a Button: the real input sits visually hidden inside its label, so the keyboard still reaches it. */
export function FilePick({ busy, onChange, label, busyLabel, variant = 'outline', className }: {
  busy: boolean; onChange: ChangeEventHandler<HTMLInputElement>; label: string; busyLabel: string; variant?: 'default' | 'outline'; className?: string
}) {
  return (
    <label className={cn(buttonVariants({ variant }), 'relative cursor-pointer has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50', busy && 'pointer-events-none opacity-50', className)}>
      {busy ? busyLabel : label}
      <input type="file" multiple accept={ACCEPT} disabled={busy} onChange={onChange} className="sr-only" />
    </label>
  )
}
export const ACCEPT = '.zip,.docx,.xlsx,.pptx,.pdf,.md,.markdown,.txt,.csv'

function SourceViewer({ s, onClose }: { s: Source; onClose: () => void }) {
  const doc = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<SourceView | null>(null)
  const [err, setErr] = useState('')
  const [pick, setPick] = useState<Verdict | null>(null)
  const [note, setNote] = useState('')
  const [place, setPlace] = useState('')
  const [sent, setSent] = useState<Verdict | null>(null)
  const [sendErr, setSendErr] = useState('')
  const [plain, setPlain] = useState('') // why the original could not be shown; then the stored text is shown instead

  useEffect(() => {
    if (s.pid && s.ref) api.source(s.pid, s.ref).then(setView, (e) => setErr(e.message))
    else setErr(`Not found in the package: no file has the text quoted above${s.where && s.where !== 'unknown source' ? ` (cited as ${s.where})` : ''}. Treat this as made up until you find it yourself.`)
  }, [s])
  // stored-text fallback only: bring the highlighted row or quote into view
  useEffect(() => {
    if (!view || !plain || !doc.current) return
    doc.current.querySelector('[data-focus] mark, tr[data-focus], section[data-focus]')?.scrollIntoView({ block: 'center' })
    doc.current.scrollLeft = 0 // keep the Req # column readable; the row is already highlighted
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
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      {/* full screen on a phone, a centred panel from 640px up */}
      <DialogContent showCloseButton={false} aria-describedby={undefined}
        className="flex h-dvh max-h-dvh w-screen max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-auto sm:max-h-[90vh] sm:w-full sm:max-w-[760px] sm:rounded-xl">
        <header className="flex flex-none items-start gap-3 border-b px-4 py-3.5">
          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <DialogTitle className="text-base font-semibold">{s.where}</DialogTitle>
            {view && (
              <div className="text-xs text-muted-foreground">
                <span className="[overflow-wrap:anywhere]">{['Package', ...view.file.folder.split('/').filter(Boolean)].join(' / ')} / <b>{view.file.name}</b></span>
                {' · '}{view.file.kind.toUpperCase()}{view.file.size != null && ` · ${Math.max(1, Math.round(view.file.size / 1024))} KB`}
              </div>
            )}
          </div>
          <DialogClose asChild><Button type="button" variant="outline" size="sm" className="flex-none">Close</Button></DialogClose>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div role="status" className={cn('mx-4 mt-3 rounded-lg px-2.5 py-2 text-[13px]', s.ok ? 'bg-success font-medium text-success-foreground' : 'bg-danger font-semibold text-danger-foreground')}>
            {s.ok ? 'Verified: this exact quote is in the file at this address.'
              : s.ref ? 'Unverified: this quote was not found at this address. Do not rely on it until you have checked the text below.'
              : 'Not found: no file in the package contains this quote.'}
          </div>
          <blockquote className="mx-4 mt-2.5 mb-0 rounded-r-md border-l-[3px] bg-background px-2.5 py-1.5 text-[13px] text-foreground/80">“{s.quote}”</blockquote>
          {view && <PackageTree view={view} />}

          <div ref={doc} className="m-4 min-h-32 overflow-auto rounded-lg border bg-card p-3 text-[13px]">
            {err && <p className="m-0 font-semibold text-danger-foreground">{err}</p>}
            {!view && !err && <p className="m-0 text-muted-foreground">Opening the document…</p>}
            {view && !plain && (
              <Suspense fallback={<p className="m-0 text-muted-foreground">Opening the document…</p>}>
                <Original pid={s.pid!} view={view} quote={s.quote} ok={s.ok} onFail={(why) => setPlain(why || 'unknown error')} />
              </Suspense>
            )}
            {plain && <p className="mt-0 text-xs font-semibold text-danger-foreground">The original file could not be shown ({plain}). This is the text we read from it.</p>}
            {plain && view?.mode === 'table' && (
              // shortcut: cells come from the stored chunk joined with " | " (empty cells dropped), so columns can be ragged; read the file from disk if that matters
              <Table className="text-xs">
                <TableBody>
                  {view.chunks.map((c) => (
                    <TableRow key={c.ref} data-focus={c.ref === view.focus || undefined} className={c.ref === view.focus ? 'bg-warning' : ''}>
                      <TableHead scope="row" className="h-auto px-1.5 py-1 font-medium text-muted-foreground">{c.loc.split(' · row ').pop()}</TableHead>
                      {c.text.split(' | ').map((cell, i) => (
                        <TableCell key={i} className="px-1.5 py-1 align-top whitespace-normal"><Marked text={cell} quote={s.quote} on={c.ref === view.focus && s.ok} /></TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            {plain && view?.mode === 'doc' &&
              view.chunks.map((c) => (
                <section key={c.ref} data-focus={c.ref === view.focus || undefined} className={cn('py-2', c.ref === view.focus ? 'border-l-[3px] border-primary pl-2.5' : 'text-muted-foreground')}>
                  <div className="text-xs text-muted-foreground">{c.loc}</div>
                  <p className="mt-0.5 mb-0 whitespace-pre-wrap"><Marked text={c.text} quote={s.quote} on={c.ref === view.focus && s.ok} /></p>
                </section>
              ))}
          </div>
        </div>

        <footer className="flex flex-none flex-col gap-2 border-t px-4 py-3">
          <div className="text-xs text-muted-foreground">Is this fact right?</div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {VERDICTS.map(({ v, label }) => (
              <Button key={v} type="button" variant={pick === v ? 'default' : 'outline'} aria-pressed={pick === v} onClick={() => choose(v)} disabled={!s.ref}>
                {label}
              </Button>
            ))}
          </div>
          {pick && (
            <form className="flex flex-col gap-3" onSubmit={(e) => (e.preventDefault(), void send(pick))}>
              {pick === 'wrong_place' && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="fb-place" className="text-xs">Where is it really? (optional)</Label>
                  <Input id="fb-place" className="h-11" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Addendum §1 or App B · Tech · row 7" maxLength={200} />
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="fb-note" className="text-xs">{pick === 'missing' ? 'What is missing?' : 'Note (optional)'}</Label>
                <Textarea id="fb-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} required={pick === 'missing'}
                  placeholder={pick === 'missing' ? 'e.g. the addendum moved this date; paste the sentence or name the section' : ''} />
              </div>
              <div><Button type="submit" disabled={pick === 'missing' && !note.trim()}>Send</Button></div>
            </form>
          )}
          {sent && <p className="m-0 text-xs" role="status">Saved: {VERDICTS.find((x) => x.v === sent)!.label}. Thanks, this goes into improving the reading.</p>}
          {sendErr && <p className="m-0 text-xs font-semibold text-danger-foreground" role="alert">{sendErr}</p>}
        </footer>
      </DialogContent>
    </Dialog>
  )
}

/** The signed-in account executive, with the way back to the picker. */
function Me({ brief, proposalId }: { brief?: Brief; proposalId?: number }) {
  const me = useMe()
  return me ? <ProfileSheet me={me} brief={brief} proposalId={proposalId} /> : null
}

/** The white bar at the top of every screen. `children` sits after the Orbit mark; put a <span className="grow" /> to push items right. */
export const TopBar = ({ children, brief, proposalId }: { children: ReactNode; brief?: Brief; proposalId?: number }) => (
  <header className="flex flex-wrap items-center gap-2 border-b bg-card px-4 py-1 md:gap-3 md:px-6">
    <a className="inline-flex min-h-11 items-center gap-2 font-bold text-foreground no-underline" href="#/">
      <span aria-hidden="true" className="size-6 rounded-md bg-primary" />Orbit
    </a>
    {children}
    <Me brief={brief} proposalId={proposalId} />
  </header>
)
