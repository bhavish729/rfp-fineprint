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
