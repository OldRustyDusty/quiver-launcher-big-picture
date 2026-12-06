/**
 * The files a port's own setup step needs are found when its page opens, not only once Play is pressed: Play says
 * "Set up and play" from the start, and the page asks for the file.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { openApp } from "./app.js";
import { installed } from "./controller.js";

const game = { id: "game", label: "Your copy of the game", help: null, folder: false, orFolder: false, asGiven: false, extensions: ["xci"] };

test("an installed port that needs the player's game says Set up and play before Play is pressed", async () => {
  const own = await openApp({ state: { ...installed, portSetup: ["test-port"], portMissing: { "test-port": [game] } } });
  try {
    const { page } = own;
    await page.locator('article[data-slug="test-port"]').first().hover();
    await page.locator('article[data-slug="test-port"] .tile-info').first().click();
    await page.locator(".app-actions").first().waitFor();
    await page.getByRole("button", { name: "Set up and play" }).first().waitFor();
    assert.equal(await page.evaluate(() => window.__calls.filter((c) => c.cmd === "launch" || c.cmd === "port_prepare").length), 0, "nothing was started");
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});
