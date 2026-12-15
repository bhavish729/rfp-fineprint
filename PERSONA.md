# Customer persona: Daniel Ortiz

The person every screen is built for. This is a living document: when a design decision, user feedback or a test teaches us something new about Daniel, add it here with the date and the source.

Sources: `../fwdbuildtaskashwingsr_pmcm/AE_Persona_Daniel_Ortiz.docx` (persona) and `AE_Feedback_on_Previous_Brief.docx` (his feedback, Oct 22, 2026).

## Who he is

- **Role:** Senior Account Executive, Financial Services (North America), at Orbit (proposal and RFx response software).
- **Experience:** 6 years in enterprise SaaS sales, 3 at Orbit.
- **Book:** about 12 active opportunities, 4–6 RFPs a quarter, $150k–$400k ACV per deal.
- **Team he routes work to:** Solutions Engineer (technical questions, demos), Proposal Manager (writes the response), Deal Desk (pricing, commercial terms), Legal (contract terms).
- **In his words:** "I don't need to know everything in the RFP. I need to know what I'd regret not knowing next week."

## His job when an RFP lands

He gets the package by email from procurement. Within a day or two he must:
1. Brief his sales manager (go / no-go).
2. Pull in the SE, Proposal Manager and Deal Desk, and tell each what to look at.
3. Plan questions for the buyer before the question deadline.
4. Make sure nothing with a deadline is missed.

He leads the deal; he does not write the response.

## What he needs to know, fast

1. Who the buyer is, what they're buying, and why now.
2. Every date that matters, **with time zones**.
3. How responses are evaluated and scored.
4. The requirements that really matter, especially any that could **knock Orbit out**.
5. Unusual commercial or contract terms that need Deal Desk or Legal **early**.
6. The buying groups and what each one cares about.
7. Who he is allowed to contact at the buyer.

## How he reads

- **On his phone, between calls.** Short, one page.
- Most important facts first, in plain language.
- A source on every fact, so his team can check it.

## Pain points (ranked)

| # | Pain | Evidence | What it means for the product |
|---|---|---|---|
| 1 | Nearly missed a deadline because it was buried | Feedback: "I nearly missed the question deadline last time because it was halfway down." | Every dated deadline at the very top, with time zone. Overdue items can't hide. |
| 2 | Briefs are too long to read between calls | Feedback: "Keep it to one page. I read these on my phone." | Phone-first, one page, ruthless cuts. |
| 3 | Wrong priority labels destroy trust | Feedback: Salesforce called "must-have" when the RFP said "Preferred". | Use the buyer's own labels, copied, never reworded. |
| 4 | Full requirement lists bury the knock-outs | Feedback: "Just the true must-haves and anything that could knock us out." | Show knock-outs only; the full list is one tap away. |
| 5 | Unusual commercial terms found late | Feedback: payment terms, free trials, who pays for training. | Flag them up front and route to Deal Desk / Legal. |
| 6 | Doesn't know who the buying groups are | Feedback: "That shapes my whole strategy." | A buying-groups section with what each group wants. |
| 7 | Information spread across many files | Persona: hundreds of questions across several Word and Excel files. | Read the whole package, including addenda, and cite file + section or tab + row. |
| 8 | Juggling about 12 deals at once | Persona: book of business. | A cross-deal view: all deadlines in one list, which deal needs him today, win / no-win per deal. (v2: Deal dashboard) |
| 9 | Has to repeat the same corrections on every brief | Feedback: "Same goes for the next one." | The brief learns his preferences and applies them to every future brief. (v2: Self improving) |

## Design rules that follow

- Deadlines first, always with the time as written plus his zone (ET) and the client's zone.
- Never relabel the buyer's priorities.
- Every fact carries its source; an unchecked fact is marked unverified, never shown as fact.
- An "overdue" deadline can be wrong when the package disagrees with itself (e.g. 2026 vs 2025). Show the overdue state and say the documents disagree; never shout "overdue" alone.
- Missing capability data is not a no-bid. Say "not assessed"; never show "0 of N met" for a deal we simply have no data on.
- Across many deals, group by day of the week and lead with his own time; a flat list of 100 dates is the same burying as pain 1. Loud colour is allowed for one block only (what he can still lose today).
- If he'd regret not knowing it next week, it goes above the fold. Otherwise it goes behind a tap.

## Change log

- 2026-12-15: Created from the persona and feedback docs. Added pains 8 (many deals) and 9 (repeating corrections) as the v2 focus.
- 2026-12-15 (dashboard design): learned two design rules from building the cross-deal view: a date conflict can make an overdue flag false, and absent data must not read as a loss when deals are compared side by side. Added to Design rules. Source: dashboard build, Acme intent-to-bid (2026 vs 2025) and Globex knock-outs missing from the sample capability file.
- 2026-12-15 (dashboard v2 UI): design inferences, not yet validated with Daniel: he plans by weekday and own-zone clock time (so rows lead with "Mon Nov 30 · 1:00 PM ET", client zone second); at 12 deals he needs one line per deal, not a card (scoreboard rows, tap to expand, only urgent ones open); and a deal filter on the deadline list. Validate by watching him use it on a phone.
- 2026-12-15 (v2.3 one-page brief): the Brief tab is now one page on a 375px phone (Acme: about 14 screens down to about 2 for the brief itself; 3.2 with the chat below). Order maps to the pains: next deadline with his zone first and the client's second (pain 1); a one-line go/no-go with the knock-out count, "Not assessed" when we have no capability data (pains 4, 3); the top 3 watch-outs, conflicts first; the next action with its Done tick and Draft email; buyer and why-now in one line (what he'd regret not knowing). Everything else is behind a tap (native details/summary, keyboard and screen-reader friendly): all watch-outs, knock-outs, scoring, the full deadline table, questions for the team, contacts, deal plan (with the move buttons), goals and volumes, and "Learned from you" (with Undo). Full requirement list, commercial terms, timeline and sources stay in their tabs (pains 2, 4, 5). Every fact keeps its source chip. Tap targets are 44px and contrast is 4.5:1 or better. Design inference, not yet validated with Daniel: the top 3 watch-outs are the server's order (conflicts first), not ranked by him. Source: v2.3 build.
- 2026-12-16 (v2.4 users): the app now has three account executives, and what the brief learns from one (contacts, order, wording, time zones, chat chips, feedback) is never shown to the others. Daniel keeps all existing data; a new AE starts at "No deals yet". Design inference, not validated with Daniel: a demo sign-in picker is enough to show the isolation; real accounts are a later question. Source: v2.4 build.
- 2026-12-16 (v2.5 UI, in progress): an approved chat change already reached the brief, but he could not see it. It landed in a closed section (deal plan, questions) or, on a phone, a screen away from the chat, and nothing marked it. Now the brief opens, scrolls to and rings what changed, and a phone bar leads back to the chat. Design inference, not validated with Daniel: one ring that fades is enough, and he does not want a list of what changed. Source: v2.5 build, live chat run on Acme.
- 2026-12-16 (v2.5 UI cleanup): every screen now uses one shadcn design system; the four old stylesheets are gone. The dashboard ("Your deals") is the phone-first screen: at 375px it has no sideways scroll, the Done tick, deal filter, deal rows and buttons are 44px tap areas, and the "needs you now" block is still the only loud colour (pain 1, pain 8). The source viewer is a full-screen dialog on a phone and a centred panel on a laptop, with the four verdict buttons as a 2x2 grid of 44px buttons. The brief stays a desktop page (not re-designed for phones). Learned while checking: the chat's "show in brief" and an approved change both opened and rang the right spot in the brief; a wording change saved "this brief only" when "Remember for every brief" was unticked, as intended. Design inference, not yet validated with Daniel. Source: v2.5 build.
- 2026-12-16 (v2.5, profile): the preferences moved out from under the chat into "Your profile", a sheet opened from his avatar in the top bar on every screen (name, title, Switch user, what the brief learned from him, each with Undo). Reason: under the chat they pushed the chat's own space down and were only reachable on a brief. Design inference, not yet validated with Daniel.
- 2026-12-16 (v2.5 brief redesign): the user's 20/80 call. The brief is phone-first again: at a glance Daniel gets "Your top 3" things to do, built from the brief's own facts in regret order (his next deadline with Done, any date the documents disagree on, a knock-out to check, Deal Desk terms, unassigned questions). Below it, on scroll, the 20% that drives his decisions: should we bid, who wants what at the buyer, unusual terms (3 per team, the rest one tap away) and who he may contact. Everything else (all deadlines and watch-outs, knock-outs, scoring, team questions, deal plan, requirements, timeline, sources) sits in one "Full brief" section or one chat question away. Source: Impeccable review (22/40 dashboard, brief "about 20 blocks") and the user's 20/80 spec. Design inference, not validated with Daniel: the regret order of the top 3, and that three is the right number.
- 2026-12-16 (task check): the assignment requires the 5-minute brief to show what the RFP is about, key dates, evaluation criteria, must-haves and anything unusual. The top-3 redesign had moved key dates and scoring behind "Full brief". Now on the page under the top 3: Key dates (every upcoming dated deadline, his zone first, addendum moves shown), the must-haves under "Should we bid?" (open ones in full, met ones one tap away), and "How the buyer scores" (weight, criterion, where assessed). Source: Build Day task text, Daniel's feedback ("every date with a deadline at the very top").
- 2026-12-16 (brief rethink, "at a glance"): the user's verdict on the top-3 brief was "way too much text", so the page was rebuilt around one rule: draw it, don't list it. First screen: who the buyer is and why now in two lines; one black band with every upcoming date (days left as the biggest thing on the page, his time first, the client's second, "Documents disagree" on the date itself when the package gives two); six tiles (must-haves as pips that read "4 of 5 met" or "Not assessed", scoring as a weight bar, the top watch-outs, unusual terms as counts with Copy for Deal Desk and Legal, who wants what, team questions); and one red line for the only person he may contact. All five things the task asks for are on that screen at 1280x800. Every other section (all dates with Done ticks, requirements, scoring, watch-outs, deal plan with the move buttons, questions, about and sources, Learned from you) is one click away in a row of tabs and opens in place; nothing is stacked below. The chat is a blue panel from the top bar to the bottom of the window; on a phone it is a full screen behind a fixed Ask button, and it steps aside when it points at something in the brief. Checked live on Acme at 1280 and 375: a question about the 99.9% availability label opened Must-haves and rang TS-5; an approved deal-plan change reordered the plan and rang it. Design inferences, not validated with Daniel: days left is the number he wants biggest; three later dates are enough on the first screen; a must-have ID as a coloured pip is readable without its text (its source opens on tap); blue is the right colour for the chat. Source: user feedback on the v2.5 brief, Impeccable (code-led; the layout roll was skipped because it waits on a telemetry answer only the owner can give).
- 2026-12-16 (brief colours): the user rejected the black dates band and the blue chat panel ("I'm only referring to the colors, not the content or functionality"). Both are now white surfaces in the app's neutral palette, and the buyer's name carries a monogram as its logo (the package has no logo file). Layout and features unchanged. Source: user feedback on the redesign.
- 2026-12-16 (brief, plain words): the user could not tell what "Must-haves", "Watch-outs", "How they score" and "Unusual terms" meant, and lost the buyer's name every time a section opened. Tiles and tabs now use plain titles ("Can we bid?", "How they pick a winner", "Things to watch", "Contract terms to flag", "Who is buying") with one line under each saying what it is, and the unmet must-have shows its requirement text, not only its ID. On a laptop the buyer's name and the section row stay pinned while a section scrolls; on a phone opening a section returns to the top. Design inference, not validated with Daniel: an account executive would know the old labels, but a first-time reader does not, and the one-line hints cost little. Source: user feedback by voice.
- 2026-12-16 (brief, user's 11 notes on the live page): the dates block is tinted by how soon the next date is (red within a week, amber within three) and each later date carries a countdown pill by the same rule; the description sits under the buyer's name beside the logo; the selected tab is dark; tiles are two across and show more (all six scoring criteria, three watch items, three terms, what each buying group wants); Done, Draft email and the Copy buttons left the glance for their sections (Dates, Terms and buyers); the contact rule is the page's one solid red alert; the chat is called Assistant, its + adds files to the RFP package (the brief is then re-read), and it is told not to add a closing message after an approved change. Design inference, not validated with Daniel: a week and three weeks are the right urgency cut-offs. Source: user's annotated review.
- 2026-12-16 (one design system): the user asked for a single proper design system. The app's colours, radius and type now come from one generated set (Foundry, from primary #2563EB), written down in DESIGN.md with what each colour means, and applied to every screen through the shared tokens. The brief uses the same deal logo tile as the dashboard. Source: user request.
- 2026-12-16 (v2.5 profile): the owner found the profile and its preferences too wordy. The profile sheet and the brief's Learned card are now one list, grouped Routing / Wording / Layout / Time zones, one short line per rule ("Security → Priya Nair") with scope, carried-over marker and what it replaced on a small muted line, and Undo as an icon. The sheet no longer repeats the default routing and time zones in use. Design inference, not validated with Daniel. Source: owner's voice note.
- 2026-12-16 (v2 feedback loop): his repeating corrections (pain 9) now reach the next read. What he marks Wrong value, Wrong place or Missing in the source viewer becomes up to 15 short lessons added to how the next package is read, and the read says "Applied N lessons from your past corrections" with the list under Learned from you. Only his own corrections are used. Design inference, not validated with Daniel: a lesson applies to his next package whatever the buyer, and 15 is enough. Source: v2/feedback build.
