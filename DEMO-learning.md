# Demo: the brief gets better the more Daniel uses it

Start from a clean slate so the "was" values show: open `#/p/1` and press Undo on every row in **Learned from you**. (Or restore `data/app.db` from a backup with the server stopped.) The amber **Demo date** banner is the `as_of` demo clock, not a lesson. Press **Use today** or leave it.

1. **Open Acme (`#/p/1`).** Security questions go to "Person B", the deal plan runs Buying groups → Terms → Team, there is no "Learned from you" card, and the terms say "Acme may terminate for convenience". "Day one: a generic brief."
2. **Teach it once, in chat.** Type: *Route all security questions to Priya Nair, put Team first then Deal Desk terms then buying groups, and say cancel, not terminate.* Three cards appear one after another; leave **Remember for every brief** ticked and press **Approve** on each. At once: Security → Priya Nair, the blocks reorder, and the terms now read "Acme may cancel for convenience". The quoted RFP text beside it still says "terminate", word for word.
3. **Show the note.** **Learned from you** lists each rule, what it replaced ("was Person B"), when, and Undo.
4. **Open Globex (`#/p/3`), a deal he never touched.** The same card now says "Carried over from Acme Co": Security already goes to Priya Nair, Team tasks come first, "cancel for convenience" is already used. The client time column shows Central (read from the RFP), not India.
5. **He teaches by tapping, not typing.** On Globex, two questions say **Unassigned**. Type a name in the box and press **Assign**: the chip becomes that person and the card gains "Product questions go to … (was Unassigned)". Use the ↑ / ↓ buttons on any Deal plan block to reorder it. Press Undo on a row and it reverts. Facts, dates and the buyer's labels (Mandatory, High) are locked; a preference can never change what the RFP says.

Notes
- A wording rule shaped like "Say Y, not X", "Use Y instead of X" or "X -> Y" applies at once, to model-written prose only (never quotes, requirement text, labels, dates or the buyer's name). Other free-text rules apply on **Run again**, which costs a model call.
- A client time zone said in chat saves for that brief only by default; the buyer's own zone from the RFP is used when none is saved.
- Saying the same thing again replaces the old rule, so Undo never brings back a stale value.

## Demo: the second, implicit learning loop (starter chips)

Two loops, side by side:
- **Explicit (told):** he says it, a card asks, he presses **Approve**, it shows in "Learned from you" and has **Undo**. Changes the brief.
- **Implicit (observed):** nothing is asked. His chat messages are stored (peer = Daniel, session = the proposal), a deriver turns each into an observation (normalised question, count, last seen) in `chat_obs`, and a query step ranks by frequency, then the current proposal, then recency. Silent, only affects suggestions, clearable with **Clear history**. No service or package; the deriver is one plain function that a model-based one could replace later.

This is the implicit kind of learning. It only reorders the three starter chips in the chat; it never touches the brief, preferences, facts, dates or the buyer's labels (those stay behind **Approve**).

1. Open a brief whose chat is empty (a thread with messages hides the chips, so use one you haven't chatted on, e.g. `#/p/3`). The chips are the defaults. No hint is shown yet.
2. On another brief, ask the same question two or three times (e.g. *What are the payment terms?*) and one other question once or twice. Each message Daniel sends is stored locally in `chat_log` (text, proposal, time; 200 characters max; very short or tool-like text is skipped).
3. Return to the empty chat (reload `#/p/3`). The chips are now his own most-asked questions, padded with the defaults up to three. A line says "Starter chips: based on what you ask most".
4. Press **Clear history**: the chips go back to the defaults.

Notes: counting is by lowercase text with punctuation ignored; ties go to the most recent. `GET/POST/DELETE /api/chat-suggestions`. No model call.
