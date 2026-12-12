/**
 * The files a port's own setup step needs are found when its page opens, not only once Play is pressed: Play says
 * "Set up and play" from the start, and the page asks for the file.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import { installed } from "./controller.js";

after(stop);

const game = { id: "game", label: "Your copy of the game", help: null, folder: false, orFolder: false, asGiven: false, extensions: ["xci"] };
const catalogCopy = { id: "catalog-copy", label: "Extracted game folder", kind: "folder", destination: "targets", accepted: [] };

test("an installed port that needs the player's game says Set up and play before Play is pressed", async () => {
  const own = await openApp({ state: { ...installed, portSetup: ["test-port"], portMissing: { "test-port": [game] } } });
  try {
    const { page } = own;
    await page.locator('article[data-slug="test-port"]').first().hover();
    await page.locator('article[data-slug="test-port"] .card-open').first().click(); // A click on the card opens its page (its info button only shows when a click plays it).
    await page.locator(".app-actions").first().waitFor();
    await page.getByRole("button", { name: "Set up and play" }).first().waitFor();
    // Avoids "Needs your Your copy of the game" when the port's label already starts with "Your".
    await page.locator(".own-copy-chip", { hasText: "Needs your copy of the game" }).waitFor();
    assert.equal(await page.evaluate(() => window.__calls.filter((c) => c.cmd === "launch" || c.cmd === "port_prepare").length), 0, "nothing was started");
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("recomplauncher.json wins over unlinked catalog setupFiles by default so only one setup chip appears", async () => {
  const own = await openApp({
    state: { ...installed, portSetup: ["test-port"], portMissing: { "test-port": [game] } },
    prepare: (api) => api.setEntry("test-port", { launcher: { folderName: "test-port", setupFiles: [catalogCopy] } }),
  });
  try {
    const { page } = own;
    await page.locator('article[data-slug="test-port"]').first().hover();
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.locator(".app-actions").first().waitFor();
    await page.locator(".own-copy-chip", { hasText: "Needs your copy of the game" }).waitFor();
    assert.equal(await page.locator(".own-copy-chip").count(), 1);
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("setupSource='catalog' shows only the catalog setupFile and skips recomplauncher.json prompts", async () => {
  const own = await openApp({
    state: { ...installed, portSetup: ["test-port"], portMissing: { "test-port": [game] } },
    prepare: (api) => api.setEntry("test-port", { launcher: { folderName: "test-port", setupSource: "catalog", setupFiles: [catalogCopy] } }),
  });
  try {
    const { page } = own;
    await page.locator('article[data-slug="test-port"]').first().hover();
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.locator(".app-actions").first().waitFor();
    await page.locator(".own-copy-chip", { hasText: "Needs your Extracted game folder" }).waitFor();
    assert.equal(await page.locator(".own-copy-chip").count(), 1);
    assert.equal(await page.evaluate(() => window.__calls.filter((c) => c.cmd === "port_prepare_missing").length), 0);
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});
