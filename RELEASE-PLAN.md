# v2 release plan

How the six side sessions' work becomes releases, in what order, and what must be true before each one ships. Written 2026-12-15.

## The shape

| Release | What | Why this order |
|---|---|---|
| **v2.0** | Everything already built inside `rfp-brief`, no new runtime | All of it runs today with 31/31 tests and 5/5 checks. It answers the two gaps the panel saw: a learning loop you can show, and checks on the tricky cases. |
| **v2.1** | Source viewer, full version (real page layout, chat citations) | Needs your 3 decisions and a bigger container. Builds on v2.0's viewer. |
| **v2.2** | RAG pipeline for large packages, behind a size gate | Brings a second runtime (Python sidecar) and a cloud parser. Only needed past about 150k tokens; Acme and Globex don't need it. |
| **v2.3** | UX trim: one page, phone-first brief | Last, once every feature that has to fit on the page exists. |

## v2.0, in merge order

Everything is in one checkout already, so "merge" here means: commit each piece on its own, in this order, and re-run the gate after each. Earlier items are the ones later items depend on, or that lose data if they're wrong.

1. **Upload fixes** (from the source viewer plan). Zips drop their folder paths, and two files with the same name in different folders overwrite each other. That loses data silently, and the viewer's file header depends on the path. Small and foundational, so first.
2. **Checks that run against the right package.** Today `pnpm check` picks the newest proposal (Globex) and fails 0/5; only `pnpm check 1` passes. Make it run Acme by default and print which package it ran on. This is your priority #2 (addendum date, year conflict, only true must-haves), so it gates everything after it.
3. **Learning loop, explicit** (Self improving). The five preferences with visible effects, the "Learned from you" card with Undo, the demo script `DEMO-learning.md`. Your priority #1.
4. **Learning loop, implicit** (Implicit suggestions). Chat chips reordered by what Daniel asks most. Ships after 3 because it reuses the same "learned" story; it changes only the chips, never the brief.
5. **Source viewer, v1** (Source viewer). Tap a source on the brief or dashboard, see the real document with the quote highlighted, and give feedback (`fact_feedback`). The proof behind "every fact has a source".
6. **Deal dashboard** (Deal dashboard). The new home screen across all deals. It reuses the viewer's source chips, so it comes after 5.
7. **System metrics page** (System metrics), at `#/rag-metrics`. Last and optional: it reads `../rfp-rag/out/`, which the hosted container doesn't have, so on the hosted demo it must hide itself or say "no results yet". Ship it only if that's handled; otherwise hold it for v2.2.

## Gate for every release

- `pnpm test` all pass, `pnpm check` 5/5 on Acme with the year conflict caught, `npx tsc --noEmit` clean, `pnpm build` succeeds.
- Walk the demo by hand on a phone-width screen: dashboard, open Acme, tap a source, tick a Done, teach one preference in chat, see it on Globex.
- **Reset the demo data.** The live database holds test rows from the sessions: Security → Priya Nair, "cancel, not terminate", Team-first order, chat question history, any `fact_feedback`. Decide which to keep for the demo and clear the rest before `pnpm seed`, because the hosted demo is rebuilt from `seed/`.
- Update the README "Known limits" and "What leaves this machine".

## v2.1: source viewer, full

Needs your answers in `SOURCE-VIEWER-PLAN.md`: convert Word and slides to PDF with LibreOffice (about +400–600 MB container), exact quotes in chat answers, and whether `rfp-rag` gets the same data. Ships with the stress-test package (nested folders, duplicates, scanned PDF, about 150 files) and the citation test that every source opens, highlights and matches its quote.

## v2.2: RAG for large packages

From `../rfp-rag/README.md`: keep v1 as the default and switch to RAG above about 150k tokens of text. It needs:
- the Python sidecar running next to the server (Dockerfile, container config, a process manager)
- `LLAMA_CLOUD_API_KEY` and `RAG_URL`
- LlamaParse for PDF and slides only
- the 50-file and 2M-character caps lifted

Tested at 1,000 and 5,000 pages, not 100,000. Note in the README that PDF and slide files leave the machine for parsing.

**Status (built on branch `v2/v22-rag`, not merged):**
- Done: the gate in `runPipeline` (`server/pipeline.ts`, 150k tokens of package text, `RAG_GATE_TOKENS`), `server/rag.ts` (sidecar client, LlamaParse for `.pdf`/`.pptx`, retrieval per topic), `extractPart` in `server/extract.ts`, the sidecar in `rag/` (`pnpm rag`), tests with Claude and the sidecar mocked, README, PLAN.
- The 50-file cap now applies only below the gate (uploads allow 1,000 files; a small package over 50 files fails on its first step instead of at upload). The 2M-character cap is unreachable below the gate and does not apply above it.
- Not changed: `Dockerfile` and `wrangler.jsonc`. The hosted demo reads small packages only; a large one fails on step 1 with "missing RAG_URL".

**What deploy needs before large packages work on the hosted demo** (none of it tried):
1. Python 3.11 or 3.12 and `uv` in the image (the base is `node:26-slim`), `COPY rag ./rag`, `uv sync --project rag --frozen` at build, and the two models (`BAAI/bge-small-en-v1.5`, `Xenova/ms-marco-MiniLM-L-6-v2`) downloaded at build so a cold start does not fetch them. Expect +1 GB or more on the image.
2. Two processes in one container: `uv run --directory rag python -m rag.service &` then `node server/index.ts` (a shell `CMD` or a small supervisor; the sidecar listens on 127.0.0.1:8765 only).
3. `RAG_URL=http://127.0.0.1:8765` in the image `ENV`, and `LLAMA_CLOUD_API_KEY` as a Worker secret passed through `worker/index.ts` to the container, like the Claude key.
4. A bigger `instance_type` than `standard-1`: indexing runs on CPU at about 40 chunks per second on a laptop (108 s for 1,000 pages), and the index lives in memory.
5. A decision on privacy: the demo's PDF and slide files then go to LlamaParse.
Until then run it locally: `pnpm rag` beside `pnpm dev`.

## Known risks

- All sessions edit one checkout. From here on, new work goes in its own worktree (`scripts/worktree.sh`), and lands on `main` only through this order.
- The new UI dependencies (Tailwind, shadcn, recharts) build locally but have not been through the Docker or Cloudflare deploy.
- The JS bundle is over 500 kB (a Vite warning). It's fine for a demo; split it if load time on phones matters.
