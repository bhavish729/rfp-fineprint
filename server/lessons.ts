// The third loop: an AE's past fact corrections become a short block of guidance for reading their next package.
// Only this user's rows are ever read. The text is untrusted: it steers where to look, never what counts as verified.
import { all } from './db.ts'

export const MAX_LESSONS = 15 // all lessons in one prompt
export const MAX_POSITIVE = 3 // of those, "this was right" examples
const MAX_LINE = 220
const MAX_HINTS = 5
export type Lessons = { lines: string[]; hints: string[] }

/** One line, no control characters, no newline that could pose as a new instruction, cut to n. */
const clean = (s: unknown, n: number) => {
  const t = String(s ?? '').replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim()
  return t.length > n ? t.slice(0, n - 1) + '…' : t
}
const said = (snap: any): string => {
  const f = snap.fact ?? {}
  const text = f.text ?? f.name ?? f.criterion ?? f.label ?? f.topic ?? f.task ?? f.id ?? snap.quote
  return clean(f.when?.as_written ? `${text} (${f.when.as_written})` : text, 90)
}

export function lessonsFor(userId: number): Lessons {
  const rows = all<{ verdict: string; right_locator: string | null; note: string | null; snapshot: string }>(
    'SELECT verdict, right_locator, note, snapshot FROM fact_feedback WHERE user_id = ? ORDER BY id DESC LIMIT 200', userId)
  const lines: string[] = []
  const hints: string[] = []
  let positive = 0
  for (const r of rows) {
    if (lines.length >= MAX_LESSONS) break
    const snap = JSON.parse(r.snapshot)
    if (snap.kind === 'chat') continue // feedback on a chat answer says nothing about how the package was read
    const kind = snap.kind, note = clean(r.note, 120), right = clean(r.right_locator, 80), where = clean(snap.where, 80)
    let line: string
    if (r.verdict === 'correct') {
      if (positive >= MAX_POSITIVE) continue
      positive++
      line = `Right, keep doing this: ${kind} "${said(snap)}" cited at ${where}`
    } else if (r.verdict === 'wrong_value') line = `Wrong value for a ${kind}: we said "${said(snap)}"${note ? `; AE note: ${note}` : ''}`
    else if (r.verdict === 'wrong_place') {
      line = `Wrong place for a ${kind}: we cited ${where}${right ? `; it really is at ${right}` : ''}${note ? `; AE note: ${note}` : ''}`
      if (hints.length < MAX_HINTS) hints.push(clean(`${right} ${said(snap)}`, 120))
    } else {
      line = `Missing, we left out: ${note}`
      if (hints.length < MAX_HINTS) hints.push(note)
    }
    if (!lines.includes(clean(line, MAX_LINE))) lines.push(clean(line, MAX_LINE))
  }
  return { lines, hints: [...new Set(hints.filter((h) => h.length > 3))] }
}
