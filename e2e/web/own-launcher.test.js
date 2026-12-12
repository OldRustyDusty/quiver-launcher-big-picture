/**
 * A port with its own setup file can start past its own launcher window. "Open app's launcher", on its page and its
 * card's menu, starts it with that window (Play's way, without what skips it). That's what Play does by default; Settings and its
 * Launch options can make Play go straight in, and the button then opens the window. What it's started with is lib.rs's, with its own tests; here the
 * launch call's `ownLauncher` is what the page decides.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { openApp } from "./app.js";
import { installed } from "./controller.js";

const launched = (page) => page.evaluate(() => window.__calls.filter((c) => c.cmd === "launch").map((c) => c.args.launch));

async function openPage(page) {
  await page.locator('article[data-slug="test-port"]').first().hover();
  await page.locator('article[data-slug="test-port"] .card-open').first().click(); // A click on the card opens its page (its info button only shows when a click plays it).
  await page.locator(".app-actions").first().waitFor();
}

test("set to go straight in, Play does, and Open app's launcher opens the app's own window", async () => {
  const own = await openApp({ state: { ...installed, portSetup: ["test-port"], settings: { openOwnLauncher: false } } });
  try {
    const { page } = own;
    await openPage(page);
    await page.getByRole("button", { name: "Play", exact: true }).first().click();
    await page.getByRole("button", { name: "Open app's launcher" }).click();
    await page.waitForFunction(() => window.__calls.filter((c) => c.cmd === "launch").length === 2);
    const [play, window] = await launched(page);
    assert.equal(play.ownLauncher, false);
    assert.equal(window.ownLauncher, true);
    assert.equal(
      await page.evaluate(() => window.__calls.filter((c) => c.cmd === "port_prepare_needed").length),
      2,
      "Quiver's own setup step is looked at either way",
    );
    // The card's menu has it too.
    await page.keyboard.press("Escape");
    await page.locator('article[data-slug="test-port"]').first().click({ button: "right" });
    // Under More, which holds the rest of its items.
    await page.getByRole("menuitem", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Open app's launcher" }).waitFor();
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("by default Play opens the app's own launcher, and the button goes straight in", async () => {
  const own = await openApp({ state: { ...installed, portSetup: ["test-port"] } });
  try {
    const { page } = own;
    await openPage(page);
    await page.getByRole("button", { name: "Play", exact: true }).first().click();
    await page.getByRole("button", { name: "Go straight into the app" }).click();
    await page.waitForFunction(() => window.__calls.filter((c) => c.cmd === "launch").length === 2);
    const [play, straight] = await launched(page);
    assert.equal(play.ownLauncher, true);
    assert.equal(straight.ownLauncher, false);
  } finally {
    await own.close();
  }
});

test("an app's Launch options choice wins over Settings, and is saved with it", async () => {
  const own = await openApp({ state: { ...installed, portSetup: ["test-port"] } });
  try {
    const { page } = own;
    await openPage(page);
    await page.getByRole("tab", { name: "Manage" }).click();
    await page.getByRole("button", { name: "Launch options" }).click();
    const choice = page.locator("form.launch-options select").filter({ has: page.locator('option[value="own"]') });
    assert.match(await choice.locator('option[value=""]').innerText(), /Use my default \(open the app's own launcher first\)/);
    await choice.selectOption("straight");
    await page.locator("form.launch-options").getByRole("button", { name: "Save" }).click();
    assert.equal(await page.evaluate(() => window.__files.installs["entry_test-port"].launch?.ownLauncher), false);
    await page.getByRole("button", { name: "Play", exact: true }).first().click();
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === "launch"));
    assert.equal((await launched(page))[0].ownLauncher, false);
    await page.getByRole("button", { name: "Open app's launcher" }).waitFor();
  } finally {
    await own.close();
  }
});

test("an app without its own setup file has no launcher window to choose", async () => {
  const own = await openApp({ state: { ...installed } });
  try {
    const { page } = own;
    await openPage(page);
    await page.getByRole("button", { name: "Play", exact: true }).first().click();
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === "launch"));
    assert.equal((await launched(page))[0].ownLauncher, false, "Settings changes nothing for it");
    assert.equal(await page.getByRole("button", { name: "Open app's launcher" }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Go straight into the app" }).count(), 0);
  } finally {
    await own.close();
  }
});
