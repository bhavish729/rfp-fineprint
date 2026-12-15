# RFP brief

Upload an RFP package (Word, Excel, PowerPoint, PDF, Markdown, text or CSV files, or a zip of them). Get a one-page brief an Account Executive can read in five minutes, with a source on every fact and a chat that suggests changes he approves.

## Run it

1. Put your Claude key in `.env` (copy `.env.example`): `ANTHROPIC_API_KEY=...`
2. `pnpm install`
3. `pnpm dev`, then open http://localhost:5173

Built and tested on Node 26.7 (it uses Node's built-in SQLite and runs TypeScript directly; older versions are untested).

## What leaves this machine

Only calls to the Claude API: the package text when a brief is built, and the brief plus package text for each chat message. Files, the SQLite database (`data/`), the server and the UI are local. CopilotKit telemetry is switched off in `server/env.ts`.

## How a fact gets into the brief

1. **Code parses** every file into chunks with an address: `RFP §5.1`, `App B · 4. Technology and Security · row 5`, `page 3`. (`server/parse.ts`)
2. **Code reads the facts that cannot be wrong**: requirement ids and the buyer's priority labels come straight from the spreadsheet cells.
3. **Claude extracts the rest** (dates, scoring, contacts, terms, buying groups, addendum changes). Every fact must carry a chunk id and an exact quote. (`server/extract.ts`)
4. **Code verifies** each quote is at the cited address; a fact that fails is shown as unverified.
5. **Code applies the addendum** and keeps the original, then **cross-checks** for conflicts such as one deadline written with two different years. (`server/pipeline.ts`)
6. **The brief is rendered** from the stored facts plus the reader's saved preferences. No model call. (`server/brief.ts`)

## Check it

- `pnpm test`: parser, quote verification, addendum and conflict logic, time zones. No API key needed.
- `pnpm check`: the five PRD checks against what the pipeline stored for the newest ready proposal.

## Known limits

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
