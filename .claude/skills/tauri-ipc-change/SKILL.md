---
name: tauri-ipc-change
description: Use when adding, removing, renaming, or changing arguments/return shapes of any Tauri command between Rust (`src-tauri`) and TypeScript (`native.ts`).
---

# Changing the Tauri IPC Boundary

All three sides of the IPC seam must stay in lockstep:

1. **Rust handler (`apps/launcher/src-tauri/src/`)**: Implement the `#[tauri::command]` function and register it in `tauri::generate_handler![...]` in `apps/launcher/src-tauri/src/lib.rs`.
2. **TypeScript wrapper (`apps/launcher/src/native.ts`)**: Add or update the typed `invoke<ReturnType>("command_name", { ... })` method here. ESLint forbids importing `invoke` from `@tauri-apps/api/core` anywhere else in `apps/launcher/src/`.
3. **E2E stand-in (`e2e/stand-in.js`)**: If web E2E tests exercise the command (or need a non-null response), add or update its handler inside `const answers = { ... }`. Remove stale mocks when deleting commands.
4. **Trace option forwarding**: When adding an optional field to an options object passed from UI → store → `native.ts` → Rust, inspect every intermediate wrapper so no manually constructed object drops the new field.

## Verify

```sh
pnpm --filter @quiver/launcher exec vitest run src/ipc-contract.test.ts
pnpm typecheck
pnpm lint
pnpm cargo:clippy
pnpm cargo:test
```
