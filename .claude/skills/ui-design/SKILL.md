---
name: ui-design
description: Use before designing, changing, or reviewing any user-facing UI, layout, component, or CSS in Quiver Launcher (`apps/launcher/src/` or `packages/ui/`). Pairs Quiver's visual identity and structural restraint rules with mandatory live visual inspection (Dark, Light, TV, and narrow/phone views).
---

# Quiver Launcher UI & UX Design Craft

Before editing any layout, screen, or stylesheet:

1. Read `DESIGN.md` (especially **Structural & Restraint Rules**) and `PRODUCT.md`.
2. Read `.claude/skills/ui-performance/SKILL.md` before changing `app.css`, `catalog.css`, cards, or `spatial.ts`.
3. Never edit UI **blind** — visually verify every changed screen before concluding.

## Core Restraint Rules (Check Every Change Against These)

- **One Quiver everywhere**: Keep Quiver's own identity — Night Navy (`--bg`), Panel Navy (`--panel`), Quiver Sky (`--accent`) as the single light, Inter Variable, sentence-case warm player-first voice, and parity with `quiverlauncher.com`.
- **Max 1 level of panel nesting**: Never put a bordered box inside a bordered box inside a bordered box. Use 1px hairline dividers (`var(--line)`) inside one clean panel instead of stacking nested accordions.
- **Facts are text; actions are buttons**: Static metadata (`Version`, `Size`, `Developer`, `License`, `Platforms`) belongs in a crisp key-value list or metric strip—never styled like bordered clickable buttons.
- **One tab = one clear job**: Keep tabs focused and left-aligned under the header. Never cram 5+ unrelated sections into a single 3,000px scrolling tab.
- **Compact, high-signal hero**: Keep page headers calm and scannable (~220–260px on desktop) so primary content starts above the fold. Never float semi-opaque cards or carousels on top of hero artwork.
- **Guaranteed legibility over artwork (Dark & Light)**: Any text, icon, or topbar button over hero art must sit on a dark scrim or solid/frosted surface with WCAG AA contrast in **both** Dark and Light themes. Action buttons next to the primary CTA must be full opacity with clear hit targets—never faded `0.45` opacity icons floating over busy art.
- **Zero infinite animations**: No forever-floating bubbles, blinking dots, or auto-cycling cards. Motion only responds to user actions and respects `prefers-reduced-motion`.
- **One authored layout**: Prefer one clear, responsive layout over hidden right-click layout builders, draggable widget grids, or unimplemented greyed-out teaser UI.
- **Tailwind CSS v4 first, no new legacy CSS**: Style every new or edited component with Tailwind v4 utilities backed by `@quiverlauncher/ui/theme.css` semantic tokens (`bg-bg`, `bg-panel`, `bg-card`, `bg-field`, `border-line`, `text-strong`, `text-muted`, `text-accent`, etc.). Never append new styling rules to legacy `app.css` when Tailwind utilities cover it.
- **Share UI components by default in `packages/ui/src/` (`@quiverlauncher/ui`)**: Before creating a component under `apps/launcher/src/`, ask whether `quiverlauncher.com` renders (or should render) the same concept (cards, KPI strips, releases timeline/filters, reviews/feedback, discussions, ways-to-play, media gallery, AI-use, badges, controls). If yes, build it as a pure Tailwind v4 component in `packages/ui/src/` with data/callbacks passed via props (no Tauri IPC or Convex hooks inside `packages/ui`) and consume it from both repos.
- **No duplicate widgets across tabs**: Each piece of information has one home (don't repeat Media, Health, and promo cards in the sidebar of every tab).

## Mandatory Visual Verification Loop

Never claim a UI change looks good until you have **visually inspected real rendered screenshots** of every affected screen:

1. **Live native verification (preferred)** — start Quiver with test control (`docs/test-control.md`):
   ```pwsh
   $env:QUIVER_TEST_CONTROL_TOKEN = "quiver-local-review-token"
   pnpm dev
   ```
   Connect via MCP (`http://127.0.0.1:47812/mcp`) and run:
   - `ui_navigate` to the changed screen/tab
   - `ui_snapshot` — verify `scroll.overflowX === 0` and clean heading/control hierarchy
   - `screenshot` (`fullPage: true`) in **Dark** mode, **Light** mode (`ui_navigate({ theme: "light" })`), and narrow width (`launcher_window({ width: 960, height: 800 })`)
   - `read_logs` — verify zero console/page errors
2. **Phone & perf checks**:
   ```sh
   pnpm --filter @quiver/launcher test css-performance
   PERF_PRINT=1 pnpm e2e:perf
   pnpm e2e:phone
   ```
3. **Inspect every PNG with your own eyes (`read_file`)** and actively check for:
   - Illegible text or icons over artwork in Light *and* Dark themes
   - Overlapping elements or clipped focus rings
   - Awkward empty voids (e.g. stretched empty side columns)
   - Redundant/contradictory labels or duplicated status text
   - Horizontal overflow at 1920px, 1280px, and 390px
