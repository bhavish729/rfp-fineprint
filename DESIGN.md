# Design system

One system for every screen. The values live in `web/tailwind.css` (`:root`); components are shadcn/ui in `web/components/ui/`. Nothing else defines colour, type or radius.

Generated with Foundry (hifoundry.vercel.app) on 2026-12-16: primary `#2563EB`, industry SaaS, soft corners. Foundry's free demo shows the system but does not export files, so the previewed values were entered by hand. Where a generated shade fails 4.5:1 for text (the 500 steps on white), the next darker step is used.

## Colour

| Role | Token | Value | Use |
|---|---|---|---|
| Page | `--background` / `--foreground` | `#f7f7f8` / `#232325` | Page ground and text |
| Surface | `--card` | `#fff` | Cards, the dates block, the assistant pane |
| Quiet | `--muted` / `--muted-foreground` | `#efeff0` / `#5f6268` | Secondary text, chips, hovers |
| Line | `--border`, `--input` | `#dcdddf`, `#c4c6ca` | Borders and field outlines |
| Brand | `--primary` | `#1854d8` | Primary buttons, links, the score bar, focus ring |
| Red | `--destructive`; `--danger` / `--danger-foreground` | `#c92a2a`; `#fde8e8` / `#9b1c1c` | Due within a week; documents disagree; errors |
| Amber | `--warning` / `--warning-foreground`, `--warning-strong` | `#fdefd8` / `#8a4b08`, `#f69e23` | Due within three weeks; needs a check; unassigned |
| Green | `--success` / `--success-foreground` | `#dcf7e7` / `#136b3a` | Met, approved, verified |
| Blue tint | `--info` / `--info-foreground` | `#e7ecf8` / `#193b85` | Deal Desk, in progress |
| Violet | `--learned` / `--learned-foreground` | `#eae7f8` / `#3418af` | Legal; anything that came from the reader's own preferences |
| Mark | `--highlight` | `#f1f39b` | The quoted words in the source viewer; the ring on what the chat points at |

Rules:
- Each colour means one thing. Do not use red, amber or green for decoration.
- No solid red blocks. Red appears only as a tint or a chip (due within a week, documents disagree). The contact rule is a plain card with an amber warning icon (owner's call, 2026-12-16).
- Countdowns use one rule everywhere: red within 7 days, amber within 21, grey after.
- No large black or blue panels (owner's call, 2026-12-16).

## Type

Inter, then the system sans. Body 14px; page title 24px bold; block titles 14px semibold; big figures 24px bold (48px for days left). Weights 400, 500, 600, 700. Numbers in columns use tabular figures.

## Shape and space

Radius 8px (`--radius`), 12px for cards, full for pills and tabs. Spacing on a 4px scale. Shadows are small and soft; no coloured glows.

## Controls

Buttons are 44px tall on a phone and 32px on a laptop on the brief and its assistant. Primary = filled brand; everything else = outline or ghost. Icon-only buttons carry a label for screen readers and a tooltip.

## Deal logo

A deal's logo is the generated initials tile (`Logo` in `web/Dashboard.tsx`), the same on the dashboard and on its brief. The packages carry no logo files.
