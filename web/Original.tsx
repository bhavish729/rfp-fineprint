// The original uploaded file, shown as is (never converted), opened at the cited address with the quote in yellow.
// Loaded only when a source is opened: the PDF, Word and slide renderers are large.
import { useEffect, useRef, useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/TextLayer.css'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { api, type Sheet, type SourceView } from './api.ts'
import { markQuote, quoteRanges } from './quote.ts'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker

type Props = { pid: number; view: SourceView; quote: string; ok: boolean; onFail: (why: string) => void }

const num = (loc: string, word: string) => Number(new RegExp(`${word} (\\d+)`).exec(loc)?.[1]) || 1
const center = (el: Element | null | undefined) => el?.scrollIntoView({ block: 'center' })
const focusChunk = (v: SourceView) => v.chunks.find((c) => c.ref === v.focus)!

export default function Original(p: Props) {
  const k = p.view.file.kind
  if (k === 'pdf') return <Pdf {...p} />
  if (k === 'xlsx' || k === 'csv') return <Grid {...p} />
  if (k === 'docx') return <Word {...p} />
  if (k === 'pptx') return <Slides {...p} />
  return <Text {...p} />
}

const bytes = async (p: Props) => {
  const r = await fetch(api.rawUrl(p.pid, p.view.file.id))
  if (!r.ok) throw new Error('The original file is not on the server any more.')
  return r.arrayBuffer()
}

// ---------- PDF: the real page, quote boxed in yellow in the text layer ----------
function Pdf(p: Props) {
  const cited = num(focusChunk(p.view).loc, 'page')
  const [page, setPage] = useState(cited)
  const [pages, setPages] = useState(0)
  const [hits, setHits] = useState<Map<number, [number, number]>>(new Map())
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => setWidth(box.current?.clientWidth ?? 600), [])
  // fetched here, not by pdf.js, so the request carries the signed-in user
  const [file, setFile] = useState<{ data: Uint8Array } | null>(null)
  useEffect(() => void bytes(p).then((b) => setFile({ data: new Uint8Array(b) }), (e: Error) => p.onFail(e.message)), [p.pid, p.view.file.id])
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
  return (
    <div ref={box} className="orig-pdf">
      <div className="row small orig-nav">
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous page</button>
        <span className="grow" style={{ textAlign: 'center' }}>Page {page}{pages ? ` of ${pages}` : ''}{page === cited ? ' · cited' : ''}</span>
        <button type="button" className="btn" disabled={!!pages && page >= pages} onClick={() => setPage(page + 1)}>Next page</button>
      </div>
      {width > 0 && file && (
        <Document file={file} onLoadSuccess={(d) => setPages(d.numPages)} onLoadError={(e) => p.onFail(e.message)} loading={<p className="muted">Opening the PDF…</p>}>
          <Page
            pageNumber={page}
            width={width}
            renderAnnotationLayer={false}
            onGetTextSuccess={({ items }) => {
              const r = p.ok && page === cited ? quoteRanges(items.map((i) => ('str' in i ? i.str : '')), p.quote) : []
              setHits(new Map(r.map(([i, s, e]) => [i, [s, e]])))
            }}
            customTextRenderer={({ str, itemIndex }) => {
              const h = hits.get(itemIndex)
              return h ? `${esc(str.slice(0, h[0]))}<mark class="hl">${esc(str.slice(h[0], h[1]))}</mark>${esc(str.slice(h[1]))}` : esc(str)
            }}
            onRenderTextLayerSuccess={() => center(box.current?.querySelector('mark.hl') ?? box.current)}
          />
        </Document>
      )}
    </div>
  )
}

// ---------- Excel: the real sheet, every column, cited row shaded and quoted cells in yellow ----------
function Grid(p: Props) {
  const loc = focusChunk(p.view).loc
  const cut = loc.lastIndexOf(' · row ')
  const [sheets, setSheets] = useState<Sheet[] | null>(null)
  const [tab, setTab] = useState(cut < 0 ? '' : loc.slice(0, cut)) // a CSV has no tabs: its rows are cited as "row n"
  const row = Number(/row (\d+)$/.exec(loc)?.[1]) || 1
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => void api.grid(p.pid, p.view.file.id).then(setSheets, (e) => p.onFail(e.message)), [p.pid, p.view.file.id])
  useEffect(() => {
    if (!sheets) return
    center(box.current?.querySelector('tr.focus'))
    box.current && (box.current.scrollLeft = 0)
    box.current?.parentElement?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [sheets, tab])
  if (!sheets) return <p className="muted">Opening the workbook…</p>
  const sheet = sheets.find((s) => s.name === tab) ?? sheets[0]
  const cols = Math.max(1, ...sheet.rows.map((r) => r.length))
  const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
  // shortcut: shows at most 400 rows around the cited one; page through if buyers send sheets far larger
  const from = Math.max(0, row - 200)
  return (
    <div>
      {sheets.length > 1 && <div className="orig-tabs" role="tablist">
        {sheets.map((s) => (
          <button key={s.name} type="button" role="tab" aria-selected={s.name === sheet.name} className={`btn${s.name === sheet.name ? ' dark' : ''}`} onClick={() => setTab(s.name)}>
            {s.name}
          </button>
        ))}
      </div>}
      <div ref={box} className="orig-grid">
        <table className="sheet">
          <thead>
            <tr><th />{Array.from({ length: cols }, (_, i) => <th key={i} scope="col">{letter(i)}</th>)}</tr>
          </thead>
          <tbody>
            {sheet.rows.slice(from, from + 400).map((cells, i) => {
              const n = from + i + 1
              const focus = sheet.name === tab && n === row
              const marks = new Map(focus && p.ok ? quoteRanges(cells, p.quote).map(([c, s, e]) => [c, [s, e]] as const) : [])
              return (
                <tr key={n} className={focus ? 'focus' : ''}>
                  <th scope="row">{n}</th>
                  {Array.from({ length: cols }, (_, c) => {
                    const t = cells[c] ?? ''
                    const m = marks.get(c)
                    return <td key={c}>{m ? <>{t.slice(0, m[0])}<mark className="hl">{t.slice(m[0], m[1])}</mark>{t.slice(m[1])}</> : t}</td>
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** A renderer that draws into a DOM node; afterwards the quote is marked, starting from the cited section or slide. */
function useDom(p: Props, draw: (el: HTMLDivElement, buf: ArrayBuffer) => Promise<Node | null | undefined>) {
  const box = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(true)
  useEffect(() => {
    let live = true
    bytes(p)
      // a superseded run must not draw: its late render would wipe the marks of the current one
      .then((buf) => (live ? draw(box.current!, buf) : null))
      .then((start) => {
        if (!live) return
        setBusy(false)
        const m = p.ok ? markQuote(box.current!, p.quote, start) : null
        center(m ?? (start instanceof Element ? start : null))
      })
      .catch((e) => live && p.onFail(e.message))
    return () => void (live = false)
  }, [p.pid, p.view.file.id])
  return { box, busy }
}

// ---------- Word: the document as Word lays it out (docx-preview), quote marked inside the cited section ----------
function Word(p: Props) {
  const heading = focusChunk(p.view).text.split('\n')[0].trim()
  const { box, busy } = useDom(p, async (el, buf) => {
    const { renderAsync } = await import('docx-preview')
    await renderAsync(buf, el, undefined, { inWrapper: false, ignoreWidth: true, ignoreHeight: true, breakPages: false })
    // the section heading the chunk starts with; the quote is looked for from there on
    return [...el.querySelectorAll('p, h1, h2, h3, h4, h5, h6')].find((n) => (n.textContent ?? '').trim().startsWith(heading.slice(0, 40)))
  })
  return <>{busy && <p className="muted">Opening the document…</p>}<div ref={box} className="orig-word" /></>
}

// ---------- PowerPoint: the deck as it draws (pptx-renderer), opened at the cited slide with the quote marked on it ----------
function Slides(p: Props) {
  const n = num(focusChunk(p.view).loc, 'slide')
  const { box, busy } = useDom(p, async (el, buf) => {
    const { PptxViewer, RECOMMENDED_ZIP_LIMITS } = await import('@aiden0z/pptx-renderer')
    // not windowed: every slide's text must be in the page for the quote to be found and marked
    await PptxViewer.open(buf, el, { zipLimits: RECOMMENDED_ZIP_LIMITS, listOptions: { windowed: false } })
    return el.querySelector(`[data-slide-index="${n - 1}"]`)
  })
  return <>{busy && <p className="muted">Opening the slides…</p>}<div ref={box} className="orig-slides" /></>
}

// ---------- Text, Markdown, CSV: the file's own text ----------
function Text(p: Props) {
  const { box, busy } = useDom(p, async (el, buf) => {
    const pre = document.createElement('pre')
    pre.className = 'orig-text'
    pre.textContent = new TextDecoder().decode(buf)
    el.replaceChildren(pre)
    return null
  })
  return <>{busy && <p className="muted">Opening the file…</p>}<div ref={box} /></>
}
