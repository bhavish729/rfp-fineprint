# Deal dashboard: Daniel's home screen

Designed from `PERSONA.md`. Pain 8 (about 12 deals) is the reason it exists; pains 1, 3, 5, 6 decide what each section shows. `#/` is the dashboard; upload is `+ New RFP` on it; the brief is still `#/p/:id`.

| Section (top to bottom) | Pain | Why it is there |
|---|---|---|
| **Three numbers** (overdue, for you in 7 days, open questions) | 8, 2 | How bad is it, before any reading. |
| **Deal filter** (one chip per deal) | 8 | At 12 deals, narrow the list to one deal in a tap. |
| **Needs you now:** vendor actions overdue or due by tomorrow, ticks inside | 1, 8 | The only loud block. Answers "what can I still lose today?". |
| **Next 7 days, grouped by weekday.** Each row leads with his time ("1:00 PM ET"), then the client's, a Done tick, a source. "Later" and "done" are collapsed. Buyer-only dates are muted. | 1, 8, 7 | He plans by weekday. Deadlines sit above strategy: a missed one can't be recovered, a go/no-go can wait an hour. |
| **"Can we win?" scoreboard row per deal**, most urgent first: the call and counts on two lines; tap for unmet knock-outs (buyer's own label, source), first conflict, next action. Only urgent deals start open. | 8, 4, 3 | Makes go/no-go comparable across deals; knock-outs only, labels copied, never reworded. |
| **Signal chips** on each row: overdue, open questions, terms for Deal Desk, buying groups. | 5, 6 | Deal Desk terms and buying groups are visible before he opens a brief. |
| **`+ New RFP`** in the header; unread packages show as a row and become a card. | 8, 7 | One tap from home to the pipeline. |

## The call, and how honest it is

From the brief's `fit` (knock-outs met of total, `orbit-capabilities.sample.json`):
green = all met; amber = "Check N before bidding"; grey = **Not assessed** (the sample file knows none of this deal's knock-outs) or no knock-outs found.

- Never red, never "no-bid": the sample data only says "Met", so "Check" means *not confirmed*, not *failed*.
- Missing data is not a loss. Globex reads 0 of 5 in the brief only because its knock-outs (M-1..M-5) aren't in the sample file, so the dashboard says "Not assessed".
- Every card carries the *Sample Orbit data* chip. A real call needs the real capability matrix, pricing and competition. Conflicts, questions and terms sit beside the call, not inside a score.
- "Needs you first" = anything overdue, then the soonest un-ticked vendor action; "today" is the brief's `as_of`, not the wall clock.

## Not built

Search/filters, snooze, deadline notifications, a real Orbit lookup. One list with "Show all" is enough at 12 deals.

## Status

Server (`server/dashboard.ts`, `GET /api/dashboard`, `fit.assessed` in `brief.ts`), `server/dashboard.test.ts` and routing were already done before the UI-only scope change arrived. Nothing is committed. Screenshots: notes folder, `dashboard-*-390.jpg`.

## Review pass (ui-ux-pro-max, 2026-12-15)

Logo tiles per deal; logo/initials colours darkened to 4.5:1+; 44px filter chips; tabular numbers on times and counts; summary announced as one status phrase; Done ticks update at once (optimistic); one primary action per screen ("+ New RFP"); long conflict chip wraps; larger source tap area; "Try again" on a failed load. Known trade-off: the deal filter scrolls sideways (chip row, with a fade).
