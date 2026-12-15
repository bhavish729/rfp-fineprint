// "Your profile": who is signed in, the way back to the picker, and every preference the brief has learned from this AE.
// Lives in the top bar so it works on every screen. On a brief it lists what is in force there (from the brief, which reloads after an Undo); elsewhere it fetches the rules for every brief.
import { useCallback, useEffect, useState } from 'react'
import { api, type Brief, type PrefRow } from './api.ts'
import { signOut, type Persona } from './user.ts'
import { Avatar } from './ui.tsx'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Lock, LogOut, RotateCcw, Undo2 } from 'lucide-react'

export const BLOCK: Record<string, string> = { groups: 'Buying groups', terms: 'Deal Desk terms', team: 'Team' }
/** Tells the brief page and the chat that a preference was undone here, so they reload. */
export const PREFS_CHANGED = 'prefs-changed'

/** One learned rule as the lists show it: a short line, and a muted line with its scope, where it came from and what it replaced. */
export type LearnedItem = { id: number; key: string; short: string; scope: string; carried?: boolean; from?: string | null; was?: string | null; at?: string; wording?: boolean }

// shortcut: off a brief there is no server-formatted line, so time zones show the IANA city ("London"); fine until a dashboard needs "UK"
const shortOf = (r: PrefRow): string => {
  const v = r.value as any
  if (r.key === 'deal_order') return (v as string[]).map((b) => BLOCK[b] ?? b).join(' → ')
  if (r.key === 'wording') return String(v).replace(/\s*->\s*/, ' → ')
  if (r.key === 'tz_ae' || r.key === 'tz_client') return `${r.key === 'tz_ae' ? 'You' : 'Client'}: ${String(v).split('/').pop()!.replaceAll('_', ' ')}`
  return Object.entries(v as Record<string, string>).map(([t, p]) => `${t} → ${p}`).join(', ')
}
export const fromRow = (r: PrefRow): LearnedItem => ({ id: r.id, key: r.key, short: shortOf(r), scope: r.proposal_id == null ? 'every brief' : 'this brief only' })

const GROUPS = [
  { title: 'Routing', keys: ['contact_map'] },
  { title: 'Wording', keys: ['wording'] },
  { title: 'Layout', keys: ['deal_order'] },
  { title: 'Time zones', keys: ['tz_ae', 'tz_client'] },
]

/** Learned rules grouped as Routing / Wording / Layout / Time zones, one line each, Undo as an icon. Used by the profile and the brief's Learned card. */
export function LearnedList({ items, undo, empty }: { items: LearnedItem[]; undo: (id: number) => void; empty: string }) {
  const groups = GROUPS.map((g) => ({ ...g, items: items.filter((i) => g.keys.includes(i.key)) })).filter((g) => g.items.length)
  if (!groups.length) return <p className="text-sm text-muted-foreground">{empty}</p>
  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <section key={g.title} aria-label={g.title}>
          <h4 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{g.title}</h4>
          <ul className="divide-y rounded-lg border bg-card">
            {g.items.map((i) => (
              <li key={i.id} className="flex items-center gap-2 py-1.5 pr-1 pl-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium" title={i.short}>{i.short}</div>
                  <div className="truncate text-xs text-muted-foreground" title={[i.at && `Saved ${i.at}${i.from ? ` on ${i.from}` : ''}`, i.was && `was ${i.was}`].filter(Boolean).join(' · ') || undefined}>
                    {i.scope === 'every brief' ? 'All briefs' : 'This brief'}
                    {i.carried && <span className="text-learned-foreground"> · from {i.from ?? 'another brief'}</span>}
                    {i.was && <> · was {i.was}</>}
                    {i.wording && <> · on next read</>}
                  </div>
                </div>
                {/* a title, not a Tooltip: the sheet focuses this button on open and a Tooltip would pop up unasked */}
                <Button variant="ghost" size="icon" className="text-muted-foreground md:size-8" aria-label={`Undo: ${i.short}`} title="Undo" onClick={() => undo(i.id)}>
                  <Undo2 />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

export function ProfileSheet({ me, brief }: { me: Persona; brief?: Brief; proposalId?: number }) {
  const [open, setOpen] = useState(false)
  const [prefs, setPrefs] = useState<PrefRow[]>([])
  const load = useCallback(() => void fetch('/api/preferences').then((r) => r.json() as Promise<PrefRow[]>).then(setPrefs).catch(() => {}), [])
  useEffect(() => { if (open && !brief) load() }, [open, brief, load])
  const undo = (id: number) => api.undoPref(id).then(() => (brief || load(), window.dispatchEvent(new Event(PREFS_CHANGED))))

  // on a brief: what is in force there (its own rows and carried-over ones, with what they replaced); elsewhere only the ones for every brief
  const items: LearnedItem[] = brief ? brief.learned : prefs.filter((r) => r.key !== 'as_of' && r.proposal_id == null).map(fromRow)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2 px-2 text-xs" aria-label={`Your profile: ${me.name}`}>
          <Avatar name={me.name} src={me.photo_url} />
          <span className="hidden sm:inline">{me.name}</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-sm">
        <SheetHeader className="flex-row items-center gap-3 border-b pr-12">
          <img src={me.photo_url} alt="" width="40" height="40" className="size-10 flex-none rounded-full" />
          <div className="min-w-0 flex-1">
            <SheetTitle className="truncate">{me.name}</SheetTitle>
            <SheetDescription className="truncate text-xs">{me.title}</SheetDescription>
          </div>
        </SheetHeader>
        <div className="flex flex-col gap-4 p-4">
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-semibold">Learned from you</h3>
            <span className="text-xs text-muted-foreground">{brief ? 'on this brief' : 'on every brief'}</span>
          </div>
          <LearnedList items={items} undo={undo} empty="Nothing yet. Ask the chat to change something and approve it." />
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Lock aria-hidden="true" className="size-3" /> Facts and the buyer's priority labels never change.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => (setOpen(false), signOut())}>
              <LogOut data-icon="inline-start" /> Switch user
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                window.confirm(`Reset ${me.name}? This forgets everything learned (rules, chat history, feedback) and unticks Done. Deals stay.`) &&
                api.resetMe().then(() => location.reload())
              }
            >
              <RotateCcw data-icon="inline-start" /> Reset
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
