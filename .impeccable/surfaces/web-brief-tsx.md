---
version: 1
slug: "web-brief-tsx"
primary_target: "web/Brief.tsx"
related_targets: ["web/Chat.tsx"]
---

# Surface brief: the RFP brief page (`#/p/:id`)

Scope: `web/Brief.tsx`, `web/Chat.tsx`. Mode: Operate. Audience and job: see PRODUCT.md and PERSONA.md.
Constraints: the shared shadcn tokens stay as they are (the dashboard uses them); only chat-scoped tokens are added.
Open decision: the layout roll was not run (it waits on a telemetry answer only the owner can give), so the structure below was derived from the owner's 20/80 spec.

## Direction contract

- **THESIS:** The deal on one screen. Refuses the stacked report: nothing is listed that can be drawn.
- **OWN-WORLD:** The existing neutral shadcn world. One white band carries every date. Six white tiles carry one drawn answer each (pips, a weight bar, a count). The chat is a white panel, full height. (The owner rejected the first build's black band and blue chat on 2026-12-16: colours only.)
- **STORY:** Daniel sees what is due and when, whether a must-have blocks the bid, how he is scored, what is unusual, who wants what and whom he may contact. One tap opens any of it in full. Anything else he asks on the right.
- **FIRST VIEWPORT:** 1280x800: buyer line, the section row, the dates band and the first three tiles (must-haves, scoring, watch-outs) without scrolling; the other three tiles and the contact rule start at the fold; chat fills the right edge top to bottom. 375: buyer line, dates band, first tiles; a fixed Ask button.
- **FORM:** Glance plus one open section at a time, in place (no modal). seed: none (unavailable: the roll never ran; it waits on the owner's telemetry answer)
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
