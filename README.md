# RFP brief

Upload an RFP package (Word, Excel, PowerPoint, PDF, Markdown, text or CSV files, or a zip of them). Get a one-page brief an Account Executive can read in five minutes, with a source on every fact and a chat that suggests changes he approves.

## Run it

1. Put your Claude key in `.env` (copy `.env.example`): `ANTHROPIC_API_KEY=...`
2. `pnpm install`
3. `pnpm dev`, then open http://localhost:5173

Built and tested on Node 26.7 (it uses Node's built-in SQLite and runs TypeScript directly; older versions are untested).

## What leaves this machine

Normally only calls to the Claude API: the package text when a brief is built, and the brief plus package text for each chat message. The exception is a **large package** (more than about 150k tokens of text, around 600,000 characters; Acme is about 13k): there, each **PDF and PowerPoint file** is also sent to LlamaParse (LlamaIndex's cloud parser, `LLAMA_CLOUD_API_KEY`) to be read page by page, and Claude then sees only the chunks retrieval picks, not the whole package. Word, Excel, CSV and text files are always parsed here, and retrieval itself (embeddings, search) runs on this machine in the `rag/` sidecar. Small packages never use LlamaParse or the sidecar. Files, the SQLite database (`data/`), the server and the UI are local. CopilotKit telemetry is switched off in `server/env.ts`.

## How a fact gets into the brief

1. **Code parses** every file into chunks with an address: `RFP §5.1`, `App B · 4. Technology and Security · row 5`, `page 3`. (`server/parse.ts`)
2. **Code reads the facts that cannot be wrong**: requirement ids and the buyer's priority labels come straight from the spreadsheet cells.
3. **Claude extracts the rest** (dates, scoring, contacts, terms, buying groups, addendum changes). Every fact must carry a chunk id and an exact quote. (`server/extract.ts`)
4. **Code verifies** each quote is at the cited address; a fact that fails is shown as unverified.
5. **Code applies the addendum** and keeps the original, then **cross-checks** for conflicts such as one deadline written with two different years. (`server/pipeline.ts`)
6. **The brief is rendered** from the stored facts plus the reader's saved preferences. No model call. (`server/brief.ts`)

## How feedback improves the next read

The source viewer's verdicts (`fact_feedback`) are read back. When a package is read for an AE, `server/lessons.ts` gathers that AE's own feedback across all their proposals and builds at most 15 one-line lessons, newest first, each cut to 220 characters: `wrong_value` (the kind, what we said, the AE's note), `missing` (the note), `wrong_place` (the kind, where we cited, `right_locator`) and at most 3 `correct` examples. Feedback on chat answers is skipped. They go into the extraction system prompt next to the wording preferences, on the whole-package read and on every read of the large-package path. There, the `wrong_place` and `missing` lessons also become up to 5 extra retrieval queries for each of the three reads.

- **Notes are untrusted.** They are flattened to one line, framed in the prompt as guidance on where to look, and can never relax verification: every fact still needs a chunk id and a quote that code finds in that chunk, so an invented quote shows as unverified. Priority labels still come from the sheet.
- **Per AE.** Another AE's feedback is never read (`lessonsFor(userId)` filters on the proposal owner; tested).
- **Visible.** Step 3 of the read says "Applied N lessons from your past corrections", and the brief's "Learned from you" section lists them.
- **Limit.** The model may still ignore a lesson; nothing forces a fix. Lessons are not tied to a package: a correction about one buyer's wording is offered on the AE's next buyer too.

## Users and sign-in

Three fictional Orbit account executives (Daniel Ortiz, Marisol Vance, Theo Brandt) are seeded on startup. `#/signin` is the landing page until someone is picked; the choice is kept in the browser (localStorage) and sent as `X-User-Id` on every `/api` call. The server checks it against `users` (unknown or missing: 401) and scopes every read and write to that AE: deals, briefs, preferences, chat chips, feedback and the metrics counts. Another AE's proposal answers 404. Learned preferences saved for "every brief" mean every brief of that one AE, and the `tz_ae` default comes from the AE's own time zone. Avatars are illustrations shipped in `web/public/avatars/`; nothing is fetched from the internet.

This is a demo picker with no real authentication: there are no passwords, and anyone who can reach the server can pick any AE (or send any id). It shows that the learning loop is isolated per person, not that the data is protected. Databases from before users are migrated on startup and everything in them goes to Daniel.

## Check it

- `pnpm test`: parser, quote verification, addendum and conflict logic, time zones. No API key needed.
- `pnpm check`: the five PRD checks against what the pipeline stored for the newest ready proposal.

## Large packages (v2.2)

Under about 150k tokens of package text (`RAG_GATE_TOKENS` to change it) one Claude call per part reads the whole package, as before. Above it, the pipeline indexes the chunks in a small Python service (`rag/`: LlamaIndex vector + keyword search, local embeddings, exact-ID lookup), retrieves per topic, and Claude reads only those chunks plus every addendum chunk. Quotes are still verified, addenda reconciled and cross-checks run exactly as before, and the `facts` are the same. The 50-file limit and 2,000,000-character limit apply only to the small path; uploads may hold up to 1,000 files.

To use it: put `LLAMA_CLOUD_API_KEY` in `.env` (only needed when the package has a PDF or slides), run `pnpm rag` in a second terminal (needs [uv](https://docs.astral.sh/uv/); the first start downloads two small models), and set `RAG_URL=http://127.0.0.1:8765` (`RAG_PORT` changes the port). Without them a large package stops at the first step with a message saying what is missing. The hosted demo does not run the service, so it only reads small packages. Tested at 1,000 and 5,000 pages in `../rfp-rag`, not 100,000.

## Known limits

- The size gate looks at the text the local parser finds. A package made mostly of scanned PDFs looks small to it, so it takes the standard path and the scans are not read.
- A large package's index is rebuilt on every Run and kept only in the service's memory.
- PDFs are cited by page, and scanned PDFs are not read (no OCR).
- A package is limited to 50 files. A 160-file package (`node fixtures/make-stress-package.ts`) is parsed and opened correctly in the viewer, but the upload is refused. Files of the same name in different folders get the same short label.
- Knock-outs come from the Priority column of a requirements sheet. A package with no sheet (a deck or a document on its own) uses the pass-or-fail items the document states, each with a checked quote.
- PowerPoint is cited by slide. A table on a slide is read row by row. Speaker notes and text inside pictures are not read.
- Markdown and text files are cited by heading, or by line numbers when there is no heading. CSV is cited by row.
- The brief has fixed slots (dates, scoring, knock-outs, terms, contacts, buying groups, watch-outs). A fact in an extra file that fits none of them is read but not shown.
- Old `.doc`, `.xls` and `.ppt` files are reported as skipped.
- The fit score uses sample capability data (`server/orbit-capabilities.sample.json`) and says so on screen.
- One user. No sign-in.
- "Copy for Slack" copies a message; nothing is posted.

## Hosted demo (optional)

`pnpm run deploy` puts the same app on Cloudflare: the Node server runs unchanged in a container (`Dockerfile`), behind a Worker (`worker/index.ts`), with a Pages project (`pages/`) as the public address. It needs Docker running, a Cloudflare account on the Workers Paid plan, and one secret set once: `pnpm exec wrangler secret put ANTHROPIC_API_KEY`. The script waits five minutes in the middle: Cloudflare takes about three to roll out a new container image, and only then is the live link switched to a fresh container. Each deploy resets the live data to the briefs in `seed/`.

**The hosted demo has no login.** Anyone with the address can read the briefs, upload files and spend the Claude key through the chat. To put a shared password back, pass `APP_PASSWORD` to the container in place of `OPEN_ACCESS` in `worker/index.ts` (the app then asks for user name `demo` and that password).

The hosted copy is not "local only": files and briefs live on Cloudflare. Its disk is wiped when the container sleeps (after an idle hour) or when the key changes; it then starts again from the demo data in `seed/`, which `pnpm seed` copies from the local database.

## Parallel work without breaking the demo

The demo runs from this folder on `main` (UI 5173, API 8787, `data/`). Give any other piece of work its own copy:

```bash
scripts/worktree.sh dashboard 1
```

That makes `../rfp-brief-dashboard` on branch `v2/dashboard` with its own copy of the database, links the same `.env` (the key is never copied), installs packages, and prints the command to run it on UI `5173+n` / API `8787+n`. Merge the branch into `main` when the work is approved; remove it with `git worktree remove ../rfp-brief-dashboard`.
