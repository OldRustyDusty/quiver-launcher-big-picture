/**
 * Discover's rows (discover-rows.ts): New in the catalog first, and in View options a list where each row is hidden,
 * shown again and moved up or down, with Reset to default. With every row hidden, the grid alone.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(() => stop());

test("Discover's rows are hidden, moved and reset from View options", async () => {
  const s = await openApp({});
  const { page } = s;
  try {
    await page.getByRole("button", { name: "Discover" }).first().click();
    await page.locator(".discover section.shelf").first().waitFor();
    const shelves = () => page.locator(".discover > section.shelf").evaluateAll((all) => all.map((el) => el.getAttribute("aria-label")));
    const usual = await shelves();
    assert.deepEqual(usual.slice(0, 3), ["New in the catalog", "Players say it runs well", "Just updated"]);

    await page.locator(".browse-tools").getByRole("button", { name: "View options" }).click();
    const list = page.locator(".view-panel .discover-row-list");
    await list.waitFor();
    assert.equal(await list.getByRole("button", { name: "Move Featured apps up" }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Reset to default" }).count(), 0);

    // Hidden: gone from the page, still in the list.
    await list.getByRole("checkbox", { name: "Players say it runs well" }).uncheck();
    await s.until(async () => !(await shelves()).includes("Players say it runs well"));
    await list.getByRole("checkbox", { name: "Featured apps" }).uncheck();

    // Moved: Just updated over New in the catalog, the focus staying on its button.
    await list.getByRole("button", { name: "Move Just updated up" }).click();
    await list.getByRole("button", { name: "Move Just updated up" }).click();
    await s.until(async () => (await shelves())[0] === "Just updated");
    assert.equal((await shelves())[1], "New in the catalog");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Move Just updated up");

    // The panel shut and opened again: as it was left.
    await page.keyboard.press("Escape");
    await page.locator(".view-panel").waitFor({ state: "detached" });
    await page.locator(".browse-tools").getByRole("button", { name: "View options" }).click();
    assert.equal(await list.getByRole("checkbox", { name: "Players say it runs well" }).isChecked(), false);

    // Shut and its button pressed again at once, as it slides out: it stays open, the press not lost to the closing.
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      document.querySelector(".browse-tools button[aria-label='View options']").click();
    });
    await page.waitForTimeout(400);
    assert.equal(await list.count(), 1, "View options open after Escape and its button at once");

    // Every row hidden: the grid alone.
    for (const box of await list.getByRole("checkbox").all()) await box.uncheck();
    await page.locator(".discover").waitFor({ state: "detached" });
    await s.until(async () => (await page.locator("article[data-slug]").count()) > 0);

    await page.getByRole("button", { name: "Reset to default" }).click();
    await page.locator(".discover section.shelf").first().waitFor();
    assert.deepEqual(await shelves(), usual);
  } finally {
    await s.close();
  }
});
