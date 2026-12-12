---
name: cross-repo-shared-packages
description: Use when modifying anything under `packages/api`, `packages/ui`, or `packages/i18n`, which are consumed by both `quiver-launcher` and `quiverlauncher.com` via the `launcher/` submodule.
---

# Changing Shared Packages Safely

`quiverlauncher.com` consumes `@quiverlauncher/api`, `@quiverlauncher/ui`, and `@quiverlauncher/i18n` directly through its `launcher/` git submodule.

## Checklist

1. **No app imports**: ESLint forbids `packages/**` from importing `apps/**`.
2. **Preserve DTO compatibility**: When adding, renaming, or changing fields in `packages/api/src/index.ts`, check `quiverlauncher.com/convex/launcherContract.test.ts` (which enforces exact compile-time parity with Convex DTOs).
3. **CSS performance & standards**: Changes to `packages/ui/src/catalog.css` or `controls.css` are checked by `apps/launcher/src/css-performance.test.ts` and `quiverlauncher.com/scripts/check-standards.mjs`.
4. **Catalog strings**: If you change translatable strings in `packages/ui` or `packages/i18n`, run `pnpm --filter @quiverlauncher/i18n extract` and verify `pnpm i18n:check`.

## Verify

```sh
pnpm verify:fast
pnpm i18n:check
# If quiverlauncher.com is checked out beside this repo:
pnpm --dir ../quiverlauncher.com exec vitest run convex/launcherContract.test.ts
```
