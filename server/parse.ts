// Turns an uploaded RFP package (zip, Word, Excel, PowerPoint, PDF, Markdown, text, CSV) into addressed chunks.
// Every chunk has a locator a person can check: file + section, tab + row, slide, page or line range.
import { unzipSync } from 'fflate'
import { XMLParser } from 'fast-xml-parser'
import ExcelJS from 'exceljs'
import { extractText } from 'unpdf'
import { basename, extname } from 'node:path'

/** `folder`: where the file sat inside an uploaded zip, e.g. "Legal/Attachments"; empty for a file uploaded on its own. */
export type Upload = { name: string; bytes: Uint8Array; folder?: string }
export type Chunk = { loc: string; text: string }
export type Requirement = { id: string; area: string; text: string; priority: string; chunk: number }
export type Role = 'main' | 'addendum' | 'requirements' | 'pricing' | 'other'
export type Kind = 'docx' | 'xlsx' | 'pptx' | 'pdf' | 'text' | 'csv'
/** Spreadsheet-like files are cited as "label · tab · row"; everything else as "label section". */
export const tabular = (kind: string) => kind === 'xlsx' || kind === 'csv'
export type ParsedFile = {
  name: string
  kind: Kind
  role: Role
  label: string
  tabs: string[]
  chunks: Chunk[]
  requirements: Requirement[]
}

const MAX_BYTES = 30 * 1024 * 1024
export const MAX_FILES = 50
/** Most files one upload may hold. Only the large-package (RAG) path may read more than MAX_FILES; the pipeline enforces MAX_FILES on the standard path. */
export const UPLOAD_MAX_FILES = 1000
const KINDS: Record<string, Kind> = {
  '.docx': 'docx', '.xlsx': 'xlsx', '.pptx': 'pptx', '.pdf': 'pdf',
  '.md': 'text', '.markdown': 'text', '.txt': 'text', '.csv': 'csv',
}
export const ACCEPTED = 'Word .docx, Excel .xlsx, PowerPoint .pptx, PDF, Markdown .md, text .txt, CSV, or a .zip of them'

/**
 * Flattens zips and drops junk. Names are reduced to their basename and the zip's folders are kept apart in `folder`,
 * with "." and ".." dropped, so they are only shown, never used as a disk path.
 */
export function expandUploads(uploads: Upload[], depth = 0, maxFiles = MAX_FILES): { files: Upload[]; skipped: string[] } {
  const files: Upload[] = []
  const skipped: string[] = []
  for (const u of uploads) {
    const parts = u.name.replaceAll('\\', '/').split('/').filter((s) => s && s !== '.' && s !== '..')
    const name = basename(parts.pop() ?? '')
    const folder = parts.join('/')
    const ext = extname(name).toLowerCase()
    if (u.name.includes('__MACOSX/') || name.startsWith('.') || name.startsWith('~$')) continue
    if (u.bytes.length > MAX_BYTES) skipped.push(`${name} (over 30 MB)`)
    else if (ext === '.zip' && depth === 0) {
      const inner = unzipSync(u.bytes, {
        // originalSize is checked before inflating, so a zip bomb is never unpacked
        filter: (f) => !f.name.endsWith('/') && f.originalSize <= MAX_BYTES,
      })
      const r = expandUploads(Object.entries(inner).map(([n, bytes]) => ({ name: n, bytes })), 1, maxFiles)
      files.push(...r.files)
      skipped.push(...r.skipped)
    } else if (KINDS[ext]) files.push({ name, bytes: u.bytes, folder })
    else if (['.doc', '.xls', '.ppt'].includes(ext)) skipped.push(`${name} (old Office format: save it as ${ext}x and upload again)`)
    else skipped.push(`${name} (not read; we read ${ACCEPTED})`)
  }
  if (files.length > maxFiles) throw new Error(`Too many files: ${files.length} (limit ${maxFiles})`)
  return { files, skipped }
}

// ---------- Word ----------
type N = Record<string, any>
const xml = new XMLParser({ preserveOrder: true, ignoreAttributes: false, trimValues: false })
const tag = (n: N) => Object.keys(n).find((k) => k !== ':@') ?? ''
const kids = (n: N): N[] => (Array.isArray(n[tag(n)]) ? n[tag(n)] : [])

/** Visible text of a node. Only text inside w:t counts, so XML indentation and deleted text never leak in. */
function xText(n: N, ns: 'w' | 'a'): string {
  const t = tag(n)
  if (t === `${ns}:t`) return kids(n).map((k) => String(k['#text'] ?? '')).join('')
  if (t === `${ns}:tab`) return '\t'
  if (t === `${ns}:br`) return '\n'
  return kids(n).map((k) => xText(k, ns)).join('')
}
const wText = (n: N) => xText(n, 'w')
function style(p: N): string {
  const ppr = kids(p).find((k) => tag(k) === 'w:pPr')
  const st = ppr && kids(ppr).find((k) => tag(k) === 'w:pStyle')
  return st?.[':@']?.['@_w:val'] ?? ''
}
const paras = (n: N): string[] =>
  tag(n) === 'w:p' ? [wText(n).trim()] : kids(n).flatMap(paras)

type Block = { heading: boolean; text: string; style: string }
function blocks(nodes: N[], out: Block[] = []): Block[] {
  for (const n of nodes) {
    const t = tag(n)
    if (t === 'w:p') out.push({ heading: false, text: wText(n).trim(), style: style(n) })
    else if (t === 'w:tbl') {
      for (const tr of kids(n).filter((k) => tag(k) === 'w:tr')) {
        const cells = kids(tr)
          .filter((k) => tag(k) === 'w:tc')
          .map((tc) => paras(tc).filter(Boolean).join(' '))
        if (cells.some(Boolean)) out.push({ heading: false, text: cells.join(' | '), style: '' })
      }
    } else blocks(kids(n), out)
  }
  return out
}

export function parseDocx(bytes: Uint8Array): Chunk[] {
  const doc = unzipSync(bytes, { filter: (f) => f.name === 'word/document.xml' })['word/document.xml']
  if (!doc) throw new Error('not a Word .docx file')
  const bs = blocks(xml.parse(new TextDecoder().decode(doc))).filter((b) => b.text)
  const styled = bs.some((b) => /^heading\s?\d/i.test(b.style))
  // shortcut: files with no heading styles fall back to "1.2 Title" text; upgrade if a real RFP has neither
  const isHeading = (b: Block) =>
    styled ? /^heading\s?\d/i.test(b.style) : b.text.length < 120 && /^\d+(\.\d+)*\.?\s+\S/.test(b.text)

  const chunks: Chunk[] = []
  let loc = 'header'
  let lines: string[] = []
  let body = 0
  const flush = () => {
    if (body && !/^(table of )?contents$/i.test(lines[0] ?? '')) chunks.push({ loc, text: lines.join('\n') })
    lines = []
    body = 0
  }
  for (const b of bs) {
    if (isHeading(b)) {
      flush()
      const num = /^(\d+(?:\.\d+)*)\.?\s/.exec(b.text)
      loc = num ? `§${num[1]}` : `"${b.text.slice(0, 60)}"`
      lines.push(b.text)
    } else {
      lines.push(b.text)
      body++
    }
  }
  flush()
  return chunks
}

// ---------- Excel ----------
function cellText(c: ExcelJS.Cell): string {
  try {
    return (c.text ?? '').toString().trim()
  } catch {
    return '' // merged or empty cells can throw on .text
  }
}

/** One sheet (or one CSV file), row by row: every non-empty row becomes a chunk, and a sheet with a "Priority" column yields requirements. */
function rowReader(sheet: string, chunks: Chunk[], requirements: Requirement[]) {
  let cols: { id: number; text: number; area: number; priority: number } | null = null
  return (n: number, cells: string[]) => {
    if (!cells.some(Boolean)) return
    chunks.push({ loc: sheet ? `${sheet} · row ${n}` : `row ${n}`, text: cells.filter(Boolean).join(' | ') })

    // Instruction tabs carry a worked example row that looks like a real requirement.
    if (/instruction|example|read\s?me/i.test(sheet)) return
    // Labels are copied from the cell, never reworded.
    const p = cells.findIndex((c) => /^priority$/i.test(c))
    if (!cols && p >= 0) {
      const find = (re: RegExp, not = -1) => cells.findIndex((c, i) => i !== not && re.test(c))
      const id = Math.max(0, find(/^(req(uirement)?\.?\s*(#|id|no\.?)|#|id|ref\.?)$/i))
      cols = { priority: p, id, text: find(/requirement|question|description/i, id), area: find(/^(area|category|section|topic)$/i) }
    } else if (cols && cells[cols.priority] && cells[cols.id]) {
      requirements.push({
        id: cells[cols.id],
        area: cols.area >= 0 ? cells[cols.area] : '',
        text: cols.text >= 0 ? cells[cols.text] : '',
        priority: cells[cols.priority],
        chunk: chunks.length - 1,
      })
    }
  }
}

export async function parseXlsx(bytes: Uint8Array) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
  const chunks: Chunk[] = []
  const requirements: Requirement[] = []
  const tabs: string[] = []
  for (const ws of wb.worksheets) {
    tabs.push(ws.name)
    const add = rowReader(ws.name, chunks, requirements)
    ws.eachRow((row, n) => {
      const cells: string[] = []
      row.eachCell({ includeEmpty: true }, (c, col) => (cells[col - 1] = cellText(c)))
      for (let i = 0; i < cells.length; i++) cells[i] ??= ''
      add(n, cells)
    })
  }
  return { chunks, requirements, tabs }
}

// ---------- CSV ----------
export function parseCsv(bytes: Uint8Array) {
  const chunks: Chunk[] = []
  const requirements: Requirement[] = []
  const add = rowReader('', chunks, requirements)
  csvRows(bytes).forEach((cells, i) => add(i + 1, cells))
  return { chunks, requirements }
}

/** A CSV file's rows, cells trimmed; rows[n-1] is the row cited as "row n". Shared by parsing and the source viewer. */
export function csvRows(bytes: Uint8Array): string[][] {
  const text = decode(bytes)
  const rows: string[][] = []
  let row: string[] = ['']
  let quoted = false
  const end = () => (rows.push(row.map((c) => c.trim())), (row = ['']))
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') (row[row.length - 1] += '"'), i++
      else if (ch === '"') quoted = false
      else row[row.length - 1] += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') row.push('')
    else if (ch === '\n') end()
    else if (ch !== '\r') row[row.length - 1] += ch
  }
  if (row.length > 1 || row[0]) end()
  return rows
}

// ---------- PowerPoint ----------
export function parsePptx(bytes: Uint8Array): Chunk[] {
  const files = unzipSync(bytes, { filter: (f) => /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/slide\d+\.xml)$/.test(f.name) })
  const read = (name: string) => (files[name] ? xml.parse(decode(files[name])) : null)
  const all = (nodes: N[], t: string): N[] => nodes.flatMap((n) => (tag(n) === t ? [n] : all(kids(n), t)))
  const para = (p: N) => xText(p, 'a').trim()
  // a table row becomes one "a | b" line, like a Word table; everything else is one line per paragraph
  const slideLines = (nodes: N[]): string[] =>
    nodes.flatMap((n) =>
      tag(n) === 'a:tr' ? [all(kids(n), 'a:tc').map((c) => all(kids(c), 'a:p').map(para).filter(Boolean).join(' ')).join(' | ')]
      : tag(n) === 'a:p' ? [para(n)]
      : slideLines(kids(n)))
  const pres = read('ppt/presentation.xml')
  const rels = read('ppt/_rels/presentation.xml.rels')
  if (!pres || !rels) throw new Error('not a PowerPoint .pptx file')
  // Slide numbers follow the order in the deck, which is not the order of the slideN.xml file names.
  const target = new Map(all(rels, 'Relationship').map((r) => [r[':@']?.['@_Id'], String(r[':@']?.['@_Target'] ?? '')]))
  return all(pres, 'p:sldId')
    .map((s, i) => {
      const slide = read('ppt/' + (target.get(s[':@']?.['@_r:id']) ?? '').replace(/^\/?(ppt\/)?/, ''))
      const lines = slide ? slideLines(slide).filter(Boolean) : []
      return { loc: `slide ${i + 1}`, text: lines.join('\n') }
    })
    .filter((c) => c.text) // shortcut: speaker notes and text inside pictures are not read
}

// ---------- Markdown and plain text ----------
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes).replace(/^\uFEFF/, '')

export function parseText(bytes: Uint8Array): Chunk[] {
  const lines = decode(bytes).split(/\r?\n/)
  const chunks: Chunk[] = []
  let loc = ''
  let start = 0
  let buf: string[] = []
  const flush = () => {
    while (buf.length && !buf.at(-1)!.trim()) buf.pop()
    // a part with no heading is cited by its line numbers
    if (buf.join('').trim()) chunks.push({ loc: loc || `lines ${start + 1}-${start + buf.length}`, text: buf.join('\n').trim() })
    buf = []
  }
  lines.forEach((line, i) => {
    const md = /^#{1,6}\s+(.+?)\s*#*$/.exec(line)
    // shortcut: a numbered heading is a short line like "5.1 Key dates"; a list item that looks like one starts a section too
    const numbered = !md && line.length < 80 && /^\d{1,2}(\.\d{1,2})*\.?\s+[A-Z][^.!?]*$/.test(line)
    if (md || numbered) {
      flush()
      const title = md ? md[1] : line.trim()
      const num = /^(\d+(?:\.\d+)*)\.?\s/.exec(title)
      loc = num ? `§${num[1]}` : `"${title.slice(0, 60)}"`
      start = i
    } else if (!loc && buf.length >= 60 && !line.trim()) {
      flush() // long unheaded text: break at a blank line so a citation points at about a screenful
      start = i + 1
      return
    }
    buf.push(line)
  })
  flush()
  return chunks
}

// ---------- PDF ----------
export async function parsePdf(bytes: Uint8Array): Promise<Chunk[]> {
  // shortcut: PDFs are cited by page, not section, and scanned PDFs yield no text; add OCR/heading detection if buyers send them
  const { text } = await extractText(new Uint8Array(bytes), { mergePages: false })
  return text.map((t, i) => ({ loc: `page ${i + 1}`, text: t.trim() })).filter((c) => c.text)
}

// ---------- the package ----------
export async function parsePackage(files: Upload[]): Promise<ParsedFile[]> {
  const out: ParsedFile[] = []
  for (const f of files) {
    const kind = KINDS[extname(f.name).toLowerCase()]
    const base = { name: f.name, kind, role: 'other' as Role, label: '', tabs: [] as string[], requirements: [] as Requirement[] }
    if (kind === 'docx') out.push({ ...base, chunks: parseDocx(f.bytes) })
    else if (kind === 'pdf') out.push({ ...base, chunks: await parsePdf(f.bytes) })
    else if (kind === 'pptx') out.push({ ...base, chunks: parsePptx(f.bytes) })
    else if (kind === 'text') out.push({ ...base, chunks: parseText(f.bytes) })
    else if (kind === 'csv') out.push({ ...base, ...parseCsv(f.bytes) })
    else out.push({ ...base, ...(await parseXlsx(f.bytes)) })
  }
  sortPackage(out)
  return out
}

/** Decides what each file is (main RFP, addendum, requirements, pricing) and gives it a short label for sources. */
/** `preferMain`: in a big package the largest document may be reference material, so a file that says it is the RFP wins over size. */
export function sortPackage(files: ParsedFile[], preferMain?: (name: string) => boolean) {
  const spaced = (f: ParsedFile) => f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')
  const size = (f: ParsedFile) => f.chunks.reduce((n, c) => n + c.text.length, 0)
  for (const f of files) {
    const name = spaced(f)
    if (tabular(f.kind)) {
      f.role = f.requirements.length ? 'requirements' : /pric|fee|cost|commercial/i.test(name + f.tabs.join(' ')) ? 'pricing' : 'other'
    } else if (/addend|amendment/i.test(name + ' ' + (f.chunks[0]?.text.slice(0, 300) ?? ''))) f.role = 'addendum'
  }
  const docs = files.filter((f) => !tabular(f.kind) && f.role === 'other').sort((a, b) => size(b) - size(a))
  if (preferMain) docs.sort((a, b) => Number(preferMain(spaced(b))) - Number(preferMain(spaced(a)))) // stable: size order within each group
  if (docs[0]) docs[0].role = 'main'

  const addenda = files.filter((f) => f.role === 'addendum')
  for (const f of files) {
    const name = spaced(f)
    const app = /appendix\s+([a-z])\b/i.exec(name)
    const no = /no\.?\s*(\d+)/i.exec(name)
    if (f.role === 'addendum') f.label = addenda.length > 1 && no ? `Addendum ${no[1]}` : 'Addendum'
    else if (app) f.label = `App ${app[1].toUpperCase()}`
    else f.label = f.role === 'main' ? 'RFP' : name
  }
}
