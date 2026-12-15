// The chat beside the brief: answers from the package with sources, and suggests layout changes he must approve.
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { z } from 'zod'
import {
  CopilotKitProvider,
  CopilotChat,
  useAgentContext,
  useFrontendTool,
  useHumanInTheLoop,
  useConfigureSuggestions,
  useAgent,
  ToolCallStatus,
} from '@copilotkit/react-core/v2'
import '@copilotkit/react-core/v2/styles.css' // its colours and radius come from our tokens: see [data-copilotkit] in tailwind.css
import { api, type Brief, type PrefRow, type Source } from './api.ts'
import { Chip, Src } from './ui.tsx'
import { useMe } from './user.ts'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

const BLOCK: Record<string, string> = { groups: 'Buying groups', terms: 'Deal Desk terms', team: 'Team' }

/** Every part of the brief the chat can point at; the ids are the `sec-…` ids in Brief.tsx. */
export const SECTIONS = {
  deadline: 'Next deadline',
  gonogo: 'Go / no-go',
  watch: 'Watch out for',
  'do-next': 'Do this next',
  buyer: 'Buyer and why now',
  learned: 'Learned from you',
  'watch-all': 'All watch-outs',
  knockouts: 'Knock-outs',
  scoring: 'How the buyer scores',
  deadlines: 'All deadlines',
  questions: 'Questions for our team',
  contacts: 'Who we may contact',
  'deal-plan': 'Deal plan',
  goals: 'Goals and volumes',
  requirements: 'Requirements tab',
  commercial: 'Commercial tab',
  timeline: 'Timeline tab',
  sources: 'Sources tab',
} as const
export type Section = keyof typeof SECTIONS
/** Scroll the brief to a section and/or the fact cited at `where`, open it, ring it. False when it is not in the brief. */
export type Focus = (t: { section?: Section; where?: string }) => boolean
// where an approved change shows up in the brief
const CHANGED: Record<string, Section> = { deal_order: 'deal-plan', contact: 'questions', timezone: 'deadline', wording: 'learned' }

type Shared = { proposalId: number; prefs: PrefRow[]; refresh: () => void; reload: () => Promise<unknown>; focus: Focus }
const Ctx = createContext<Shared>(null!)

export default function Chat(props: { proposalId: number; brief: Brief; reload: () => Promise<unknown>; focus: Focus }) {
  return (
    <CopilotKitProvider runtimeUrl="/api/copilotkit" enableInspector={false}>
      <Inner {...props} />
    </CopilotKitProvider>
  )
}

function Inner({ proposalId, brief, reload, focus }: { proposalId: number; brief: Brief; reload: () => Promise<unknown>; focus: Focus }) {
  const [prefs, setPrefs] = useState<PrefRow[]>([])
  const [pkg, setPkg] = useState('')
  const refresh = useCallback(() => void api.prefs(proposalId).then(setPrefs).catch(() => {}), [proposalId])
  useEffect(() => {
    refresh()
    api.packageText(proposalId).then(setPkg).catch(() => {})
  }, [proposalId, refresh])

  const me = useMe()
  useAgentContext({ description: 'The account executive reading this brief (address them as this person)', value: me ? { name: me.name, title: me.title } : null })
  useAgentContext({ description: 'The current brief, with the source location of every fact', value: brief as any })
  useAgentContext({ description: 'The full RFP package text; each chunk is headed by its source location in [brackets]', value: pkg })
  useAgentContext({ description: 'Preferences saved so far (proposal_id null = every brief)', value: prefs as any })

  // Chips learn quietly from what he asks (chips only; brief changes still need Approve).
  const [chips, setChips] = useState<{ suggestions: string[]; learned: number } | null>(null)
  const loadChips = useCallback(() => void api.chipSuggestions(proposalId).then(setChips).catch(() => {}), [proposalId])
  useEffect(loadChips, [loadChips])
  const { agent } = useAgent()
  useEffect(() => {
    const sub = agent.subscribe({
      onNewMessage: ({ message }: any) => {
        if (message.role === 'user' && typeof message.content === 'string') void api.logChat(proposalId, message.content).catch(() => {})
      },
    })
    return () => sub.unsubscribe()
  }, [agent, proposalId])
  useConfigureSuggestions(
    {
      available: 'before-first-message',
      suggestions: (chips?.suggestions ?? []).map((m) => ({ title: m, message: m })),
    },
    [chips?.suggestions.join('|')],
  )

  useFrontendTool({
    name: 'show_cards',
    description: 'Show facts from the brief or package as cards, each with its source location and the exact words that support it. He taps the source to open the original file at that place, so the quote must be copied character for character from the package.',
    parameters: z.object({
      cards: z.array(
        z.object({
          title: z.string().describe('Short headline of the fact'),
          detail: z.string().describe('One or two sentences'),
          source: z.string().describe('Source location exactly as the context writes it, e.g. "RFP §5.1"'),
          quote: z.string().describe('The exact words from the package at that location that support the fact, copied verbatim (one sentence or table row, no ellipsis)'),
          badge: z.string().optional().describe("Optional short label, e.g. the buyer's priority label exactly as written"),
        }),
      ),
    }),
    handler: async () => 'shown',
    render: Cards,
  })

  // Read-only: it can only move the reader's eye. Nothing it takes can change a fact or a priority label.
  useFrontendTool({
    name: 'show_in_brief',
    description:
      'Scroll the brief beside the chat to where a fact is and highlight it (opens the section or tab it is in). Call it whenever your answer is about something already in the brief, together with show_cards.',
    parameters: z.object({
      section: z.enum(Object.keys(SECTIONS) as [Section, ...Section[]]).describe(
        'The part of the brief: ' + Object.entries(SECTIONS).map(([k, v]) => `${k} = ${v}`).join('; '),
      ),
      source: z.string().optional().describe('The source location of the fact exactly as the brief writes it, e.g. "RFP §5.1"; rings that line'),
    }),
    handler: async ({ section, source }) =>
      focus({ section, where: source }) ? 'shown in the brief' : 'that part is not in this brief',
  })

  useFrontendTool({
    name: 'draft_message',
    description: 'Draft an email for him to send himself. It is never sent by this tool.',
    parameters: z.object({ to: z.string().describe('Recipient name or email'), subject: z.string(), body: z.string() }),
    handler: async () => 'draft shown; he sends it himself',
    render: Draft,
  })

  useHumanInTheLoop({
    name: 'suggest_change',
    description:
      "Suggest one change to how the brief is arranged, who a topic is routed to, how it is worded, or which time zone is shown. He approves or declines it in a card. Never use it to change facts, dates, requirements or the buyer's priority labels (Mandatory, High, Medium...): those are locked.",
    parameters: z.object({
      kind: z.enum(['deal_order', 'contact', 'wording', 'timezone']).describe('deal_order: order of the deal-plan blocks; contact: who to tag for a topic; wording: a phrasing rule; timezone: a shown time zone'),
      summary: z.string().describe('One sentence saying what changes, for him to approve'),
      deal_order: z
        .array(z.enum(['groups', 'terms', 'team']))
        .optional()
        .describe('kind=deal_order only: all three blocks in the new order. groups = buying groups, terms = Deal Desk / legal terms, team = our team tasks'),
      topic: z.string().optional().describe('kind=contact only: the topic, e.g. "Security"'),
      person: z.string().optional().describe('kind=contact only: the person to tag for that topic'),
      rule: z.string().optional().describe('kind=wording only: the wording rule, 3-200 characters. Prefer a plain swap such as "Say vendor, not supplier" or "supplier -> vendor", which applies at once'),
      who: z.enum(['ae', 'client']).optional().describe("kind=timezone only: ae = his own time zone, client = the buyer's"),
      tz: z.string().optional().describe('kind=timezone only: IANA time zone name, e.g. "America/Chicago"'),
    }),
    render: Suggestion,
  })

  return (
    <Ctx.Provider value={{ proposalId, prefs, refresh, reload, focus }}>
      <div className="flex flex-col gap-3">
        <Card className="gap-0 overflow-hidden py-0">
          <CardHeader className="flex-row items-center gap-2 border-b px-4 py-3">
            <CardTitle className="flex-1">Ask your brief</CardTitle>
            <CardDescription className="text-xs">Changes need your OK</CardDescription>
          </CardHeader>
          {!!chips?.learned && (
            <div className="flex items-center gap-2 border-b px-4 text-xs text-muted-foreground">
              <span className="flex-1">Starter chips: based on what you ask most</span>
              <Button variant="ghost" size="sm" onClick={() => api.clearChat().then(loadChips)}>Clear history</Button>
            </div>
          )}
          {/* tall enough to read an answer without scrolling the page; the preferences panel stays in view below it */}
          <div className="flex h-[max(420px,75vh)] flex-col md:h-[max(480px,calc(100vh-400px))] [&>*]:min-h-0 [&>*]:flex-1">
            <CopilotChat threadId={'proposal-' + proposalId} labels={{ chatInputPlaceholder: 'Ask, or tell the brief what to change…' }} />
          </div>
        </Card>
        <Prefs brief={brief} />
      </div>
    </Ctx.Provider>
  )
}

// ---------- tool cards ----------
type Card = { title: string; detail: string; source: string; quote?: string; badge?: string }
function Cards({ args, status }: { args: Partial<{ cards: Card[] }>; status: ToolCallStatus }) {
  return (
    <div className="my-1.5 flex flex-col gap-2">
      {(args.cards ?? []).map((c, i) => (
        <Card className="items-start gap-1 px-3 py-2.5 shadow-none" key={i}>
          {c?.badge && <Chip>{c.badge}</Chip>}
          <div className="font-semibold">{c?.title}</div>
          <div>{c?.detail}</div>
          {status === ToolCallStatus.InProgress || !c?.source ? <div className="text-xs text-muted-foreground">{c?.source}</div> : <CardSource card={c} />}
        </Card>
      ))}
    </div>
  )
}

/** The card's citation, checked against the package, as the same source chip the brief uses (opens the original). */
function CardSource({ card }: { card: Card }) {
  const { proposalId, focus } = useContext(Ctx)
  const [src, setSrc] = useState<Source | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    if (!card.quote) return setSrc({ where: card.source, quote: '(the chat gave no quote)', ok: false, pid: proposalId })
    api.cite(proposalId, card.source, card.quote).then(
      (s) => setSrc({ ...s, chat: { title: card.title, detail: card.detail } }),
      () => setSrc(null),
    )
  }, [proposalId, card.source, card.quote])
  return (
    <div className="flex flex-wrap items-center gap-2">
      {src ? <Src src={[src]} /> : <span className="text-xs text-muted-foreground">{card.source}</span>}
      {missing ? (
        <span className="text-xs text-muted-foreground">Not in the brief; open the source instead</span>
      ) : (
        <Button variant="outline" size="sm" onClick={() => setMissing(!focus({ where: card.source }))}>Show in brief</Button>
      )}
    </div>
  )
}

function Draft({ args }: { args: Partial<{ to: string; subject: string; body: string }> }) {
  const [copied, setCopied] = useState(false)
  const { to = '', subject = '', body = '' } = args
  const mailto = `mailto:${encodeURIComponent(to.includes('@') ? to : '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  return (
    <Card className="my-1.5 gap-2 px-3 py-3 shadow-none">
      <div className="text-xs text-muted-foreground">Draft, not sent · To: {to}</div>
      <div className="font-semibold">{subject}</div>
      <div className="whitespace-pre-wrap">{body}</div>
      <div className="flex flex-wrap gap-2">
        <a className={buttonVariants({ variant: 'outline', size: 'sm' })} href={mailto}>Open in email</a>
        <Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`).then(() => setCopied(true))}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </Card>
  )
}

// ---------- suggestions ----------
type Change = {
  kind: 'deal_order' | 'contact' | 'wording' | 'timezone'
  summary: string
  deal_order?: string[]
  topic?: string
  person?: string
  rule?: string
  who?: 'ae' | 'client'
  tz?: string
}
function toPref(c: Partial<Change>) {
  if (c.kind === 'deal_order') return { key: 'deal_order' as const, value: c.deal_order }
  if (c.kind === 'contact') return { key: 'contact_map' as const, value: { [c.topic ?? '']: c.person } }
  if (c.kind === 'wording') return { key: 'wording' as const, value: c.rule }
  return { key: c.who === 'ae' ? ('tz_ae' as const) : ('tz_client' as const), value: c.tz }
}
function plain(c: Partial<Change>) {
  if (c.kind === 'deal_order') return `Deal plan order: ${(c.deal_order ?? []).map((b) => BLOCK[b] ?? b).join(' → ')}`
  if (c.kind === 'contact') return `Tag ${c.person ?? '…'} for ${c.topic ?? '…'}`
  if (c.kind === 'wording') return `Wording rule: ${c.rule ?? '…'}`
  if (c.kind === 'timezone') return `${c.who === 'ae' ? 'Your' : "Client's"} time zone: ${c.tz ?? '…'}`
  return ''
}
// The tool result arrives as a string; it may be JSON, or JSON of a JSON string.
function parse(r: unknown): { approved?: boolean; preference_id?: number; error?: string } {
  let v = r
  for (let i = 0; i < 2 && typeof v === 'string'; i++) {
    try {
      v = JSON.parse(v)
    } catch {
      break
    }
  }
  return v && typeof v === 'object' ? (v as any) : {}
}

type SuggestionProps =
  | { args: Partial<Change>; status: ToolCallStatus.InProgress; respond: undefined; result: undefined }
  | { args: Change; status: ToolCallStatus.Executing; respond: (r: unknown) => Promise<void>; result: undefined }
  | { args: Change; status: ToolCallStatus.Complete; respond: undefined; result: string }

function Suggestion(p: SuggestionProps) {
  const { proposalId, prefs, refresh, reload, focus } = useContext(Ctx)
  const [remember, setRemember] = useState(p.args.kind !== 'timezone' || p.args.who !== 'client') // a buyer's zone rarely belongs on every brief
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const done = p.status === ToolCallStatus.Complete ? parse(p.result) : null
  const saved = done?.preference_id != null && prefs.some((r) => r.id === done.preference_id)

  async function approve() {
    if (p.status !== ToolCallStatus.Executing) return
    setBusy(true)
    try {
      const { id } = await api.savePref({ proposal_id: remember ? null : proposalId, origin: proposalId, ...toPref(p.args) })
      await reload()
      refresh()
      setTimeout(() => focus({ section: CHANGED[p.args.kind] }), 50) // after React has drawn the new brief
      await p.respond({ approved: true, remembered: remember, preference_id: id })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
      await p.respond({ approved: false, error: msg })
    }
    setBusy(false)
  }
  async function undo() {
    await api.undoPref(done!.preference_id!)
    await reload()
    refresh()
    setTimeout(() => focus({ section: CHANGED[p.args.kind!] }), 50)
  }

  return (
    <Card className="my-1.5 gap-2 border-learned-foreground/30 bg-learned/50 px-3 py-3 shadow-none">
      <div className="font-semibold">Suggested change to the brief</div>
      <div>{p.args.summary}</div>
      <div className="font-semibold">{plain(p.args)}</div>
      {p.args.kind === 'wording' && <div className="text-xs text-muted-foreground">A plain swap (X → Y) applies now; other rules apply on Run again.</div>}
      {(error || done?.error) && <div role="alert" className="text-danger-foreground">{error || done?.error}</div>}
      {p.status === ToolCallStatus.Executing && (
        <>
          <Label className="min-h-11 cursor-pointer font-normal">
            <Checkbox className="size-5 bg-card" checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
            Remember for every brief
          </Label>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={approve}>Approve</Button>
            <Button variant="outline" disabled={busy} onClick={() => p.respond({ approved: false })}>Not now</Button>
          </div>
        </>
      )}
      {done && (
        <div className="flex flex-wrap items-center gap-2">
          {done.approved ? <Chip tone="green">Approved</Chip> : <Chip>Not applied</Chip>}
          {done.approved && saved && p.args.kind && (
            <Button variant="outline" size="sm" onClick={() => focus({ section: CHANGED[p.args.kind!] })}>Show in brief</Button>
          )}
          {done.approved && (saved ? <Button variant="outline" size="sm" onClick={undo}>Undo</Button> : <span className="text-xs text-muted-foreground">Undone</span>)}
        </div>
      )}
    </Card>
  )
}

// ---------- saved preferences ----------
function describe(r: PrefRow) {
  const v = r.value as any
  if (r.key === 'deal_order') return `Deal plan order: ${(v as string[]).map((b) => BLOCK[b] ?? b).join(' → ')}`
  if (r.key === 'wording') return `Wording: ${v}`
  if (r.key === 'tz_ae') return `Your time zone: ${v}`
  if (r.key === 'tz_client') return `Client's time zone: ${v}`
  return Object.entries(v as Record<string, string>).map(([t, p]) => `${t} → ${p}`).join(', ')
}

function Prefs({ brief }: { brief: Brief }) {
  const { prefs, refresh, reload } = useContext(Ctx)
  const rows = prefs.filter((r) => r.key !== 'as_of')
  const groups = [
    { title: 'Who to tag', rows: rows.filter((r) => r.key === 'contact_map') },
    { title: 'Order, wording and time zones', rows: rows.filter((r) => r.key !== 'contact_map') },
  ].filter((g) => g.rows.length)
  const undo = (id: number) => api.undoPref(id).then(() => (reload(), refresh()))
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle>Your preferences</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 px-4">
        {/* what this brief is using right now, defaults included, so the panel is never blank */}
        <div>
          <div className="text-xs text-muted-foreground">In use on this brief</div>
          <div className="border-t py-2">Who to tag: {Object.entries(brief.prefs.contact_map).map(([t, p]) => `${t} → ${p}`).join(' · ')}</div>
          <div className="border-t py-2">Times: yours in {brief.zones.ae.label}, the client's in {brief.zones.client.label}{brief.zones.client.from_rfp && ' (from the RFP)'}</div>
        </div>
        <div className="text-xs text-muted-foreground">Saved by you</div>
        {groups.length ? (
          groups.map((g) => (
            <div key={g.title}>
              <div className="text-xs text-muted-foreground">{g.title}</div>
              {g.rows.map((r) => (
                <div className="flex flex-wrap items-center gap-2 border-t py-1" key={r.id}>
                  <span className="flex-1">{describe(r)}</span>
                  <span className="text-xs text-muted-foreground">{r.proposal_id == null ? 'every brief' : 'this brief only'}</span>
                  <Button variant="outline" size="sm" onClick={() => undo(r.id)}>Undo</Button>
                </div>
              ))}
            </div>
          ))
        ) : (
          <div className="text-muted-foreground">Nothing saved yet. Ask the chat to change something, then approve it.</div>
        )}
        <div className="text-xs text-muted-foreground">Locked: the buyer's priority labels are always shown exactly as written.</div>
      </CardContent>
    </Card>
  )
}
