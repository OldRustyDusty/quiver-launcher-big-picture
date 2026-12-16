/**
 * Guards @quiverlauncher/ui so every shared component stays self-contained across
 * both Quiver Launcher and quiverlauncher.com:
 * - No new hand-written .css files inside packages/ui/src/ (use Tailwind v4 utilities).
 * - No app-only CSS classes (such as launcher-only `.quiet-select`) inside shared TSX.
 * - No Tailwind color token names that collide with semantic `.text-*` classes (e.g. `--color-button` -> `.text-button`).
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC_DIR = import.meta.dirname;
const ALLOWED_CSS = ["catalog.css", "controls.css", "fonts.css", "theme.css", "tokens.css"];
const FORBIDDEN_APP_CLASSES = ["quiet-select", "quiet-select-icon", "detail-bar", "library-split", "settings-pane"];

describe("@quiverlauncher/ui self-containment", () => {
  it("keeps the CSS allowlist strict (no new component stylesheets)", () => {
    const cssFiles = readdirSync(SRC_DIR)
      .filter((f) => f.endsWith(".css"))
      .sort();
    expect(cssFiles).toEqual(ALLOWED_CSS);
  });

  it("never references launcher-only CSS classes inside shared TSX components", () => {
    const tsxFiles = readdirSync(SRC_DIR).filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"));
    const hits: string[] = [];
    for (const file of tsxFiles) {
      const content = readFileSync(resolve(SRC_DIR, file), "utf8");
      for (const cls of FORBIDDEN_APP_CLASSES) {
        if (new RegExp(`(?<![\\w-])${cls}(?![\\w-])`).test(content)) {
          hits.push(`${file} references app-only class "${cls}"`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("never defines --color-button in theme.css (which would collide with .text-button)", () => {
    const theme = readFileSync(resolve(SRC_DIR, "theme.css"), "utf8");
    expect(theme).not.toMatch(/--color-button(?:-hover)?\s*:/);
    expect(theme).toMatch(/--background-color-button\s*:/);
  });
});
