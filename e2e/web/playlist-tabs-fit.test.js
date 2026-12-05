/**
 * The library's tabs and playlists along the top, fitted to the room beside the search: those that don't fit go in a
 * More menu, which names the open playlist when it's one of them; when not even All fits beside it, they all fold
 * into one menu with the tools. With a long playlist open, a More that named it folded them, and with no More left to
 * measure they came back, again and again before the screen was drawn, until React stopped the launcher with
 * "Quiver Launcher hit a problem" in its place (issue 701): at every start, as the open playlist is kept.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import { installed } from "./controller.js";

after(stop);

const playlists = ["Platformers I still have to finish", "Racing games for the weekend", "Everything from the Nintendo 64"].map((name, i) => ({ key: `p${i}`, name, tags: [], consoles: [], apps: [], order: i }));

test("a long playlist left open: the library shows at every width, its tabs folded where they don't fit", async () => {
  const s = await openApp({ state: { ...installed, collections: playlists, settings: { libraryTab: "p0" } }, width: 1920, height: 1080 });
  try {
    const { page: p } = s;
    const problem = p.getByText("Quiver Launcher hit a problem");
    const settle = () => p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const folded = p.locator(".library-bar.stacked");
    let foldedWide = 0;
    for (let width = 1900; width > 1040; width -= 20) {
      await p.setViewportSize({ width, height: 1080 });
      await settle();
      assert.equal(await problem.count(), 0, `the launcher stopped at ${width} wide`);
      // Past 1040 the tools have a row of their own, and the tabs fold whatever fits.
      if (await folded.count()) {
        foldedWide ||= width;
        assert.equal(await p.locator(".library-show select").inputValue(), "p0", "folded, the menu names the open playlist");
      }
    }
    assert.deepEqual(s.errors, []);
    assert.ok(foldedWide, "somewhere the open playlist's name left no room for All beside More");
    // Wide again, the tabs are back, the open playlist among them or named on More.
    await p.setViewportSize({ width: 1920, height: 1080 });
    await settle();
    await p.locator("nav.playlists").waitFor();
    assert.equal(await p.locator('nav.playlists [aria-pressed="true"], nav.playlists .more-tabs select.active').count(), 1);
    // And started at the width that folded them, as the launcher is with its window where it was left.
    const again = await openApp({ state: { ...installed, collections: playlists, settings: { libraryTab: "p0" } }, width: foldedWide, height: 1080 });
    try {
      await again.page.locator("article[data-slug], .library-bar").first().waitFor();
      await again.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.equal(await again.page.getByText("Quiver Launcher hit a problem").count(), 0);
      assert.deepEqual(again.errors, []);
    } finally {
      await again.close();
    }
  } finally {
    await s.close();
  }
});
