// "Your profile": who is signed in, the way back to the picker, and every preference the brief has learned from this AE.
// Lives in the top bar so it works on every screen; the list reloads when it opens and after an Undo.
import { useCallback, useEffect, useState } from 'react'
import { api, type Brief, type PrefRow } from './api.ts'
import { signOut, type Persona } from './user.ts'
import { Avatar } from './ui.tsx'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'

export const BLOCK: Record<string, string> = { groups: 'Buying groups', terms: 'Deal Desk terms', team: 'Team' }
/** Tells the brief page and the chat that a preference was undone here, so they reload. */
export const PREFS_CHANGED = 'prefs-changed'

export function describe(r: PrefRow) {
  const v = r.value as any
  if (r.key === 'deal_order') return `Deal plan order: ${(v as string[]).map((b) => BLOCK[b] ?? b).join(' → ')}`
  if (r.key === 'wording') return `Wording: ${v}`
  if (r.key === 'tz_ae') return `Your time zone: ${v}`
  if (r.key === 'tz_client') return `Client's time zone: ${v}`
  return Object.entries(v as Record<string, string>).map(([t, p]) => `${t} → ${p}`).join(', ')
}

export function ProfileSheet({ me, brief, proposalId }: { me: Persona; brief?: Brief; proposalId?: number }) {
  const [open, setOpen] = useState(false)
  const [prefs, setPrefs] = useState<PrefRow[]>([])
  const load = useCallback(() => void (proposalId ? api.prefs(proposalId) : fetch('/api/preferences').then((r) => r.json() as Promise<PrefRow[]>)).then(setPrefs).catch(() => {}), [proposalId])
  useEffect(() => { if (open) load() }, [open, load])
  const undo = (id: number) => api.undoPref(id).then(() => (load(), window.dispatchEvent(new Event(PREFS_CHANGED))))

  // on a brief the list also shows this brief's own rows; elsewhere only the ones for every brief
  const rows = prefs.filter((r) => r.key !== 'as_of' && (proposalId || r.proposal_id == null))
  const groups = [
    { title: 'Who to tag', rows: rows.filter((r) => r.key === 'contact_map') },
    { title: 'Order, wording and time zones', rows: rows.filter((r) => r.key !== 'contact_map') },
  ].filter((g) => g.rows.length)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2 px-2 text-xs" aria-label={`Your profile: ${me.name}`}>
          <Avatar name={me.name} src={me.photo_url} />
          <span className="hidden sm:inline">{me.name}</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle>Your profile</SheetTitle>
          <SheetDescription className="sr-only">Who you are and what the brief has learned from you.</SheetDescription>
          <div className="flex items-center gap-3">
            <img src={me.photo_url} alt="" width="48" height="48" className="size-12 flex-none rounded-xl" />
            <div className="min-w-0 flex-1">
              <b className="block">{me.name}</b>
              <span className="text-xs text-muted-foreground">{me.title}</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => (setOpen(false), signOut())}>Switch user</Button>
          </div>
        </SheetHeader>
        <div className="flex flex-col gap-3 p-4 text-sm">
          <h3 className="text-base font-semibold">Your preferences</h3>
          {brief && (
            <div>
              <div className="text-xs text-muted-foreground">In use on this brief</div>
              <div className="border-t py-2">Who to tag: {Object.entries(brief.prefs.contact_map).map(([t, p]) => `${t} → ${p}`).join(' · ')}</div>
              <div className="border-t py-2">Times: yours in {brief.zones.ae.label}, the client's in {brief.zones.client.label}{brief.zones.client.from_rfp && ' (from the RFP)'}</div>
            </div>
          )}
          <div className="text-xs text-muted-foreground">Saved by you</div>
          {groups.length ? (
            groups.map((g) => (
              <div key={g.title}>
                <div className="text-xs text-muted-foreground">{g.title}</div>
                {g.rows.map((r) => (
                  <div className="flex flex-wrap items-center gap-2 border-t py-1" key={r.id}>
                    <span className="min-w-0 flex-1">{describe(r)}</span>
                    <span className="text-xs text-muted-foreground">{r.proposal_id == null ? 'every brief' : 'this brief only'}</span>
                    <Button variant="outline" size="sm" onClick={() => undo(r.id)}>Undo</Button>
                  </div>
                ))}
              </div>
            ))
          ) : (
            <div className="text-muted-foreground">Nothing saved yet. Open a brief, ask the chat to change something, then approve it.</div>
          )}
          {brief && <div className="text-xs text-muted-foreground">Locked: the buyer's priority labels are always shown exactly as written.</div>}
        </div>
      </SheetContent>
    </Sheet>
  )
}
