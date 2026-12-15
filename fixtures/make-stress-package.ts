// Builds the second test package (the "stress package") in memory, so no large binary is committed.
//   node fixtures/make-stress-package.ts [out.zip]     writes a zip you can upload by hand (default fixtures/Stress_Package.zip, git-ignored)
// Built to break things: nested folders, the same file name in different folders with different content, a multi-page PDF
// (one page has no text, as a scanned page would), slides, a messy workbook (merged cells, gaps, blank rows), a Word file
// with unnumbered headings, a CSV, Markdown, and 150 small filler notes.
import { strToU8, zipSync, unzipSync } from 'fflate'
import ExcelJS from 'exceljs'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const esc = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)

/** A real, valid PDF: one text line per array item, Helvetica, one page per entry. `null` is a page with a box and no text. */
function pdf(pages: (string[] | null)[]): Uint8Array {
  const objs: string[] = []
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')
  objs.push('<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  pages.forEach((lines, i) => {
    const body = lines
      ? 'BT /F1 12 Tf 14 TL 56 740 Td ' + lines.map((l) => `(${l.replace(/[\\()]/g, '\\$&')}) Tj T*`).join(' ') + ' ET'
      : '100 100 400 300 re S' // a scanned page: drawing only, nothing to read
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`)
    objs.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`)
  })
  let out = '%PDF-1.4\n'
  const at = objs.map((o, i) => ((out += ''), (() => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p })()))
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return strToU8(out)
}

/** A minimal .docx. A line starting "# " is a Heading1 style paragraph; "T|a|b" is a table row; anything else is body text. */
function docx(lines: string[]): Uint8Array {
  const p = (t: string, style = '') => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`
  const body = lines.map((l) =>
    l.startsWith('# ') ? p(l.slice(2), 'Heading1')
    : l.startsWith('T|') ? `<w:tbl><w:tr>${l.slice(2).split('|').map((c) => `<w:tc>${p(c)}</w:tc>`).join('')}</w:tr></w:tbl>`
    : p(l)).join('')
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`),
  })
}

/** The committed sample deck, with its slides put in another order, so two decks of the same name differ. */
function reorderedDeck(): Uint8Array {
  const parts = unzipSync(readFileSync(new URL('./sample-deck.pptx', import.meta.url)))
  const pres = new TextDecoder().decode(parts['ppt/presentation.xml'])
  const ids = pres.match(/<p:sldId [^>]*\/>/g)!
  parts['ppt/presentation.xml'] = strToU8(pres.replace(ids.join(''), [ids[2], ids[0], ids[1]].join('')))
  return zipSync(parts)
}

/** Merged title row, a blank first column, gaps inside rows, a blank row, a second tab with a Priority column, a hidden-looking empty tab. */
async function messyBook(): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook()
  const a = wb.addWorksheet('Scope & Pricing')
  a.addRow(['Stress Co. pricing schedule'])
  a.mergeCells('A1:E1')
  a.addRow([])
  a.addRow([null, 'Item', null, 'Unit price', 'Notes'])
  a.addRow([null, 'Platform licence, per seat per month', null, '$41.50', 'Volume discount above 500 seats'])
  a.addRow([null, 'Premium support uplift', null, '18% of licence fees'])
  a.addRow([null, 'Data migration, fixed fee', null, '$12,000', null])
  a.addRow(['Total contract value is capped at $2.4 million over three years'])
  a.mergeCells('A7:E7')
  const b = wb.addWorksheet('Requirements')
  b.addRow(['Req #', 'Area', 'Requirement', null, 'Priority'])
  b.addRow(['ST-1', 'Security', 'Vendor must hold a current SOC 2 Type II report', null, 'Mandatory'])
  b.addRow([])
  b.addRow(['ST-2', 'Data', 'Customer data stays in the EU', null, 'Mandatory'])
  b.addRow(['ST-3', 'Support', 'Phone support in local business hours', null, 'Low'])
  wb.addWorksheet('Unused')
  return new Uint8Array(await wb.xlsx.writeBuffer())
}

export type StressFile = { path: string; bytes: Uint8Array }

export async function buildStressPackage(): Promise<StressFile[]> {
  const t = (s: string) => strToU8(s)
  const f: StressFile[] = []
  const add = (path: string, bytes: Uint8Array) => f.push({ path, bytes })

  add('Stress_RFP/00 Main/Stress_RFP_Cloud_Contact_Centre.docx', docx([
    '# Request for Proposal: Cloud Contact Centre',
    'Stress Co. is replacing its contact centre platform and invites proposals from qualified vendors.',
    '# 1. Key dates',
    'T|Proposals due|January 22, 2027, 3:00 PM PT',
    'T|Questions due|January 8, 2027',
    '# 2. Evaluation',
    'Functional fit carries 40 percent of the score and price carries 30 percent.',
    '# Confidentiality',
    'All material in this package is confidential and may not be shared outside the evaluation team.',
  ]))
  add('Stress_RFP/00 Main/Addendum 1.docx', docx([
    '# Addendum 1',
    'The proposal due date is moved to January 29, 2027, 3:00 PM PT. All other dates are unchanged.',
  ]))
  add('Stress_RFP/01 Legal/MSA.docx', docx(['# 1. Term', 'This agreement runs for three years from the effective date.', '# 2. Liability', 'Each party liability is capped at twelve months of fees.']))
  add('Stress_RFP/01 Legal/Archive 2025/MSA.docx', docx(['# 1. Term', 'This agreement runs for two years from the effective date.', '# 2. Liability', 'Each party liability is capped at six months of fees.']))
  add('Stress_RFP/02 Technical/Security whitepaper.pdf', pdf([
    ['Security whitepaper', 'Page one covers the overview of our controls.'],
    ['Encryption', 'All customer data is encrypted at rest with AES-256 and in transit with TLS 1.3.'],
    ['Residency', 'Primary storage is in the Frankfurt region and backups never leave the European Union.'],
    null,
    ['Incident response', 'Customers are told within 24 hours of a confirmed security incident.', 'The on-call rota is published to named customer contacts.'],
    ['Appendix', 'Penetration tests run twice a year by an independent firm.'],
  ]))
  add('Stress_RFP/02 Technical/Requirements.xlsx', await messyBook())
  add('Stress_RFP/02 Technical/Archive/Requirements.csv', t('ID,Area,Requirement,Priority\nOLD-1,Security,"Vendor must support SSO, SAML or OIDC",Mandatory\nOLD-2,Support,Weekend phone support,Low\n'))
  add('Stress_RFP/03 Presentations/Kickoff/Deck.pptx', readFileSync(new URL('./sample-deck.pptx', import.meta.url)))
  add('Stress_RFP/03 Presentations/Archive/Deck.pptx', reorderedDeck())
  add('Stress_RFP/04 Notes/Readme.md', t('# Reading order\nStart with the main RFP, then the addendum.\n\n## 2.1 Contacts\nSend questions to the procurement desk only.\n'))
  add('Stress_RFP/04 Notes/Archive/Readme.md', t('# Reading order\nThis older note is out of date.\n\n## 2.1 Contacts\nOld contact rules no longer apply.\n'))
  add('Stress_RFP/04 Notes/call-notes.txt', t('Call with the buyer on 3 December.\nThey stressed that references from similar sized firms count.\n'))

  // 150 small notes in nested folders; every tenth is called "Notes.txt", so the name repeats across many folders
  for (let i = 1; i <= 150; i++) {
    const dir = `Stress_RFP/90 Filler/batch ${String(Math.ceil(i / 10)).padStart(2, '0')}/${i % 2 ? 'a' : 'b'}`
    const name = i % 10 === 0 ? 'Notes.txt' : `filler-${String(i).padStart(3, '0')}.${i % 3 ? 'txt' : 'md'}`
    add(`${dir}/${name}`, t(`# Filler note ${i}\nNote number ${i} records routine item ${i * 7} for the evaluation file, nothing to act on.\n`))
  }
  return f
}

export async function stressZip(): Promise<Uint8Array> {
  return zipSync(Object.fromEntries((await buildStressPackage()).map((x) => [x.path, x.bytes])))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] ?? fileURLToPath(new URL('./Stress_Package.zip', import.meta.url))
  writeFileSync(out, await stressZip())
  console.log(`wrote ${out}`)
}
