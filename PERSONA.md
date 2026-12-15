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
