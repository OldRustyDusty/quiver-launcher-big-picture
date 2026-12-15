---
name: cross-repo-shared-packages
description: Use when modifying anything under `packages/api`, `packages/ui`, or `packages/i18n`, which are consumed by both `quiver-launcher` and `quiverlauncher.com` via the `launcher/` submodule.
---

# Changing Shared Packages Safely

`quiverlauncher.com` consumes `@quiverlauncher/api`, `@quiverlauncher/ui`, and `@quiverlauncher/i18n` directly through its `launcher/` git submodule, and scans `launcher/packages/ui/src` with Tailwind CSS v4 (`@source "../launcher/packages/ui/src";` + `@import "@quiverlauncher/ui/theme.css";`).

## Default Rule: Share Tailwind v4 UI Components First

Whenever creating or substantially updating a UI component for either Quiver Launcher or `quiverlauncher.com` that applies to both surfaces (cards, KPI strips, releases timeline/filters, player feedback/reviews, discussions, hero/facts rails, ways-to-play rows, media galleries, AI-use disclosures, dialogs/controls):

1. **Put the pure Tailwind v4 presentation component in `packages/ui/src/`** and export it in `packages/ui/package.json`.
2. **Use Tailwind CSS v4 + `@quiverlauncher/ui/theme.css` semantic tokens** (`bg-bg`, `bg-panel`, `bg-card`, `bg-field`, `border-line`, `text-strong`, `text-muted`, `text-accent`, `text-green`, `text-minor`, `text-caution`, `text-danger`) — never raw hex codes or legacy CSS monolith additions.
3. **Keep `packages/ui` pure**: Inject data, navigation links/callbacks, and action slots via props or thin adapters — never import Tauri IPC, `apps/launcher/src/store.tsx`, or Convex hooks inside `packages/ui`.

## Checklist

1. **No app imports**: ESLint forbids `packages/**` from importing `apps/**`.
2. **Preserve DTO compatibility**: When adding, renaming, or changing fields in `packages/api/src/index.ts`, check `quiverlauncher.com/convex/launcherContract.test.ts` (which enforces exact compile-time parity with Convex DTOs).
3. **CSS performance & standards**: Changes to `packages/ui/src/catalog.css`, `controls.css`, or `theme.css` are checked by `apps/launcher/src/css-performance.test.ts` and `quiverlauncher.com/scripts/check-standards.mjs`.
4. **Catalog strings**: If you change translatable strings in `packages/ui` or `packages/i18n`, run `pnpm --filter @quiverlauncher/i18n extract` and verify `pnpm i18n:check`.

## Verify

```sh
pnpm verify:fast
pnpm i18n:check
# If quiverlauncher.com is checked out beside this repo:
pnpm --dir ../quiverlauncher.com exec vitest run convex/launcherContract.test.ts
```
