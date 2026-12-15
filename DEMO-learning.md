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
