// Small pieces every screen shares.
import type { ReactNode } from 'react'
import type { Source } from './api.ts'

export type Tone = 'grey' | 'amber' | 'green' | 'red' | 'violet' | 'blue'
export const Chip = ({ tone = 'grey', children }: { tone?: Tone; children: ReactNode }) => <span className={`chip ${tone}`}>{children}</span>

/** Initials in a circle, e.g. "Person B" -> PB. Decorative: the name is always printed next to it. */
export const Avatar = ({ name }: { name: string }) => (
  <span className="avatar" aria-hidden="true">
    {name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
  </span>
)

/**
 * Where a fact came from. Shows the location ("RFP §5.1", "App B · 4. Technology and Security · row 5");
 * tapping it opens the exact quote from the file. A quote the pipeline could not find in the file is marked unverified.
 */
export function Src({ src }: { src: Source[] }) {
  if (!src.length) return null
  return (
    <details className="src">
      <summary>
        {src.map((s) => s.where).join(' · ')}
        {src.some((s) => !s.ok) && <span className="bad"> · unverified</span>}
      </summary>
      {src.map((s, i) => (
        <blockquote key={i}>
          “{s.quote}” <span className="muted">· {s.where}</span>
          {!s.ok && <span className="bad"> · this quote was not found at that location</span>}
        </blockquote>
      ))}
    </details>
  )
}

/** The white bar at the top of both screens. `children` sits after the Orbit mark; put a <span className="grow" /> to push items right. */
export const TopBar = ({ children }: { children: ReactNode }) => (
  <header className="topbar">
    <a className="brand" href="#/" style={{ color: 'inherit', textDecoration: 'none' }}>Orbit</a>
    {children}
  </header>
)
