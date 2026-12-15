# RFP brief: build plan

Sources: PRD "RFP brief MVP PRD", design canvas "RFP brief web design" (artboards `Main` and `Upload`), the Acme Co package, Daniel's persona and feedback. Written 2026-12-14.

## Decisions

| Question | Decision | Why |
|---|---|---|
| RAG pipeline? | No | The whole Acme package is about 49 KB of text (roughly 13k tokens). It fits in one Sonnet call. Retrieval adds one new way to fail: missing the chunk that matters, such as the addendum. |
| LlamaIndex / LlamaParse? | No | The hosted parser sends files to another cloud, which breaks "local only". The library adds nothing we need at this size. |
| How facts stay accurate | Parse in code, cite by locator, verify in code | See "Accuracy design" below. |
| Claude Citations API? | No | It cannot be combined with structured output (the API returns a 400), and it cites character offsets, not "tab and row". |
| Model | `claude-sonnet-5-5` | You asked for Sonnet. |
| Database | SQLite through Node's built-in `node:sqlite` | No dependency. Verify on Node 26.7 in step 0; fall back to `better-sqlite3`. |
| CopilotKit install | Install the three npm packages directly (recommended) | The onboarding wizard wants a CopilotKit cloud sign-in and its own scaffold. `@copilotkit/runtime` 1.92.1 already ships Hono. |

## What is not local

- **Claude API calls.** The RFP text and chat messages go to Anthropic. Everything else (files, database, server, UI) stays on this Mac.
- **v2.2, large packages only** (over about 150k tokens of text): PDF and PowerPoint files go to LlamaParse (LlamaIndex's hosted parser) for reading. Word, Excel, CSV and text stay local, and so do the index and retrieval (the Python service in `rag/`). Packages under the gate never leave this Mac except as Claude calls. This reverses the "LlamaIndex / LlamaParse? No" and "RAG pipeline? No" decisions above for that one case.
- **Fonts.** The design loads Inter from Google Fonts. The build bundles Inter or uses the system font.
- CopilotKit cloud, its licence key and its hosted services are not used.

## Stack

- One repo: `web/` (Vite + React + TypeScript) and `server/` (Hono on `@hono/node-server`).
- Parsing: `mammoth` (Word), `exceljs` (Excel), `unpdf` (PDF text by page), `fflate` (zip).
- Claude: `@anthropic-ai/sdk` for the pipeline; CopilotKit runtime for chat.
- Validation: `zod` for upload input and model output.
- Key: you put `ANTHROPIC_API_KEY` in `server/.env` yourself. Never paste it in chat: the chat is part of the submission.

## Accuracy design (replaces RAG)

1. **Parse into chunks with a locator.** Word: one chunk per numbered section and one per table row (`RFP §5.1 · row 5`). Excel: one chunk per row, addressed by tab name and real sheet row (`App B · 4. Technology and Security · row 5`). PDF: one chunk per page. Tabs are named, never counted.
2. **Zero-error facts come from code, not the model.**
   - Mandatory list and priority labels: filter the Priority column. Labels are copied, never reworded.
   - Requirement IDs, commercial terms (CT rows), SLA rows: read straight from the cells.
3. **The model extracts the rest** (dates, scoring weights, buying groups, contacts, summary, which terms are unusual, addendum changes) as structured output. Every fact carries a locator ID and a verbatim quote.
4. **Code verifies every fact.** The quote must appear in the chunk at that locator. A fact that fails is shown as "unverified", never silently dropped or shown as fact.
5. **Addendum is an explicit reconcile step.** The model returns overrides (milestone, old value, new value; withdrawn requirement IDs). Code applies them and keeps both sources, so the brief can say "moved from Dec 4".
6. **Cross-check in code.** Same milestone with two dates (the 2025 vs 2026 intent-to-bid year), weights that do not sum to 100, withdrawn IDs that do not exist.

## Data model (SQLite)

`proposals`, `files`, `chunks` (locator, text), `facts` (type, value JSON, chunk id, quote, verified, superseded_by), `preferences` (contact map, wording, section order), `suggestions` (pending, approved, undone), `tasks` (done ticks).

## Screens (from the design)

- **Proposals + upload** (`Upload` artboard): proposal list, drop zone, name from the RFP cover, files found, six-step pipeline with live status, Open brief.
- **Brief + chat** (`Main` artboard): next-deadline bar, why-now chips, tabs (Brief, Requirements, Commercial, Timeline, Sources), the three brief sections, chat on the right (below on phones), preferences panel.

Changes from the design, on purpose:
- File and tab counts are computed (the design says App B has 7 tabs; it has 8).
- "As of" date is a setting. Today is past the closing date, so the demo runs as of Nov 26, 2026.
- Time zones are two settings (decided 2026-12-14, replacing the design's Pacific): Daniel = Eastern (`America/New_York`, EST in winter), client = India (`Asia/Kolkata`, IST). Each deadline shows the time exactly as the RFP wrote it, with its source, plus both zones. The RFP writes its deadlines in ET, so Daniel's column equals the written time and the IST column is a conversion (Dec 11, 5:00 PM ET = Dec 12, 3:30 AM IST). Countdowns use the written instant, never the converted date.
- Fit score reads a seeded `orbit-capabilities.sample.json`, labelled "Sample Orbit data"; unconfirmed items show Check, never Met.
- Ask on Slack and Send to Deal Desk copy a drafted message (no Slack app). Email Jordan and Draft acknowledgement open a `mailto:` draft.

## Build order

0. **No separate spike.** Read from `@copilotkit/runtime` 1.92.1 source: Hono is its native server (`createCopilotEndpoint` from `@copilotkit/runtime/v2/hono`), and its `BuiltInAgent` (`model: "anthropic/claude-sonnet-5-5"`, key from `ANTHROPIC_API_KEY`) sends tool choice, temperature and provider options only when we set them, so we leave them unset. Not yet proven by a live call: the first chat request in step 5 is that proof. Fallback if it fails: `BuiltInAgent` accepts a custom model factory, so swap the model object, not the backend. Confirm `node:sqlite` and Word section numbers during step 1.
1. **Upload and parse.** Zip, Word, Excel, PDF into chunks. Skip `__MACOSX` and hidden files, block path traversal, cap sizes. Proposals page.
2. **Extract, reconcile, cross-check.** Facts table filled for Acme. Pipeline status shown step by step.
3. **Checks.** The PRD's five checks as a script (`pnpm check`) run against pipeline output, plus a quote-verification rate. The PRD's "Pass" results were against design data, so they are re-run here.
4. **Brief page.** Rendered only from the facts table, a source on every line, mobile layout.
5. **Chat.** Brief as shared state; answers as cards with sources; a change request becomes a suggestion with Approve, Undo and Remember for every brief.
6. **Learning loop.** Approved preferences are applied when the next package is processed. Demo: re-upload Acme as a second proposal and show the saved order and contact map. A later addendum upload updates the existing brief.

## Left out

Sign-in and multiple users (one seeded AE), real Slack and Salesforce, scanned-PDF OCR, old `.doc` and `.xls` files, vector database, live Orbit capability data.

## Open questions (from the PRD)

- Whether a new addendum re-sends the brief or only updates it (plan: updates only).
