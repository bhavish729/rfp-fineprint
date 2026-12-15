import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { expandUploads, parseCsv, parsePackage, parsePptx, parseText } from './parse.ts'

const zip = { name: 'Acme_Co_RFP.zip', bytes: readFileSync(new URL('../fixtures/Acme_Co_RFP.zip', import.meta.url)) }

test('Acme package: files, sections, tabs and rows are addressed correctly', async () => {
  const { files, skipped } = expandUploads([zip, { name: '../../evil.exe', bytes: new Uint8Array(1) }])
  assert.equal(files.length, 4) // __MACOSX copies are dropped
  assert.equal(skipped.length, 1) // unsupported type is reported, not read
  const p = await parsePackage(files)
  const by = (role: string) => p.find((f) => f.role === role)!
  assert.deepEqual(p.map((f) => f.label).sort(), ['Addendum', 'App B', 'App C', 'RFP'])

  const b = by('requirements')
  assert.equal(b.tabs.length, 8)
  assert.equal(b.requirements.length, 118) // the Instructions example row is not a requirement
  assert.deepEqual(
    b.requirements.filter((r) => r.priority === 'Mandatory').map((r) => `${r.id} ${b.chunks[r.chunk].loc}`),
    [
      'AI-4 3. AI Capabilities · row 6',
      'TS-1 4. Technology and Security · row 3',
      'TS-3 4. Technology and Security · row 5',
      'TS-8 4. Technology and Security · row 11',
      'TS-12 4. Technology and Security · row 16',
    ],
  )
  assert.equal(b.requirements.find((r) => r.id === 'TS-5')!.priority, 'High')

  const ct1 = by('pricing').chunks.find((c) => c.text.startsWith('CT-1 |'))!
  assert.equal(ct1.loc, '2. Commercial Terms · row 3')
  assert.match(by('main').chunks.find((c) => c.loc === '§5.1')!.text, /Proposals due \(Closing Date\) \| December 4, 2026, 5:00 PM ET/)
  assert.match(by('addendum').chunks.find((c) => c.loc === '§1')!.text, /December 11, 2026, 5:00 PM ET/)
})

const enc = (s: string) => new TextEncoder().encode(s)

test('Markdown and text: cited by heading, or by line numbers when there is none', () => {
  const md = parseText(enc('﻿# Overview\nIntro\n\n## 2.1 Key dates\nDue December 11, 2026\n\n3. Scoring\nWeights sum to 100\n2026 is the contract year.\n'))
  assert.deepEqual(md.map((c) => c.loc), ['"Overview"', '§2.1', '§3'])
  assert.match(md[2].text, /2026 is the contract year/) // a sentence that starts with a number is not a heading
  assert.deepEqual(parseText(enc('a note\nwith two lines\n')), [{ loc: 'lines 1-2', text: 'a note\nwith two lines' }])
  const long = parseText(enc(Array.from({ length: 70 }, (_, i) => `line ${i + 1}`).join('\n') + '\n\nafter the gap\n'))
  assert.deepEqual(long.map((c) => c.loc), ['lines 1-70', 'lines 72-72'])
})

test('CSV: quoted cells, row numbers, and buyer priority labels', () => {
  const { chunks, requirements } = parseCsv(enc('ID,Area,Requirement,Priority\r\nX-1,Security,"Data stays in EU, always",Mandatory\r\nX-2,AI,"He said ""no""",High'))
  assert.equal(chunks[1].loc, 'row 2')
  assert.equal(chunks[1].text, 'X-1 | Security | Data stays in EU, always | Mandatory')
  assert.deepEqual(requirements.map((r) => `${r.id} ${r.priority} ${chunks[r.chunk].loc}`), ['X-1 Mandatory row 2', 'X-2 High row 3'])
  assert.equal(requirements[1].text, 'He said "no"')
})

test('PowerPoint: text and tables per slide, numbered in deck order', () => {
  // sample-deck.pptx was written by the pptxgenjs library, not exported from PowerPoint itself
  const deck = readFileSync(new URL('../fixtures/sample-deck.pptx', import.meta.url))
  const slides = parsePptx(deck)
  assert.deepEqual(slides.map((s) => s.loc), ['slide 1', 'slide 2', 'slide 3'])
  assert.match(slides[0].text, /Proposals due December 11, 2026, 5:00 PM ET/)
  assert.match(slides[1].text, /Criterion \| Weight\nFunctional fit \| 25%/)
  assert.equal(slides[2].text, 'Mandatory: EU data stays in the EU') // two text runs join into one line

  // move the last slide to the front: numbering must follow the deck, not the slideN.xml file names
  const parts = unzipSync(deck)
  const pres = strFromU8(parts['ppt/presentation.xml'])
  const ids = pres.match(/<p:sldId [^>]*\/>/g)!
  parts['ppt/presentation.xml'] = strToU8(pres.replace(ids.join(''), [ids[2], ids[0], ids[1]].join('')))
  assert.match(parsePptx(zipSync(parts))[0].text, /^Mandatory:/)
})

test('a mixed zip: new types are read, old Office formats are reported', async () => {
  const z = zipSync({ 'brief.md': enc('# Scope\nx'), 'reqs.csv': enc('ID,Requirement,Priority\nA-1,Must do,Mandatory'), 'notes.txt': enc('hi'), 'old.doc': enc('x'), 'old.ppt': enc('x') })
  const { files, skipped } = expandUploads([{ name: 'pack.zip', bytes: z }])
  assert.deepEqual(files.map((f) => f.name).sort(), ['brief.md', 'notes.txt', 'reqs.csv'])
  assert.ok(files.every((f) => f.folder === ''))
  assert.equal(skipped.length, 2)
  assert.match(skipped.join(), /old Office format/)
  const p = await parsePackage(files)
  assert.deepEqual(p.map((f) => `${f.name} ${f.kind}`).sort(), ['brief.md text', 'notes.txt text', 'reqs.csv csv'])
  assert.equal(p.find((f) => f.kind === 'csv')!.requirements[0].priority, 'Mandatory')
})

test('zip folders are kept for display, same names in different folders stay apart, and ".." never survives', () => {
  const z = zipSync({ 'Pack/Legal/MSA.docx': enc('a'), 'Pack/Old/MSA.docx': enc('b'), '../../x/notes.txt': enc('c'), './top.md': enc('d') })
  const { files } = expandUploads([{ name: 'p.zip', bytes: z }])
  assert.deepEqual(files.map((f) => `${f.folder}|${f.name}`).sort(), ['Pack/Legal|MSA.docx', 'Pack/Old|MSA.docx', 'x|notes.txt', '|top.md'].sort())
})
