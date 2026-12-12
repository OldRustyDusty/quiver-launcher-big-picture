---
name: e2e-web-testing
description: Use when adding a new user-facing UI flow, button, dialog, or menu item in the launcher, or when writing or debugging Playwright WebKit E2E tests under `e2e/web/`.
---

# Writing & Running Launcher Web E2E Tests

Every new user-facing control, dialog, or flow should be exercised end-to-end from the real UI entry point under `e2e/web/`.

## How the Harness Works

- `e2e/mock-api.js` serves catalog, GitHub/GitLab, and account HTTP responses locally.
- `e2e/stand-in.js` injects `window.__TAURI_INTERNALS__` before page load (`standInForRust`), recording calls in `window.__calls` and opened URLs in `window.__opened`.
- Tests run via Node's built-in test runner (`node --test`) driving Playwright WebKit.

## Fast Iteration Loop

Build the static bundle once and run a single spec file instead of the full 4-shard suite:

```sh
pnpm build:web
QUIVER_E2E_DIST=1 node --test e2e/web/<spec>.test.js
```

Run the full web E2E suite before opening a PR:

```sh
pnpm build:web
QUIVER_E2E_DIST=1 pnpm e2e:web
```
