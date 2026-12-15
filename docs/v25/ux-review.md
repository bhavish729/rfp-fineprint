# Design critique: the brief screen (v2.5, desktop)

Written 2026-12-16 from `web/Brief.tsx`, `web/Chat.tsx` and the screenshots in this folder. The brief is treated as a desktop page with the chat beside it (the user's call). The persona is `PERSONA.md`.

## Overall impression

Every fact is right and sourced, but the screen answers every question at once. On first load the left column has about 20 separate blocks: a demo-date banner, the deadline bar, 5 tabs, go/no-go, 3 long watch-outs, the do-next card, the buyer heading, and 9 folds with counts. The right column has a chat that starts as an empty box, a row of chips and a preferences card. The chat is the part that could cut this down, yet today it only repeats what the page already shows.

The biggest opportunity: keep a short page with the five things Daniel needs first, and let everything else open in the chat column on demand. Those parts should render from the same stored data through the same components, never as text the model writes.

## Usability

| Finding | Severity | Recommendation |
|---|---|---|
| **Three ways to reach the same content.** The tabs, the 9 folds and the chat overlap. Commercial (tab) and the terms block in Deal plan (fold) are the same data. Timeline (tab) and All deadlines (fold) overlap. Requirements (tab) and Knock-outs (fold) overlap. Daniel has to learn three navigation models. | 🔴 Critical | Drop the tabs and the folds. Replace them with one row of section chips that open in the chat column. |
| **The chat has no clear job.** It opens blank. Its answers repeat facts already on the page, so asking doesn't save him a scan. | 🔴 Critical | Make the chat column where the detail lives. A section chip, or a typed question, renders that section as a card there. |
| **Fold counts are totals, not signals.** "Questions for our team 5" doesn't say that 2 are unassigned. "Knock-outs 5" doesn't say that 1 needs checking. He has to open every fold to find the work. | 🟡 Moderate | Each chip carries the action count: "Knock-outs · 1 to check", "Questions · 2 unassigned", "Terms · 8 for Deal Desk". |
| **Watch-outs are whole sentences.** The conflict line runs to four lines with two full date strings, which pushes Do-next below the fold on a laptop. | 🟡 Moderate | Show one headline line per watch-out ("Intent-to-bid date: 2026 vs 2025"); the full sentence and sources open on tap. |
| **The demo-date banner is the first thing on the page.** It is a setting, not news. | 🟢 Minor | Make it a small badge inside the deadline bar ("counted from Nov 26"). |
| **"Brief info" hides the files-read and quotes-verified counts.** Those are the trust signals, and few will open the popover. | 🟢 Minor | One quiet line under the deadline bar: "11 files read · 42 of 42 quotes verified". |

## Visual hierarchy

- **What draws the eye first:** the black deadline bar. That's correct (pain 1).
- **Reading flow:** deadline → tabs → go/no-go → watch-outs → do-next → **buyer heading**. The buyer heading is the largest type on the page and sits fifth, below the action items. The biggest text marks the least urgent fact.
- **Emphasis:** four blocks compete for "loud": the black bar, the orange urgent badge, the amber-bordered go/no-go, and the amber-bordered do-next. The persona allows loud colour for one block only.
- **Fix:** the buyer and what they're buying become a one-line page title (small, at the top). Only the deadline bar stays loud. Go/no-go and do-next use the neutral card with a coloured badge, not a coloured border.

## Consistency

| Element | Issue | Recommendation |
|---|---|---|
| Source links | Every line has a grey dotted-underline source, so the page carries about 60 of them. They are needed (pain 7) but add noise. | Keep them on the detail cards. On the five summary blocks, show one source per block. |
| Badges | Grey count badges, amber "Check", amber "Sample Orbit data" and violet "your preference" sit side by side. "Sample Orbit data" reads like a warning. | Keep amber for "needs you". Make "Sample data" an outline badge. |
| Cards vs bare sections | Watch-outs and the buyer line are bare; their neighbours are cards. | Use one block shape for the five summary items. |

## Accessibility

- **Colour contrast:** passes. Every token pair is 4.5:1 or better (checked when the tokens were set).
- **Touch targets:** 44px everywhere, including source links.
- **Text readability:** body text is 14px. Watch-out sentences run to about 90 characters per line in the wide left column; capping it at about 70ch would help.
- **Gap for the new design:** chat-rendered sections need the same live announcement the highlight already uses, and keyboard focus should move into the opened card.

## What works well

- The deadline bar does its job: both zones, days left, source. Daniel's top pain is solved above the fold.
- Go/no-go says "Not assessed" instead of "0 of 5", which keeps trust (design rule).
- The highlight after a change answers "what did that do?" without any copy.
- One design system now: the same cards, badges and 44px buttons on both columns.

## Priority recommendations

1. **The brief keeps five answers. The details move into the chat column as rendered sections.** The page shows next deadline, go/no-go, top 3 watch-outs (one line each), do-next with its Done tick, and buyer/why-now. Under them is one row of section chips with action counts: Knock-outs, Questions, Deadlines, Terms, Buying groups, Contacts, Scoring, Requirements, Timeline, Sources. A tap renders that section in the chat column as a card, built from the components that exist today (`blocks.terms`, the deadlines table, and so on). This needs no model call, so it's instant and works even when the AI is down. A typed question ("what does Legal need from us?") calls a frontend tool, `show_section({ section, filter })`, which renders the same card filtered (the terms with owner = Legal). The model only picks the section and the filter; every fact, label and source comes from the stored brief. Facts and the buyer's priority labels stay untouchable (pain 3). This is CopilotKit's generative UI used the intended way: the tool's `render` returns a React component.
2. **Counts become signals.** Each chip and card header shows what needs him ("1 to check", "2 unassigned"), not totals. That tells him which chip to tap without opening anything (pains 4 and 5).
3. **One loud block, one title.** The buyer line becomes the page title. The demo date moves into the deadline bar, and amber borders become badges. Expected result on a 1280×800 laptop: the five answers and the chip row fit without scrolling. Today, do-next starts at about 600px and the folds start below the fold.

## Not decided, for the user

- Should the full sections still be reachable without the chat? (Recommended yes: the chips render them directly, with no model call.)
- Does Daniel want a "print / share the whole brief" view for his manager? The current long page is closer to that. It could stay as a printable page behind a "Full brief" link.
- This is a design inference, not validated with Daniel: that five answers plus chips is what he scans between calls. Test it by watching him find the unassigned question and the Legal terms.
