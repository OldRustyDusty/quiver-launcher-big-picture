# Quiver Launcher — Agent Guide

Deterministic checks enforce types, lint, dead code, IPC parity, CSS performance, i18n catalogs, and Rust Clippy. This file only maps the repository, verification loop, and non-automatable conventions.

## Repository Map

- `apps/launcher/src/` — React 19 + TypeScript UI (`native.ts` is the sole Tauri IPC wrapper; `store.tsx` holds app state).
- `apps/launcher/src-tauri/src/` — Rust Tauri v2 backend (`lib.rs` registers all `#[tauri::command]` handlers; `move_journal.rs`, `install.rs`, `saves.rs`, `sync_folder.rs`, `cache.rs` handle filesystem durability and installs).
- `apps/installer/` — Custom Windows WebView2 installer/uninstaller (Rust).
- `packages/api/`, `packages/ui/`, `packages/i18n/` — Shared packages consumed by `quiverlauncher.com` via the `launcher/` git submodule. Keep API/DTO shapes and exports backwards-compatible with `quiverlauncher.com/convex/launcherContract.test.ts`.
- `e2e/` — Playwright WebKit E2E (`e2e/web/*.test.js` using `e2e/mock-api.js` and `e2e/stand-in.js`), Chromium restyle perf budget (`e2e/perf.test.js`), mobile layout (`e2e/phone.test.js`), and live native WebdriverIO (`e2e/live.test.js`).

## Binding Docs & Project Skills

Read the relevant doc/skill before modifying its domain:
- Product, voice, and UI tokens: `PRODUCT.md`, `DESIGN.md`, `.impeccable/design.json`, `CONTRIBUTING.md`.
- Domain architecture docs: `docs/ui-performance.md`, `docs/cloud-saves.md`, `docs/sync-folder.md`, `docs/providers.md`, `docs/usage-data.md`, `docs/test-control.md`.
- Project skills in `.claude/skills/`:
  - `ui-design` — **before designing, changing, or reviewing any UI, layout, or component** (restraint rules + live visual screenshot loop via `docs/test-control.md`).
  - `ui-performance` — before touching CSS, cards, library rendering, or `spatial.ts`.
  - `tauri-ipc-change` — when adding, renaming, or changing a Tauri command.
  - `e2e-web-testing` — when adding or debugging Playwright WebKit tests.
  - `cross-repo-shared-packages` — when changing `packages/api`, `packages/ui`, or `packages/i18n`.

## Verification Commands

Run the fast loop after edits and the full loop before opening a PR:

```sh
# Fast loop (< 20s): typecheck + ESLint + Knip + Vitest (includes IPC parity & property tests)
pnpm verify:fast

# Full pre-PR loop: fast loop + Lingui extract check + Rust Clippy + Rust tests + Vite build
pnpm verify

# Windows installer Rust checks (when touching apps/installer/)
pnpm cargo:clippy:installer && pnpm cargo:test:installer

# End-to-end suites (build web bundle first with `pnpm build:web` and set QUIVER_E2E_DIST=1 for speed)
pnpm e2e:web
PERF_PRINT=1 pnpm e2e:perf
pnpm e2e:phone
```

## Non-Obvious Invariants

- **Tailwind CSS v4 & Shared UI First (`packages/ui/src/`, `@quiverlauncher/ui/theme.css`)**:
  - **Always style new and edited UI with Tailwind CSS v4** using the shared semantic tokens from `packages/ui/src/theme.css` (`bg-bg`, `bg-panel`, `bg-card`, `bg-field`, `border-line`, `text-strong`, `text-muted`, `text-accent`, etc.). Do **not** create new `.css` files or grow legacy `apps/launcher/src/app.css` — ESLint (`no-restricted-imports` for `*.css`) and `apps/launcher/src/css-performance.test.ts` (strict CSS file allowlist + line ceiling) enforce this mechanically.
  - **Build reusable UI in `packages/ui/src/` by default**: Check `packages/ui/README.md` first for existing shared exports. Whenever creating or substantially updating any UI component that can be shared with `quiverlauncher.com` (cards, badges, scores, KPI strips, app facts/hero, releases timeline/filters, player feedback/reviews, discussions, ways-to-play rows, media galleries, AI-use disclosures, shared dialogs/controls), implement it as a pure self-contained Tailwind v4 component in `packages/ui/src/` (enforced by `packages/ui/src/self-contained.test.ts`; never import Tauri IPC or app store inside `packages/ui`) and consume it from both repos via `@quiverlauncher/ui`.
- **Privacy & telemetry (`apps/launcher/src/telemetry.ts`)**: Never send raw local paths, usernames, or app directories to Sentry or analytics; keep `scrubEvent` / `scrubValue` coverage in `telemetry.test.ts`.
- **Crash-safe state writes (`apps/launcher/src-tauri/src/lib.rs`, `move_journal.rs`)**: Persist state files atomically with `sync_all()` before rename, especially before `delete_moved` removes retired app folders.
- **Portable relative paths (`apps/launcher/src-tauri/src/portable_paths.rs`)**: Auto-relativize on save (`"."` / `"./..."`) ONLY for paths inside the portable root folder so moving a portable Quiver folder never breaks external same-drive files (e.g. Music or OneDrive). Keep read-time support for hand-edited `".."`, `"../..."`, and Windows `"/..."` paths.
- **Strings & i18n**: Wrap user-facing UI strings in Lingui macros (`t`, `Trans`, `plural`) and run `pnpm --filter @quiverlauncher/i18n extract` (verified by `pnpm i18n:check`).
- **Don't relax budgets or contract tests**: Fix the root cause instead of raising budgets in `e2e/perf.test.js` or bypassing `src/ipc-contract.test.ts` / `src/css-performance.test.ts`.
