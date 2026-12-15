// Where a verified quote sits in the raw chunk text. Matches the way the pipeline's verify() does (NFKC, curly quotes,
// dashes, whitespace, case), then maps back to raw offsets so the viewer highlights the real characters.
function fold(s: string) {
  let out = ''
  const at: number[] = [] // at[i] = raw index of out[i]
  for (let i = 0; i < s.length; i++) {
    let c = s[i].normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').toLowerCase()
    if (/^\s+$/.test(c)) {
      if (!out || out.endsWith(' ')) continue
      c = ' '
    }
    for (const ch of c) (out += ch), at.push(i)
  }
  return { out, at }
}

/** [start, end) in `text`, or null when the quote is not there. */
export function findQuote(text: string, quote: string): [number, number] | null {
  const q = fold(quote).out.trim()
  if (q.length < 3) return null
  const t = fold(text)
  const i = t.out.indexOf(q)
  return i < 0 ? null : [t.at[i], t.at[i + q.length - 1] + 1]
}

/** One character as verify() sees it; whitespace and the " | " that joins table cells in a chunk fold to nothing. */
const loose = (c: string) => (/[\s|]/.test(c) ? '' : c.normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').toLowerCase())

/**
 * Where a quote sits across separate pieces of rendered text (DOM text nodes, PDF text items, cells), which split
 * words and drop the separators a chunk has. Returns [piece, start, end) per piece touched, or [] when not found.
 * Spacing is ignored entirely, so a run split mid-word or a table read as "a | b" still matches.
 */
export function quoteRanges(pieces: string[], quote: string, from = 0): [number, number, number][] {
  const q = [...quote].map(loose).join('')
  if (q.length < 3) return []
  let out = ''
  const at: [number, number][] = []
  for (let p = from; p < pieces.length; p++)
    for (let i = 0; i < pieces[p].length; i++) for (const ch of loose(pieces[p][i])) (out += ch), at.push([p, i])
  const i = out.indexOf(q)
  if (i < 0) return []
  const ranges = new Map<number, [number, number]>()
  for (let k = i; k < i + q.length; k++) {
    const [p, c] = at[k]
    const r = ranges.get(p)
    ranges.set(p, r ? [r[0], c + 1] : [c, c + 1])
  }
  return [...ranges].map(([p, [s, e]]) => [p, s, e])
}

/** Wraps the quote in <mark class="hl"> inside `root`, searching from `after` (a heading or slide) when given. Returns the first mark. */
export function markQuote(root: HTMLElement, quote: string, after?: Node | null): HTMLElement | null {
  root.querySelectorAll('mark.hl').forEach((m) => m.replaceWith(...m.childNodes))
  root.normalize()
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walk.nextNode()) nodes.push(walk.currentNode as Text)
  let from = after ? nodes.findIndex((n) => after.contains(n) || !!(after.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING)) : 0
  if (from < 0) from = 0
  let hits = quoteRanges(nodes.map((n) => n.data), quote, from)
  if (!hits.length && from) hits = quoteRanges(nodes.map((n) => n.data), quote) // the heading guess was wrong; search the whole file
  let first: HTMLElement | null = null
  for (const [p, s, e] of hits.reverse()) {
    const r = document.createRange()
    r.setStart(nodes[p], s)
    r.setEnd(nodes[p], e)
    const m = document.createElement('mark')
    m.className = 'hl'
    r.surroundContents(m)
    first = m
  }
  return first
}
