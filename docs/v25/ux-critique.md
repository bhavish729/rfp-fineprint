⚠️ Partial run: both assessments ran as isolated subagents, but the detector's in-page overlay was skipped, and its URL scans could not sign in, so they rendered only the sign-in screen. Another session was editing the same checkout, and the overlay can edit the entry HTML. Browser measurements came from the app's browser pane instead. The review used the 2-deal dev data; density at 12 deals is extrapolated.

# Impeccable critique: "Your deals" dashboard and the brief (2026-12-16)

The ground truth is the assignment's own documents: `AE_Persona_Daniel_Ortiz.docx`, `AE_Feedback_on_Previous_Brief.docx` and the Build Day task PDF. `PERSONA.md` and the earlier `docs/v25/ux-review.md` were also read. Mode: Operate.

## Design health score (dashboard)

| # | Heuristic | Score | Key issue / next point |
|---|---|---|---|
| 1 | Visibility of system status | 3 | "Demo date" is explained only on the brief; a Done tick gives no toast (F11) |
| 2 | Match system / real world | 2 | "Can we win?" isn't a win call; deal / proposal / RFP / brief are used for the same thing (F5, F9) |
| 3 | User control and freedom | 2 | No undo on Done; the "All proposals" link goes to a pipeline page (F11) |
| 4 | Consistency and standards | 2 | Filter pills act as tabs; the breadcrumb looks like a link but isn't (F11, F19) |
| 5 | Error prevention | 3 | A mis-tick silently drops an overdue item from the loud block |
| 6 | Recognition over recall | 2 | The deal is the third thing in each deadline row (F1, F2) |
| 7 | Flexibility and efficiency | 2 | No "next for you" per deal; the only filter is per deal (F3) |
| 8 | Aesthetic and minimalist | 1 | Tiles, pills, a date feed, two accordions and a scoreboard all compete; about 25 labels under 13px (F1–F4) |
| 9 | Error recovery | 3 | A failed brief shows "Needs attention" with no cause |
| 10 | Help and documentation | 2 | "Not assessed" and "Sample data" are explained only inside expanded cards |
| **Total** | | **22/40** | **Acceptable: significant improvements needed.** The brief page scores about the same (better on 1, worse on 8). |

## Design specificity verdict

- **LLM assessment:** a competent but generic shadcn dashboard (KPI tiles → filter pills → card feed), not yet Daniel's tool. Three things are truly his: the "your time first, client second" deadline row, "Not assessed" instead of "0 of 5", and the conflict chip on a date. The layout doesn't say which deal needs him today, which is the one question the screen exists to answer.
- **Deterministic scan:** 5 files scanned, 1 finding: `border-accent-on-rounded` at `web/Dashboard.tsx:65` (a coloured top stripe on the rounded stat tiles). It is a true positive and part of the generic look. The URL scans returned nothing, but they couldn't sign in, so they don't cover the signed-in views.
- **Visual overlays:** not injected (shared checkout). Browser measurements were taken instead.

## Pain points from the assignment vs. today's UI

| Original pain or need (source) | Today | Status |
|---|---|---|
| Every dated deadline at the very top, with the time zone (feedback 1) | Brief: the black bar with both zones comes first. Dashboard: rows lead with his zone, but only after the tiles and pills. | Brief: met. Dashboard: partly |
| One page, read on his phone between calls (feedback 2, persona) | Dashboard: 1306px tall for 2 deals. Brief: a desktop page by decision, which contradicts this. | Not met on the brief, partly on the dashboard |
| Only true must-haves and knock-outs (feedback 3) | Knock-out count per deal, "check TS-3" on the brief; the full list sits in a tab | Met |
| The buyer's own priority labels (feedback 4) | Labels are copied as written; the chat can't change them | Met |
| Flag unusual commercial terms for Deal Desk early (feedback 5) | Dashboard shows a count ("8 for Deal Desk"); the terms sit in a fold or tab | Partly: a count isn't a flag |
| Buying groups and what each wants (feedback 6) | A count inside an expanded deal card; the groups themselves sit inside the Deal plan fold | Partly: counted, not surfaced |
| Every fact sourced (task, persona) | A source chip on every row | Met (noisy: about 60 per brief) |
| Understandable in 5 minutes (task) | Brief: about 20 blocks, 9 folds, 5 tabs | Not met |
| Gets better with use (task) | Learned from you + preferences with Undo; chat chips learn | Met as a mechanism; it competes with the chat for attention |
| About 12 active deals at a glance, top priorities, which deal needs him (persona book) | A date-ordered feed first, the deals collapsed below it; the computed "why this deal" (`attention.why`) is never shown | Not met |

## Overall impression

Every fact is right, honest and sourced; the hierarchy is the problem. Opening the dashboard between calls, Daniel learns "0 overdue" and then has to read a feed of deadlines to work out which deal each belongs to. The answer he needs, which deal needs him and why, is already computed on the server (`server/dashboard.ts`, `attention.why`) and never shown. The biggest opportunity: make the first screen one row per deal, sorted by urgency, each with one line of why.

## What's working

1. **Deadline rows in his time first:** "1:00 PM ET · 12:00 PM CT", with the client's date only when it differs. That is pain 1 done right.
2. **Honesty rules followed:** "Not assessed", and "Sources disagree: confirm the real date first" instead of a bare "overdue".
3. **The brief's change highlight** answers "what did that do?" with no copy.

## Priority issues

- **[F1 · P0] The first screen doesn't say which deal needs him.** The deal list starts about 1,030px down, collapsed, and `attention.why` is never rendered. *Fix:* the first screen is one row per deal, sorted by urgency (the server already sorts), with the name, one line of why ("Written questions due Mon 1:00 PM ET · in 4 days") and one status dot; tap opens the brief. 12 rows × 56px ≈ 670px, one phone screen. *Command:* `/impeccable distill`, then `/impeccable layout`.
- **[F2 · P0] The deadline feed puts the deal last.** Each row runs about 7 elements, with the deal as a 13px link under the time. *Fix:* deal name first on the row; "Next 7 days" capped at about 5 across all deals, with "All N deadlines" behind a tap; the list goes below the deal rows. *Command:* `/impeccable layout`.
- **[F3 · P1] No "next move" when nothing is urgent.** The red block vanishes and nothing replaces it. *Fix:* always show one "Next for you" line at the top: "Written questions · Globex · Mon 1:00 PM ET (in 4 days)", or "Nothing due before Mon". *Command:* `/impeccable clarify`.
- **[F4 · P1] Vanity tiles.** "10 open questions" names no owner and no action, and the tiles carry the coloured stripe the detector flagged. *Fix:* drop them; fold "overdue / due in 7 days" into the Next-for-you line. *Command:* `/impeccable distill`.
- **[F14–F16 · P1] Brief: about 20 blocks, three overlapping ways to navigate, and a chat with no job.** *Fix:* keep five answers on the page; replace the tabs and folds with section chips that open the section in the chat column. A tap needs no model call. A typed question calls `show_section({section, filter})`, which renders stored data through the existing components, so the model never writes a fact (pain 3 is safe). Details are in `ux-review.md`. *Command:* `/impeccable distill`.

## Persona red flags

- **Daniel between calls, on his phone:** the first screen answers "any overdue?" and then nothing about which deal. Finding the deal takes three taps: expand a card, read "Next for you", open the brief. "Switch user" takes a third of the top bar.
- **Daniel at his desk triaging 12 deals:** no filter for "needs Deal Desk", "has conflict" or "knock-out to check"; 12 collapsed cards sit under 20+ deadline rows; no keyboard path.
- **A new AE like Marisol:** two identical "+ New RFP" buttons, "As of today · 0 live" as if data were loaded, no word on what a brief is or how long it takes, and after uploading she lands on a page called "Proposals" she has never seen.

## Minor observations

- Avatar initials are 9–10px (their contrast reading was a measurement artefact; the size is real).
- The Done checkbox is 24px inside its row; check that the whole row is the tap target.
- CopilotKit's chat buttons are 32–36px: copy, attach, send, thumbs.
- On a brief, a preferences checkbox (20px) has no label.
- The deal card chevron is misaligned.
- "Needs you now" caps at 3 without showing the full count.
- A Done tick has no undo toast.
- "Brief info" hides the files-read and quotes-verified counts, which are the trust signals.

## Page naming and URLs

Today every route has the document title "Orbit · RFP brief". `#/p/1` (the brief) and `#/proposals/1` (the upload pipeline) look alike, and the same object is called a deal, a proposal, an RFP and a brief.

Recommendation, one noun each: a **deal** is the AE's book entry, the **brief** is the generated page, the **RFP package** is the upload. "Proposals" is retired as a word users see. Routes:

| Route | Page | Title |
|---|---|---|
| `#/deals` | home | Your deals · Orbit |
| `#/deals/1-acme-co` | brief | Acme Co · Brief · Orbit |
| `#/deals/1-acme-co/package` | files read and processing | Acme Co · RFP package · Orbit |
| `#/deals/new` | upload | New RFP · Orbit |
| `#/sign-in` | sign-in | Sign in · Orbit |
| `#/admin/retrieval-metrics` | metrics | Retrieval metrics · Orbit |

- Routes resolve by the leading id, so a changed slug still works.
- Redirect the old `#/p/:id` and `#/proposals/:id` so bookmarks keep working.
- Set `document.title` on every route.
- The brief's H1 is the deal name, with the RFP title under it.
- The breadcrumb "Your deals / Acme Co" becomes a real link.

## Questions to consider

1. The answer to "which deal needs me" is computed already. Why is it the one thing hidden?
2. If the brief is a desktop page, the dashboard is the only phone screen. Should it carry a one-tap "send to my SE / Deal Desk", rather than more information?
3. What would be lost if the dashboard had no tiles, no pills and no feed: just 12 rows sorted by urgency, one sentence each?
4. What must the brief show on its own when the AI is down?
5. "Can we win?" answered with "Not assessed" on the first deal: should the label simply say what's there?

## All findings

19 findings: 2 P0, 8 P1, 7 P2, 2 P3. F1–F13 are the dashboard, F14–F19 the brief. The table lists the ones not covered above; the full text is in the review transcript.

| ID | P | H | Where | What | Fix |
|---|---|---|---|---|---|
| F5 | P1 | 2 | Dashboard.tsx:252 | "Can we win?" shows knock-out status, not a win call | Rename to the deal list; plain status word per deal |
| F6 | P1 | 8 | deal cards | Up to 6 chips per card; counts, not signals | At most 2 chips, only ones that need him |
| F7 | P1 | load | page | Grows with every deal | Cap the dated list; deals above it |
| F8 | P2 | 4 | Dashboard.tsx:17 | Hidden cap on "needs you now" | Show the count in the heading |
| F9 | P2 | 2 | everywhere | Four names for one object | Deal / brief / RFP package |
| F10 | P2 | 4 | empty state | Duplicate CTA, "0 live" subtitle | One CTA and a one-line expectation |
| F11 | P2 | 3 | Dashboard.tsx:118 | Done has no undo | Toast with Undo; keep the item visible until reload |
| F12 | P2 | 4 | deal card | Chevron misaligned | Align to the title row |
| F13 | P3 | 6 | top bar | Switch user as prominent as New RFP | Behind the avatar (planned profile panel) |
| F17 | P2 | 2 | brief | Persona says phone; the brief is a desktop page | Make the dashboard the full phone journey |
| F18 | P2 | 2 | brief top bar | Trust signals hidden in "Brief info" | One quiet line under the deadline bar |
| F19 | P3 | 4 | brief crumb | "Proposals" isn't a link | "Your deals / Acme Co", linked |

## Against the user's 20/80 spec (added 2026-12-16)

The spec: the brief is the 20% page, one page and readable on a phone in about 5 minutes. It holds the bid call, next deadline and countdown, who he may contact, unusual terms, and who at Acme wants what. Everything else is chat and detail, on demand.

| Problem (job) | Today | Status |
|---|---|---|
| 1. Details spread across files (find) | All 4 files read, addendum applied, every fact cites file + section or tab + row; the source viewer opens the original | Met |
| 2. Reads on his phone, one page (find) | Brief is about 20 blocks, 9 folds and 5 tabs (about 2 phone screens before the folds); treated as a desktop page since this morning | Not met |
| 3. Only deal-breakers (find) | "4 of 5 knock-outs met · check TS-3"; the 134 requirements sit in a tab | Met |
| 4. Deadlines at top, zones, addendum applied (trust) | The next deadline and countdown are the top block in both zones; Dec 4 → Dec 11 shows as a watch-out; the full list is in a fold | Met for the next deadline; the rest is one tap away |
| 5. Buyer's own Mandatory/High/Medium tags (trust) | Copied as written; the chat cannot change them | Met |
| 6. Every fact sourced (trust) | A source on every line | Met |
| 7. Tell each teammate what to review (plan) | "Who on our team looks at what" sits inside the Deal plan fold | Partly: built, but behind a tap |
| 8. Unusual terms reach Deal Desk late (plan) | Inside the Deal plan fold and the Commercial tab; the dashboard shows only a count | Partly: the spec puts it on the main page |
| 9. Who at the buyer wants what (plan) | Buying groups inside the Deal plan fold | Partly: the spec puts it on the main page |

**The main page today vs. the spec's 20%:**

| Item | Spec's 20% | Today |
|---|---|---|
| Should we bid? | ✓ | ✓ (go/no-go) |
| Next deadline and countdown | ✓ | ✓ |
| Who he may contact | ✓ | ✗ (a fold) |
| Unusual terms | ✓ | ✗ (a fold and a tab) |
| Who at Acme wants what | ✓ | ✗ (a fold) |
| Watch-outs, do-next, demo banner, 5 tabs, 9 folds | – | on the page |

Two of the five 20% items are on the page. Three are behind a tap, and the page spends its space on items the spec leaves out.

**The 80% chat questions:**
- "What's due this week?" and "What changed in the addendum?" are answerable from context today, but answer as text and cards; a rendered section would be better.
- "Who answers the EU data question?" needs the team routing, which exists (contact map + questions).
