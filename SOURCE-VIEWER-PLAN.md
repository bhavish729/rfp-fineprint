# Plan: one source viewer for every citation (v2.1: built, see "What shipped in v2.1")

## What you asked for (in my words)
- **One shared component.** A citation in the brief, on the dashboard or in a chat answer opens the same viewer, which behaves the same everywhere.
- **Any file type.** It shows the real document (Word, Excel, PDF, PowerPoint, text, CSV) at the exact place the fact comes from. On paged formats a box is drawn around the quoted text.
- **The file's details.** Its name, where it sits in the uploaded zip's folder tree, its type, size and page or sheet count, and its role (main RFP, addendum, requirements, pricing).
- **Scale.** It must work on a zip of hundreds of documents, not only the four Acme files.
- **Proof.** We need evidence it works on a package it was not built against, not only Acme.

## What exists today, and the gaps
| Today | Gap |
|---|---|
| The viewer shows the stored text around a citation and highlights the quote. It opens from the brief and the dashboard. | It does not show the real document, and there are no boxes. |
| Chat fact cards print the source as plain text that the model writes, for example "RFP §5.1". | Nothing opens from the chat, and a made-up citation looks the same as a real one. |
| Zip uploads are unpacked, but only the file name is kept (`expandUploads` uses `basename`). | **The folder structure is lost.** Two files with the same name in different folders also collide: the second replaces the first (`addFiles`). With hundreds of files this will happen. |
| The original files are kept on disk (`data/uploads/<proposal>/<file>.<ext>`). | Good: we can render the real files. |
| PDF text is read with `unpdf`, one page at a time, without positions. | The text has no coordinates, so we cannot draw boxes yet. |
| Excel cells are stored joined with " | ", with empty cells dropped. | Columns can shift, so the grid is not faithful. |
| Only Acme (Word and Excel) and Globex (PowerPoint) have been checked live. | PDF, CSV and text sources have not been seen in the viewer. |

## Design

### 1. Keep the folder tree (do this first; it is small)
- On upload, keep each file's path inside the zip, for example `Legal/Attachments/MSA.docx`. Store it in a new `files.folder` column (an additive migration, as `db.ts` already does).
- Clean every path segment so a path can never point outside the upload folder. That protection is the reason `basename` is used today.
- A file counts as the same only when its folder and name are both the same. `MSA.docx` in two different folders becomes two separate files.
- Source labels stay short ("RFP §5.1"). The full path appears in the viewer header as a breadcrumb.

### 2. One citation pipeline, server side
- A new endpoint, `GET /api/proposals/:id/cite?ref=…&quote=…`, returns everything the viewer needs:
  - the file's details (name, folder, type, size, pages or sheets, role)
  - the address (section, tab and row, page, or slide)
  - whether the quote is verified, using the same check as the pipeline
  - where to highlight: a page number with boxes for paged formats, a sheet with a row and cells for spreadsheets, or a character range for text
- There is one `<Citation>` chip and one `<SourceViewer>` in `web/ui.tsx`. Every citation in the app goes through them, so they cannot drift apart.

### 3. Chat citations become real
- The chat's `show_cards` tool must return the **exact quote** as well as the location. The prompt and schema change; the facts do not.
- Each card is checked on the server against the package, the same way the brief's quotes are checked.
  - **If it is found,** the card gets the same chip and viewer as the brief.
  - **If it is not found,** the card shows a red "not found in the package" label, so a made-up citation is obvious.

### 4. Rendering each format
| Format | How it is shown | Highlight |
|---|---|---|
| **PDF** | The real page, drawn with pdf.js (`unpdf` already includes pdf.js; to check whether that build runs in the browser) | Boxes from pdf.js text positions around the quoted words |
| **Word, PowerPoint** | **Recommended:** convert to PDF at upload with LibreOffice (headless), then show it exactly like a PDF. This gives the real layout and real page boxes from a single code path. | Same as PDF, plus the section or slide name |
| **Excel, CSV** | A grid read from the original file with `exceljs` (already a dependency), so columns are real. Sheet tabs along the top. | The row is shaded and the quoted cell is boxed |
| **Text, Markdown** | Text with line numbers | The quote is marked |
| **Scanned PDF** (no text layer) | The page image, plus a note: "no text layer, quote cannot be located automatically" | None. The quote is shown as unverified. |

**Fallback when a conversion fails:** the current text view, with a note saying why the real page is not shown.

### 5. Packages with hundreds of files
- The viewer loads one page or one sheet window at a time, never the whole file.
- PDF conversions are made once, at upload, and cached on disk next to the original.
- The viewer has a file panel, a folder tree of the package that you can search, so you can browse beyond the cited file.

### 6. Feedback
The Correct, Wrong value, Wrong place and Something missing buttons and the `fact_feedback` table stay as they are. They are now available from chat citations too, and each row records whether it came from the brief or the chat.

## How we prove it works on a second package (the guarantee)
1. **A second test package, built to break things.** A zip with:
   - nested folders
   - two files with the same name in different folders
   - a multi-page PDF
   - a scanned PDF
   - a Word file with unnumbered headings
   - a PowerPoint deck
   - an Excel file with merged and empty cells
   - a CSV
   - about 150 filler documents
2. **An automated test over every citation.** For every verified source in Acme, Globex and the new package, the test checks that:
   - the cite endpoint returns a location
   - the location has a highlight, meaning a box for paged formats or a cell or range for the others
   - the highlighted text equals the quote

   The target is 100%. Every miss is listed by file and location. This turns the check I ran by hand (Acme 62/62, Globex 48/48) into `pnpm test`.
3. **A chat test.** One real citation and one made-up citation go through the chat card path. The first must open the viewer; the second must show "not found".
4. **Screenshots.** One per format, at phone width and at desktop width, in the browser.

## Order of work
1. Folder paths and the same-name fix, with tests. *Small; worth doing even if the rest waits.*
2. The `cite` endpoint, plus the single `<Citation>`/`<SourceViewer>`, wired into the brief, the dashboard and the chat.
3. The Excel grid from the original file.
4. The PDF page with boxes.
5. Word and PowerPoint to PDF via LibreOffice.
6. The second test package, the coverage test, and the screenshots.

## Decisions needed from you
1. **LibreOffice in the container,** for real Word and PowerPoint layout. It adds roughly 400–600 MB to the image and a few seconds per file at upload. The alternative is a browser-side Word renderer (a new dependency, docx-preview): no page boxes, and PowerPoint is not covered.
2. **The chat must quote.** Every chat citation then carries an exact quote, which makes answers slightly longer. Without it, chat citations cannot be verified.
3. **The other pipeline.** Does `rfp-rag` (the LlamaParse pipeline) need to store folder paths and PDF boxes in the same way? If so, its session needs the same change, because the viewer reads whatever the chunks hold.

## What shipped in v2.1 (2026-12-15)

| Plan item | Status |
|---|---|
| 1. Folder paths and the same-name fix | Done in v2.0 (`files.folder`, replace only on same folder and name). |
| 2. `cite` endpoint, one `<Citation>`/`<SourceViewer>`, chat cards with exact quotes | Done in v2.0. A made-up citation comes back `ok: false` with no `ref`. |
| 3. Excel grid from the original file | Already built before this release: `GET /files/:fid/grid` reads the real `.xlsx` or CSV with empty cells kept, and `Original.tsx` shades the cited row and marks the quoted cells. Not new; now covered by the coverage test on a messy workbook. |
| 4. PDF page with the quote marked | Already built before this release: react-pdf shows the real page opened at the cited page, and the quote is marked in the text layer. It is a yellow mark, not a drawn rectangle. Now covered by the coverage test on a 6-page PDF. |
| 5. Word and PowerPoint to PDF with LibreOffice | **Skipped by decision.** Word is shown with `docx-preview` and slides with `pptx-renderer`, both marked in the page. |
| 6. Second test package, coverage test | Done: `fixtures/make-stress-package.ts` and `server/coverage.test.ts`. |

**The stress package** is built by the script, not committed (`node fixtures/make-stress-package.ts` writes `fixtures/Stress_Package.zip`, git-ignored, about 70 kB). It holds 162 files: nested folders three levels deep; `MSA.docx`, `Deck.pptx`, `Requirements.*` and `Readme.md` each twice with different content; a 6-page PDF (page 4 has no text, as a scanned page would); the sample deck and a reordered copy; a messy workbook (merged cells, a blank first column, gaps, blank rows, an empty tab); a CSV; a Word file with unnumbered headings; and 150 small filler notes, every tenth named `Notes.txt`.

**The coverage test** parses the stress package, Acme and Globex with the real parser, stores them as the pipeline does, and for every chunk takes a quote from it (a phrase of prose; for a sheet row the longest cell and the whole row). Each quote goes through `cite`, then `source/:ref`, then the highlight: the grid cells for sheets, the pdf.js text items of that page for PDFs, the stored text for Word, slides and text. The highlighted text must equal the quote, and any miss is listed by file, folder and location. Result: 0 misses (stress 201 quotes over 162 files; Acme and Globex also 0). A made-up citation (no such place, or a real page with an invented quote) is never `ok`.

**Not covered, and why**
- The model's own quotes: the extraction needs Claude. The test uses quotes taken from the parsed chunks, which is what `verify()` checks the model's quotes against.
- Word and slides are marked in the browser inside the rendered document, so the test checks the stored section, not the drawn page. No browser screenshots were taken in this release (the plan's item 4 under "How we prove it"); do the phone and desktop pass by hand before shipping.
- No scanned PDF with a real image, and no real PowerPoint-exported deck (the decks come from pptxgenjs).
- The upload cap of 50 files rejects the stress package (a test asserts that). Lifting it belongs to v2.2.

**Findings from the run**
- Same-named files get the same short label (two "MSA", two "Deck", two "Requirements"), so "MSA §1" is ambiguous. `cite` copes by choosing the one whose text holds the quote, but the label itself should include the folder when names repeat.
- A merged cell is read once per merged position, so a merged title row repeats its text in the chunk ("Title | Title"). Quotes of a single cell still match.
- `Readme.md` was labelled "Addendum" because its text mentions an addendum in its first 300 characters; role detection by keyword is loose.
