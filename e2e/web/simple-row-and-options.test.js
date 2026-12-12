/**
 * End-to-end checks for PR #687 features: Simple (Single row) layout, Group options (single row groups, backgrounds,
 * shadows, right-click menu), and per-layout settings overrides in Settings.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(() => stop());

const now = Date.now();
const library = [
  { id: "entry_test-port", slug: "test-port", addedAt: now - 3000 },
  { id: "entry_test-remake", slug: "test-remake", addedAt: now - 2000 },
  { id: "entry_second-game", slug: "second-game", addedAt: now - 1000 },
];
const installs = {
  "entry_test-port": { dir: "/apps/test-port", version: "1.0.0", installedAt: now - 5000, lastPlayed: now - 4000, executables: ["test-port"] },
};

test("Simple layout grows one card at a time, shifts following cards, hides Group by, and toggles back via the top bar", async () => {
  const s = await openApp({ state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    const rowButton = page.locator(".topbar .row-button");
    await rowButton.click();

    const row = page.locator(".group-row.bottom-row");
    await row.waitFor();
    assert.equal(await rowButton.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator('.library-bar button[aria-label^="Group by"]').count(), 0, "Group by is hidden in Simple layout");

    const cards = row.locator(".library-grid > .entry-card");
    assert.ok((await cards.count()) >= 2, "at least two cards in the row");
    await s.until(async () => (await cards.nth(0).getAttribute("data-grown")) !== null);
    assert.equal(await cards.nth(0).getAttribute("data-after-grown"), null);
    assert.notEqual(await cards.nth(1).getAttribute("data-after-grown"), null);

    // Focusing the second card grows it and clears data-after-grown on it.
    await cards.nth(1).locator(".card-open").focus();
    await s.until(async () => (await cards.nth(1).getAttribute("data-grown")) !== null);
    assert.equal(await cards.nth(0).getAttribute("data-grown"), null);
    assert.equal(await cards.nth(1).getAttribute("data-after-grown"), null);
    if ((await cards.count()) >= 3) assert.notEqual(await cards.nth(2).getAttribute("data-after-grown"), null);

    // Clicking the Simple top bar button again returns to Grid.
    await rowButton.click();
    await row.waitFor({ state: "detached" });
    assert.equal(await rowButton.getAttribute("aria-pressed"), "false");
  } finally {
    await s.close();
  }

  // With box art at 1920x1080, un-grown cards keep their normal ~168px base width and the active card visibly grows over them.
  const sBox = await openApp({ width: 1920, height: 1080, state: { library, installs, settings: { library: { layout: "row", image: "box" } } } });
  try {
    const row = sBox.page.locator(".group-row.bottom-row");
    await row.locator(".library-grid > .entry-card").first().waitFor();
    const cards = row.locator(".library-grid > .entry-card");
    await sBox.until(async () => (await cards.nth(0).getAttribute("data-grown")) !== null);
    await sBox.page.waitForTimeout(250);
    const [grownBox, otherBox] = await Promise.all([cards.nth(0).boundingBox(), cards.nth(1).boundingBox()]);
    assert.ok(grownBox && otherBox, "box-art Simple cards measured");
    assert.ok(otherBox.width <= 200, `un-grown box card kept base width (${otherBox.width}px)`);
    assert.ok(grownBox.width >= otherBox.width * 1.3, `grown box card (${grownBox.width}px) is visibly larger than un-grown (${otherBox.width}px)`);
  } finally {
    await sBox.close();
  }
});

test("Group options: left-click toggles Console grouping with its word in the search bar, right-click opens options for single row groups, backgrounds and shadows", async () => {
  const s = await openApp({ state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    const groupBtn = page.locator('.library-bar .search button[aria-label="Group by"]');
    // Left-click turns groups on (Console by default) and shows the grouping word in the search bar.
    await groupBtn.click();

    await page.locator(".console-section").first().waitFor();
    assert.match((await page.locator(".library-bar .group-cluster .group-word").textContent()) ?? "", /Console/);
    // New groupings start folded; expand the first group so its cards and row render.
    await page.locator(".console-section > h2 > .section-fold").first().click();

    // Right-clicking the group button opens the Group options menu.
    await page.locator(".library-bar .group-cluster .group-by-toggle > button").click({ button: "right" });
    const panel = page.locator(".menu.group-by-panel");
    await panel.waitFor();

    await panel.getByRole("checkbox", { name: "Single row groups" }).click();
    await s.until(async () => (await page.locator(".console-section > .group-row").count()) > 0);

    await panel.getByRole("checkbox", { name: "Group backgrounds" }).click();
    await s.until(async () => (await page.locator(".console-section.boxed").count()) > 0);

    await panel.getByRole("checkbox", { name: "Group shadows" }).click();
    await s.until(async () => (await page.locator(".console-section.boxed.shadowed").count()) > 0);
  } finally {
    await s.close();
  }
});

test("Per-layout settings in Settings → Navigation let Simple override Mouse horizontal scrolling without changing Global", async () => {
  const s = await openApp({ state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".topbar button[aria-label='Settings']").click();
    await page.locator(".settings-nav").waitFor();
    await page.locator('.settings-nav button', { hasText: "Navigation" }).click();

    // Open Mouse if folded (3-column or 2-column folded mode).
    const mouseSide = page.locator(".settings-side-item", { hasText: "Mouse" });
    if (await mouseSide.count()) await mouseSide.first().click();
    else {
      const mouseHead = page.locator('section[aria-label="Mouse"] > h3');
      if ((await mouseHead.getAttribute("aria-expanded")) === "false") await mouseHead.click();
    }

    const picker = page.locator('.layout-pick[aria-label="Settings for"]');
    await picker.waitFor();

    // Pick Simple in the per-layout picker and set Card by card.
    const simpleBtn = picker.locator('button[aria-label*="Simple"]');
    await simpleBtn.click();
    assert.equal(await simpleBtn.getAttribute("aria-pressed"), "true");

    const cardByCard = page.locator(".settings-pane .segmented button", { hasText: "Card by card" });
    const entireRow = page.locator(".settings-pane .segmented button", { hasText: "Entire row" });
    await cardByCard.click();
    assert.equal(await cardByCard.getAttribute("aria-pressed"), "true");
    await page.locator(".settings-pane .custom-dot").first().waitFor();

    // Switching back to Global leaves Global on Entire row.
    const globalBtn = picker.locator('button[aria-label*="Global"]');
    await globalBtn.click();
    assert.equal(await entireRow.getAttribute("aria-pressed"), "true");
    assert.equal(await cardByCard.getAttribute("aria-pressed"), "false");
  } finally {
    await s.close();
  }
});

test("Grid view with top playlists keeps clear spacing between playlists (+ button), search bar, and library tools at 1280px and 1920px", async () => {
  const collections = [
    { key: "favorites", name: "Favorites", tags: [], consoles: [], apps: ["entry_test-port"], order: 0 },
    { key: "n64-classics", name: "N64 Classics", tags: [], consoles: [], apps: ["entry_test-remake"], order: 1 },
    { key: "weekend", name: "Weekend", tags: [], consoles: [], apps: ["entry_second-game"], order: 2 },
  ];
  for (const width of [1280, 1440, 1920]) {
    const s = await openApp({
      width,
      height: 800,
      state: { library, installs, collections, settings: { library: { playlists: "top", searchSize: 2 } } },
    });
    const { page } = s;
    try {
      await page.locator(".library-grid .entry-card").first().waitFor();
      const playlists = page.locator(".library-bar > nav.playlists");
      const addBtn = playlists.locator('button[aria-label="Add a playlist"]');
      const search = page.locator(".library-bar > .search-row > .search");
      const searchRow = page.locator(".library-bar > .search-row");
      const tools = page.locator(".library-bar > .library-tools");

      await playlists.waitFor();
      await addBtn.waitFor();
      await search.waitFor();
      await tools.waitFor();

      const [plBox, addBox, searchBox, rowBox, toolsBox] = await Promise.all([
        playlists.boundingBox(),
        addBtn.boundingBox(),
        search.boundingBox(),
        searchRow.boundingBox(),
        tools.boundingBox(),
      ]);
      assert.ok(plBox && addBox && searchBox && rowBox && toolsBox, `all bar elements measured at ${width}px`);

      // The playlists container and its + button must stay inside their column and clearly left of the search bar (>= 8px gap).
      assert.ok(addBox.x + addBox.width <= plBox.x + plBox.width + 2, `at ${width}px: + button right (${addBox.x + addBox.width}) overflowed playlists (${plBox.x + plBox.width})`);
      assert.ok(addBox.x + addBox.width <= rowBox.x - 8, `at ${width}px: + button right (${addBox.x + addBox.width}) overlaps search row left (${rowBox.x})`);
      assert.ok(addBox.x + addBox.width <= searchBox.x - 8, `at ${width}px: + button right (${addBox.x + addBox.width}) overlaps search left (${searchBox.x})`);
      assert.ok(plBox.x + plBox.width <= rowBox.x - 8, `at ${width}px: playlists right (${plBox.x + plBox.width}) overlaps search row left (${rowBox.x})`);
      // The search row must also stay clearly left of the right-hand library tools.
      assert.ok(rowBox.x + rowBox.width <= toolsBox.x - 8, `at ${width}px: search row right (${rowBox.x + rowBox.width}) overlaps tools left (${toolsBox.x})`);

      // Clicking the + button opens its menu cleanly (not intercepted by the search bar).
      await addBtn.click();
      await page.getByRole("menuitem", { name: "New playlist" }).waitFor();
      await page.keyboard.press("Escape");
    } finally {
      await s.close();
    }
  }
});

test("Background picture picker inside Library look stacks label over description with clean spacing from its button", async () => {
  const s = await openApp({ state: { library, installs, pickBackground: "/home/player/Pictures/missing-wallpaper.png" } });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    await page.getByRole("button", { name: /^Library look/ }).first().click();
    const panel = page.locator(".menu.view-panel");
    await panel.waitFor();

    const bgHead = panel.locator('.view-section[data-section="background"] > .view-section-head');
    if ((await bgHead.getAttribute("aria-expanded")) !== "true") await bgHead.click();
    const bgBody = panel.locator('.view-section[data-section="background"] > .view-section-body');
    await bgBody.locator(".segmented button", { hasText: "Picture" }).click();

    const row = bgBody.locator(".steam-row-line");
    const name = row.locator(".option-name");
    const desc = row.locator(".option-description");
    const choose = row.locator(".music-buttons button").first();
    await name.waitFor();
    await desc.waitFor();
    await choose.waitFor();

    const [nameBox, descBox, textBox, btnBox] = await Promise.all([
      name.boundingBox(),
      desc.boundingBox(),
      row.locator(".option-text").boundingBox(),
      choose.boundingBox(),
    ]);
    assert.ok(nameBox && descBox && textBox && btnBox, "background picker row boxes measured");
    // Label ("Picture file") sits strictly above the description ("None chosen..."), never squished inline.
    assert.ok(nameBox.y + nameBox.height <= descBox.y + 1, `Picture file label (${nameBox.y + nameBox.height}) collided with description (${descBox.y})`);
    // Text block and Choose button never overlap (either cleanly side-by-side with gap or cleanly stacked).
    const sideBySide = textBox.x + textBox.width <= btnBox.x - 8;
    const stacked = textBox.y + textBox.height <= btnBox.y - 4;
    assert.ok(sideBySide || stacked, `option-text (${JSON.stringify(textBox)}) squished against button (${JSON.stringify(btnBox)})`);
  } finally {
    await s.close();
  }
});

test("Switching between Grid, Simple and List never calls set_min_size while the window is maximized", async () => {
  const s = await openApp({ maximized: true, state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    await page.locator(".topbar .row-button").click();
    await page.locator(".group-row.bottom-row").waitFor();

    await page.locator(".topbar .layout-button").click();
    await page.locator(".library-sidebar").waitFor();

    await page.locator(".topbar .grid-button").click();
    await page.locator(".library-grid").waitFor();

    const minSizeCalls = await page.evaluate(() => window.__calls.filter((c) => c.cmd === "plugin:window|set_min_size"));
    assert.deepEqual(minSizeCalls, [], "set_min_size must not be called while the window is maximized");
  } finally {
    await s.close();
  }
});

test("Account stays in the top bar, cannot be turned off in Settings → UI → Top Bar, and defaults keep backgrounds, hover blur and bottom scroll mask off", async () => {
  const s = await openApp({
    state: {
      library,
      installs,
      // Even if a saved config previously hid account, it must remain shown.
      settings: { topBarHidden: ["account", "tv"] },
    },
  });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();

    // Account button is visible in the top bar.
    assert.equal(await page.locator(".topbar .account").isVisible(), true, "Account button always shows in header");

    // Defaults: no blurred coloured background layer, no hover-blur on cards, and no bottom mask-image on cards.
    assert.equal(await page.locator(".library-background").count(), 0, "blurred background off by default");
    assert.equal(await page.locator(".library-grid.hover-blur").count(), 0, "card hover blur off by default");
    const cardMask = await page.locator(".library-grid > .entry-card").first().evaluate((el) => getComputedStyle(el).maskImage);
    assert.equal(cardMask, "none", "library cards have no intense bottom scroll mask");

    // Resizing the window keeps the UI live at full opacity with no jarring logo overlay.
    const resizeLogos = await page.evaluate(() => [...document.querySelectorAll('body > img[aria-hidden="true"]')].filter((el) => el.getAttribute("src")?.includes("quiver-icon")).length);
    assert.equal(resizeLogos, 0, "no resize logo overlay attached to body");
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.waitForTimeout(50);
    const rootOpacity = await page.evaluate(() => Number(getComputedStyle(document.getElementById("root")).opacity));
    assert.equal(rootOpacity, 1, "resizing never fades the app to blank");
    await page.setViewportSize({ width: 1280, height: 800 });

    // Settings → UI → Top Bar has no chip to turn Account off.
    await page.locator(".topbar button[aria-label='Settings']").click();
    await page.locator(".settings-nav").waitFor();
    await page.locator('.settings-nav button[data-section="look"]').click();
    const topBarSide = page.locator(".settings-side-item", { hasText: "Top Bar" });
    if (await topBarSide.count()) await topBarSide.first().click();
    else {
      const topBarHead = page.locator('section[aria-label="Top Bar"] > h3');
      if ((await topBarHead.getAttribute("aria-expanded")) === "false") await topBarHead.click();
    }
    await page.locator(".top-bar-chips").waitFor();
    assert.equal(await page.locator('.top-bar-chips .top-bar-chip[data-button="account"]').count(), 0, "Account cannot be toggled off in Top Bar settings");
    assert.equal(await page.locator('.top-bar-chips .top-bar-chip[data-button="tv"]').count(), 1, "Other buttons remain configurable");
  } finally {
    await s.close();
  }
});
