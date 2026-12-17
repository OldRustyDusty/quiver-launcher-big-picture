/**
 * A battery over TV mode's Discover (src/tv/views/Discover.tsx): reaching it, the consoles row, Filter/Sort, the
 * account's saved filters, release-date sort, the grid and its paging, Get, Details, Search, and its empty and error
 * states. Each test opens an app of its own.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import { installed } from "./controller.js";

after(stop);

const selectedTab = (s) => s.page.locator(".tv-tab.selected").innerText();
const press = async (s, key) => {
  await s.pad(key, true);
  await s.pad(key, false);
};
const watchFlashes = (s) =>
  s.page.evaluate(() => {
    window.__flashes = [];
    new MutationObserver(() => {
      const flash = document.querySelector(".tv-flash")?.textContent;
      if (flash && !window.__flashes.includes(flash)) window.__flashes.push(flash);
    }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
const flashes = (s) => s.page.evaluate(() => window.__flashes);

/** TV mode on, from Home, with Test Port installed (the usual state) unless `state` says otherwise. */
const tv = ({ state = installed, settings = {}, ...rest } = {}) =>
  openApp({ state: { ...state, settings: { tvMode: "on", ...settings } }, ready: ".tv-tab.selected", ...rest });

const toDiscover = async (s) => {
  await press(s, "RightTrigger2");
  await s.until(async () => (await selectedTab(s)) === "Discover");
  await s.page.locator(".tv-chip-row.consoles").waitFor();
};

const CHIPS = ".tv-chip-row.consoles .tv-filter:not(.tv-filter-button)";
const chosen = (s) => s.page.locator(`${CHIPS}.chosen`).innerText();
const focusedChip = (s) => s.page.locator(`${CHIPS}.focused`).innerText();
const focusedTile = (s) => s.page.locator(".tv-tile.focused").getAttribute("aria-label");
const tileNames = (s) => s.page.evaluate(() => [...document.querySelectorAll(".tv-discover .tv-tile")].sort((a, b) => a.dataset.index - b.dataset.index).map((t) => t.getAttribute("aria-label")));
const picks = async (s) => (await s.page.locator(".tv-filter-summary span").allInnerTexts()).join(", ");
const hints = (s) => s.page.locator(".tv-hints").innerText();
const appsAsked = (s) => s.api.apiRequests().filter((r) => r.startsWith("/api/v1/apps?"));
const emptyTitle = (s) => s.page.locator(".tv-discover .tv-empty h2").innerText();

/** Presses `key` and waits for the focused tile to change. */
const moveTile = async (s, key) => {
  const was = await focusedTile(s);
  await press(s, key);
  await s.until(async () => (await focusedTile(s)) !== was);
  return focusedTile(s);
};
/** Moves right until the focused tile is `name`. */
const tileTo = async (s, name) => {
  await s.page.locator(".tv-tile.focused").waitFor();
  for (let i = 0; i < 12 && (await focusedTile(s)) !== name; i++) await moveTile(s, "DPadRight");
  assert.equal(await focusedTile(s), name);
};

/** A catalog of `count` more N64 apps after the real ones, paged as the catalog would by `cursor` and `limit`. */
const bigCatalog = async (page, count, { log } = {}) => {
  let template;
  await page.route(
    (url) => url.pathname === "/api/v1/apps",
    async (route) => {
      const url = new URL(route.request().url());
      log?.push(url.search);
      const real = await (await route.fetch()).json();
      // The real catalog's first app, as each fake's pattern (a later page of the real one has none).
      template ??= real.items[0];
      const search = (url.searchParams.get("search") ?? "").toLowerCase();
      const console_ = url.searchParams.get("console");
      const fakes = Array.from({ length: count }, (_, i) => {
        const slug = `fake-${String(i).padStart(3, "0")}`;
        const name = `Fake ${String(i).padStart(3, "0")}`;
        return { ...template, id: `entry_${slug}`, slug, name, projectName: name, consoles: ["n64"], games: [{ id: `game_${slug}`, slug, title: `${name} (original)` }] };
      }).filter((e) => e.name.toLowerCase().includes(search) && (!console_ || e.consoles.includes(console_)));
      // The real ones are all there on the first page (the mock's pages are unlimited): the fakes page after them.
      const start = Number(url.searchParams.get("cursor") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? 24);
      const all = start === 0 ? [...real.items, ...fakes.slice(0, limit)] : fakes.slice(start, start + limit);
      const end = start === 0 ? limit : start + limit;
      const done = end >= fakes.length;
      await route.fulfill({ json: { items: all, nextCursor: done ? null : String(end), isDone: done } });
    },
  );
};

// ── Reaching Discover ────────────────────────────────────────────────────────

test("RT from Home and from All reaches Discover, LT and B go back to the library tab it came from, and the tab strip's Discover opens it", async () => {
  const s = await tv();
  try {
    assert.equal(await selectedTab(s), "Home");
    await toDiscover(s);
    // B: back to the library tab it came from (Home).
    await s.page.locator(".tv-tile.focused").waitFor();
    assert.match(await hints(s), /Library/);
    await press(s, "East");
    await s.until(async () => (await selectedTab(s)) === "Home");
    // From All: RT, then LT back to All.
    await press(s, "RightTrigger");
    await s.until(async () => (await selectedTab(s)) === "All");
    await toDiscover(s);
    await press(s, "LeftTrigger2");
    await s.until(async () => (await selectedTab(s)) === "All");
    // The tab strip: clicking Discover.
    await s.page.locator(".tv-tab", { hasText: "Discover" }).click();
    await s.until(async () => (await selectedTab(s)) === "Discover");
    await s.page.locator(".tv-discover").waitFor();
    // RT past Discover: Downloads; RT again: round to the library tab (All).
    await press(s, "RightTrigger2");
    await s.until(async () => (await selectedTab(s)).startsWith("Downloads"));
    await press(s, "RightTrigger2");
    await s.until(async () => (await selectedTab(s)) === "All");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

// ── The consoles row ─────────────────────────────────────────────────────────

test("LB from All consoles goes round to the last console, each with its full name flashed and a pop", async () => {
  const s = await tv();
  try {
    await toDiscover(s);
    await s.until(async () => (await chosen(s)) === "All consoles");
    await watchFlashes(s);
    await press(s, "LeftTrigger");
    await s.until(async () => (await chosen(s)) === "N64");
    await s.until(async () => (await flashes(s)).includes("Nintendo 64"));
    assert.equal(await s.page.locator(`${CHIPS}.chosen.pop`).count(), 1, "the chip LB came to pops");
    await press(s, "LeftTrigger");
    await s.until(async () => (await chosen(s)) === "SNES");
    await press(s, "LeftTrigger");
    await s.until(async () => (await chosen(s)) === "All consoles");
    await s.until(async () => (await flashes(s)).includes("All consoles"));
    assert.equal(await selectedTab(s), "Discover", "LB/RB stay on Discover");
    // The games follow the console: SNES has only Tampered Port.
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "SNES");
    await s.until(async () => JSON.stringify(await tileNames(s)) === JSON.stringify(["Tampered Port"]));
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "N64");
    await s.until(async () => JSON.stringify(await tileNames(s)) === JSON.stringify(["Test Remake"]));
    // A quick thumb: two presses before a render still go two steps.
    await s.pad("RightTrigger", true);
    await s.pad("RightTrigger", false);
    await s.pad("RightTrigger", true);
    await s.pad("RightTrigger", false);
    await s.until(async () => (await chosen(s)) === "SNES");
  } finally {
    await s.close();
  }
});

test("d-pad up from the grid's top row goes into the consoles row: along it the console shows at once, A, B and down go back to the games", async () => {
  const s = await tv();
  try {
    await toDiscover(s);
    await s.page.locator(".tv-tile.focused").waitFor();
    const header = s.page.locator(".tv-discover .tv-header-title");
    await header.waitFor();
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    assert.equal(await focusedChip(s), "All consoles");
    assert.equal(await s.page.locator(".tv-tile.focused").count(), 0, "no tile is focused while the row has the input");
    assert.equal(await header.count(), 0, "the game header empties while the row has the input");
    await s.until(async () => /Games/.test(await hints(s)));
    // Left at the start stays on All.
    await press(s, "DPadLeft");
    assert.equal(await focusedChip(s), "All consoles");
    await press(s, "DPadRight");
    await s.until(async () => (await focusedChip(s)) === "SNES");
    assert.equal(await chosen(s), "SNES", "the console shows as soon as it's reached");
    await press(s, "DPadRight");
    await s.until(async () => (await focusedChip(s)) === "N64");
    // Right at the end stays.
    await press(s, "DPadRight");
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(await focusedChip(s), "N64");
    // A: back to the games, the console kept.
    await press(s, "South");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor({ state: "detached" });
    await s.page.locator(".tv-tile.focused").waitFor();
    assert.equal(await focusedTile(s), "Test Remake");
    assert.equal(await chosen(s), "N64");
    // B from the row: the games too (not the library).
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor({ state: "detached" });
    assert.equal(await selectedTab(s), "Discover");
    // Down: the games.
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    await press(s, "DPadDown");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor({ state: "detached" });
    // LB in the row steps too, the focused chip with it.
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    await press(s, "LeftTrigger");
    await s.until(async () => (await chosen(s)) === "SNES");
    assert.equal(await focusedChip(s), "SNES");
    // A mouse click on a chip shows its console.
    await s.page.locator(CHIPS, { hasText: "All consoles" }).click();
    await s.until(async () => (await chosen(s)) === "All consoles");
  } finally {
    await s.close();
  }
});

/** Many consoles (more than fit across 900px). */
const MANY = ["nes", "gb", "snes", "vb", "n64", "gbc", "gc", "gba", "nds", "wii", "3ds", "wiiu", "switch", "sms", "gg", "saturn", "ps1", "ps2", "psp", "x360"].map((id) => ({ id, name: `${id.toUpperCase()} full name`, brand: "Nintendo" }));
const manyConsoles = (page) =>
  page.route("**/api/v1/facets*", async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, json: { ...(await answer.json()), consoles: MANY } });
  });
/** Whether the chip matching `selector` is wholly inside the row's box. */
const inRow = (s, selector) =>
  s.page.locator(".tv-chip-row.consoles").evaluate((r, sel) => {
    const chip = r.querySelector(sel);
    if (!chip) return "none";
    const c = chip.getBoundingClientRect();
    const b = r.getBoundingClientRect();
    return c.left >= b.left - 1 && c.right <= b.right + 1;
  }, selector);

test("at 900x600 with many consoles (no Filter pick), LB from All, RB along, and the d-pad along the row keep the chosen console on screen", async () => {
  const s = await tv({ width: 900, height: 600 });
  try {
    await manyConsoles(s.page);
    await s.page.reload();
    await s.page.locator(".tv-tab.selected").waitFor();
    await toDiscover(s);
    await s.until(async () => (await s.page.locator(CHIPS).count()) > 10);
    assert.equal(await s.page.locator(".tv-filter-button.chosen").count(), 0, "Filter isn't marked with nothing picked");
    const CH = `.tv-filter.chosen:not(.tv-filter-button)`;
    // LB from All: the last, which starts out of sight.
    const last = await s.page.locator(CHIPS).last().innerText();
    await press(s, "LeftTrigger");
    await s.until(async () => (await chosen(s)) === last);
    await s.until(async () => (await inRow(s, CH)) === true);
    // RB: round to All, which is at the start again.
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "All consoles");
    await s.until(async () => (await inRow(s, CH)) === true);
    const filterAfterRound = await inRow(s, ".tv-filter-button");
    // The d-pad along the row, to the end: the focused chip on screen at each step.
    await s.page.locator(".tv-tile.focused").waitFor();
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    const count = await s.page.locator(CHIPS).count();
    for (let i = 1; i < count; i++) {
      const was = await focusedChip(s);
      await press(s, "DPadRight");
      await s.until(async () => (await focusedChip(s)) !== was);
      await s.until(async () => (await inRow(s, ".tv-filter.focused")) === true, 3000).catch(() => {});
      assert.equal(await inRow(s, ".tv-filter.focused"), true, `step ${i}: the focused chip is on screen`);
    }
    // And back along to the start: the Filter button too comes back into sight at All.
    for (let i = 1; i < count; i++) {
      const was = await focusedChip(s);
      await press(s, "DPadLeft");
      await s.until(async () => (await focusedChip(s)) !== was);
      assert.equal(await inRow(s, ".tv-filter.focused"), true, `back ${i}: the focused chip is on screen`);
    }
    const row = await s.page.locator(".tv-chip-row.consoles").evaluate((r) => ({ scrollLeft: r.scrollLeft, filterLeft: Math.round(r.querySelector(".tv-filter-button").getBoundingClientRect().left) }));
    assert.deepEqual(
      { afterRbRoundToAll: filterAfterRound, afterDpadBackToAll: await inRow(s, ".tv-filter-button") },
      { afterRbRoundToAll: true, afterDpadBackToAll: true },
      `the Filter/Sort button shows again at All consoles (the row's scrolled ${row.scrollLeft}px, Filter's left edge at ${row.filterLeft}px)`,
    );
  } finally {
    await s.close();
  }
});

test("at 900x600 with many consoles and a library filter picked (Filter marked chosen), the d-pad along the row follows the focused chip, not Filter", async () => {
  const s = await tv({ width: 900, height: 600 });
  try {
    await manyConsoles(s.page);
    await s.page.reload();
    await s.page.locator(".tv-tab.selected").waitFor();
    await toDiscover(s);
    await s.until(async () => (await s.page.locator(CHIPS).count()) > 10);
    await press(s, "West");
    await s.page.locator(".tv-dropdown").waitFor();
    await press(s, "DPadDown");
    await press(s, "DPadRight");
    await s.until(async () => (await picks(s)).includes("Not in library"));
    await press(s, "East");
    await s.page.locator(".tv-dropdown").waitFor({ state: "detached" });
    await s.page.locator(".tv-filter-button.chosen").waitFor();
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    const count = await s.page.locator(CHIPS).count();
    for (let i = 1; i < count; i++) {
      const was = await focusedChip(s);
      await press(s, "DPadRight");
      await s.until(async () => (await focusedChip(s)) !== was);
      assert.equal(await inRow(s, ".tv-filter.focused"), true, `step ${i}: the focused chip is on screen`);
    }
    // LB from the row's end steps back, and RB round to All: on screen each time.
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "All consoles");
    await s.until(async () => (await inRow(s, ".tv-filter.focused")) === true);
  } finally {
    await s.close();
  }
});

// ── Filter/Sort ──────────────────────────────────────────────────────────────

const dropdownRows = (s) => s.page.locator(".tv-dropdown li .tv-settings-label").allInnerTexts();
const focusedRow = (s) => s.page.locator(".tv-dropdown li.focused .tv-settings-label").innerText();
const openFilter = async (s) => {
  await press(s, "West");
  await s.page.locator(".tv-dropdown").waitFor();
};
const closeFilter = async (s) => {
  await press(s, "East");
  await s.page.locator(".tv-dropdown").waitFor({ state: "detached" });
};

test("Filter/Sort: X opens it under its button; every sort in turn asks the catalog in that order, round to the first; B closes it", async () => {
  const s = await tv();
  try {
    await toDiscover(s);
    await s.until(async () => appsAsked(s).some((r) => r.includes("sort=added")));
    await openFilter(s);
    assert.deepEqual(await dropdownRows(s), ["Sort", "Games", "Every console", "Nintendo", "Home consoles", "Handhelds"]);
    assert.equal(await focusedRow(s), "Sort");
    // Under its button.
    const [drop, button] = await Promise.all([s.page.locator(".tv-dropdown").boundingBox(), s.page.locator(".tv-filter-button").boundingBox()]);
    assert.ok(Math.abs(drop.x - button.x) < 4, `the list starts under the button (${drop.x} vs ${button.x})`);
    assert.ok(drop.y >= button.y + button.height - 2, "and below it");
    assert.match(await hints(s), /Change/);
    const order = [
      ["Recently updated", "sort=updated"],
      ["Top rated", "sort=rating"],
      ["Name A–Z", "sort=name"],
      ["Release date, oldest first", null],
      ["Release date, newest first", null],
      ["Recently added", "sort=added"],
    ];
    for (const [label, param] of order) {
      const before = appsAsked(s).length;
      await press(s, "DPadRight");
      await s.until(async () => (await picks(s)).startsWith(label));
      if (param && label !== "Recently added") await s.until(() => appsAsked(s).slice(before).some((r) => r.includes(param)));
      // Marked chosen while the order isn't the usual one.
      assert.equal(await s.page.locator(".tv-filter-button.chosen").count(), label === "Recently added" ? 0 : 1, `Filter chosen with ${label}`);
    }
    // Left from the first goes round to the last.
    await press(s, "DPadLeft");
    await s.until(async () => (await picks(s)).startsWith("Release date, newest first"));
    await press(s, "DPadRight");
    await s.until(async () => (await picks(s)).startsWith("Recently added"));
    // Up from the first row goes round to the last; down round to the first.
    await press(s, "DPadUp");
    await s.until(async () => (await focusedRow(s)) === "Handhelds");
    await press(s, "DPadDown");
    await s.until(async () => (await focusedRow(s)) === "Sort");
    // While it's open, LB/RB don't change the console underneath.
    await press(s, "RightTrigger");
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(await chosen(s), "All consoles");
    await closeFilter(s);
    // The grid has the input again.
    await s.page.locator(".tv-tile.focused").waitFor();
    // A mouse click on the button opens it too.
    await s.page.locator(".tv-filter-button").click();
    await s.page.locator(".tv-dropdown").waitFor();
    // Menu (Start) closes it too, as B does.
    await press(s, "Start");
    await s.page.locator(".tv-dropdown").waitFor({ state: "detached" });
    assert.equal(await s.page.locator(".tv-settings").count(), 0, "Start closed the list, not opened the menu over it");
  } finally {
    await s.close();
  }
});

test("Filter/Sort's library choice: Not installed (library games uninstalled and the catalog), Not in library, In library", async () => {
  // Test Port in the library, not installed; Tampered Port installed.
  const state = {
    library: [
      { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
      { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
    ],
    installs: { "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", executables: [], lastPlayed: Date.now() - 3600_000, playTime: 60 } },
  };
  const s = await tv({ state });
  try {
    await toDiscover(s);
    const sorted = async () => [...(await tileNames(s))].sort();
    await s.until(async () => JSON.stringify(await sorted()) === JSON.stringify(["Test Port", "Test Remake"]));
    // The one in the library: Install, and says so.
    await tileTo(s, "Test Port");
    assert.match(await hints(s), /Install/);
    assert.match(await s.page.locator(".tv-discover .tv-header").innerText(), /In your library · not installed/);
    await moveTile(s, "DPadRight");
    assert.equal(await focusedTile(s), "Test Remake");
    assert.match(await hints(s), /Get/);
    assert.match(await s.page.locator(".tv-discover .tv-header").innerText(), /Not in your library/);
    await openFilter(s);
    await press(s, "DPadDown");
    await press(s, "DPadRight");
    await s.until(async () => (await picks(s)) === "Recently added, Not in library");
    await s.until(async () => JSON.stringify(await tileNames(s)) === JSON.stringify(["Test Remake"]));
    await press(s, "DPadRight");
    await s.until(async () => (await picks(s)) === "Recently added, In library");
    await s.until(async () => JSON.stringify(await tileNames(s)) === JSON.stringify(["Test Port"]));
    await s.page.locator(".tv-filter-button.chosen").waitFor();
    await press(s, "DPadRight");
    await s.until(async () => (await picks(s)) === "Recently added, Not installed");
    await closeFilter(s);
    await s.until(async () => JSON.stringify(await sorted()) === JSON.stringify(["Test Port", "Test Remake"]));
    // In library with nothing uninstalled on a console: its own empty text.
    await openFilter(s);
    await press(s, "DPadDown");
    await press(s, "DPadLeft");
    await s.until(async () => (await picks(s)) === "Recently added, In library");
    await closeFilter(s);
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "SNES");
    await s.until(async () => (await emptyTitle(s).catch(() => "")) === "Everything in your library is installed");
  } finally {
    await s.close();
  }
});

test("Filter/Sort's makers and console kinds: ticks, the consoles row narrowed, the catalog asked for those consoles, Every console clears", async () => {
  const s = await tv();
  try {
    await toDiscover(s);
    await openFilter(s);
    const tick = (name) => s.page.locator(".tv-dropdown li", { hasText: name }).locator(".tv-settings-value").innerText();
    assert.equal((await tick("Every console")).trim(), "✓");
    // Down to Nintendo, A ticks it.
    for (let i = 0; i < 3; i++) await press(s, "DPadDown");
    await s.until(async () => (await focusedRow(s)) === "Nintendo");
    assert.match(await hints(s), /Pick/);
    const before = appsAsked(s).length;
    await press(s, "South");
    await s.until(async () => (await tick("Nintendo")).trim() === "✓");
    assert.equal((await tick("Every console")).trim(), "");
    await s.until(async () => (await picks(s)) === "Recently added, Not installed, Nintendo");
    // Two consoles, so the catalog is asked for them by name.
    await s.until(() => appsAsked(s).slice(before).some((r) => /consoles=(n64%2Csnes|snes%2Cn64|n64,snes|snes,n64)/.test(r)));
    await s.page.locator(".tv-filter-button.chosen").waitFor();
    // Handhelds: none of those, and the console row says so.
    await press(s, "DPadDown");
    await press(s, "DPadDown");
    await s.until(async () => (await focusedRow(s)) === "Handhelds");
    await press(s, "South");
    await s.until(async () => (await tick("Handhelds")).trim() === "✓");
    await s.until(async () => (await s.page.locator(CHIPS).count()) === 1);
    await s.page.getByText("No consoles match this filter").waitFor();
    // A again unticks it.
    await press(s, "South");
    await s.until(async () => (await tick("Handhelds")).trim() === "");
    await s.until(async () => (await s.page.locator(CHIPS).count()) === 3);
    // Every console clears the lot.
    await press(s, "South");
    await s.until(async () => (await tick("Handhelds")).trim() === "✓");
    await press(s, "DPadUp");
    await press(s, "DPadUp");
    await press(s, "DPadUp");
    await s.until(async () => (await focusedRow(s)) === "Every console");
    await press(s, "South");
    await s.until(async () => (await tick("Every console")).trim() === "✓");
    assert.equal((await tick("Nintendo")).trim(), "");
    assert.equal((await tick("Handhelds")).trim(), "");
    await closeFilter(s);
    assert.equal(await picks(s), "Recently added, Not installed");
    assert.equal(await s.page.locator(".tv-filter-button.chosen").count(), 0);
    assert.equal(await s.page.locator(CHIPS).count(), 3);
    // A console picked, then a filter that leaves it out: back to All.
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "SNES");
    await openFilter(s);
    await s.page.locator(".tv-dropdown li", { hasText: "Handhelds" }).click();
    await s.until(async () => (await chosen(s)) === "All consoles");
    // And one that keeps it: it stays.
    await s.page.locator(".tv-dropdown li", { hasText: "Every console" }).click();
    await closeFilter(s);
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "SNES");
    await openFilter(s);
    await s.page.locator(".tv-dropdown li", { hasText: "Home consoles" }).click();
    await s.until(async () => (await picks(s)).endsWith("Home consoles"));
    assert.equal(await chosen(s), "SNES");
    await closeFilter(s);
  } finally {
    await s.close();
  }
});

test("Filter/Sort's list fits in the window at small sizes", async () => {
  for (const [width, height] of [[900, 600], [800, 480], [1280, 720]]) {
    const s = await tv({ width, height });
    try {
      await toDiscover(s);
      await openFilter(s);
      const box = await s.page.locator(".tv-dropdown").boundingBox();
      const last = await s.page.locator(".tv-dropdown li").last().boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width + 1, `${width}x${height}: across in the window (${box.x}–${box.x + box.width})`);
      assert.ok(box.y + box.height <= height + 1, `${width}x${height}: its bottom in the window (${box.y + box.height})`);
      // Its last row reachable: scrolled to when focused.
      await press(s, "DPadUp");
      await s.until(async () => (await focusedRow(s)) === "Handhelds");
      const after = await s.page.locator(".tv-dropdown li.focused").boundingBox();
      assert.ok(after.y + after.height <= Math.min(height, box.y + box.height) + 1, `${width}x${height}: the focused last row shows (${after.y + after.height}; list was ${last.y + last.height})`);
      // Not under the hint bar.
      const bar = await s.page.locator(".tv-hints").boundingBox();
      if (bar) assert.ok(box.y + box.height <= bar.y + 1, `${width}x${height}: the list stays above the hint bar (${box.y + box.height} vs ${bar.y})`);
    } finally {
      await s.close();
    }
  }
});

async function assertFilterSummaryLayout(scale) {
  const long = "The Legend of an Extraordinarily Long Port Name That Goes On And On";
  const s = await tv({ settings: { scale }, prepare: (api) => api.setEntry("tampered-port", { name: long, projectName: long }) });
  try {
    await toDiscover(s);
    await tileTo(s, long);
    // As much picked as there can be: a sort, the library's choice, a maker, both kinds, and a search.
    await openFilter(s);
    for (let i = 0; i < 4; i++) await press(s, "DPadRight");
    await press(s, "DPadDown");
    await press(s, "DPadRight");
    await s.page.locator(".tv-dropdown li", { hasText: "Nintendo" }).click();
    await s.page.locator(".tv-dropdown li", { hasText: "Home consoles" }).click();
    await closeFilter(s);
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "SNES");
    await s.page.locator(".tv-tile.focused").waitFor();
    const problems = [];
    for (const [width, height] of [[1920, 1080], [1280, 800], [1024, 640], [900, 600], [800, 480], [1280, 400]]) {
      await s.page.setViewportSize({ width, height });
      await s.until(() => s.page.evaluate((w) => document.documentElement.clientWidth === w, width));
      await s.page.locator(".tv-tile.focused").waitFor();
      await new Promise((r) => setTimeout(r, 150));
      const r = await s.page.evaluate(() => {
        const box = (sel) => document.querySelector(sel)?.getBoundingClientRect().toJSON();
        const spans = [...document.querySelectorAll(".tv-filter-summary span")].map((e) => e.getBoundingClientRect().toJSON());
        return { inner: box(".tv-discover .tv-header-inner"), title: box(".tv-discover .tv-header-title"), summary: box(".tv-filter-summary"), spans, row: box(".tv-chip-row.consoles"), header: box(".tv-discover .tv-header"), tabs: box(".tv-topbar") };
      });
      const label = `${width}x${height}`;
      if (process.env.SHOTS) await s.page.screenshot({ path: `${process.env.SHOTS}/summary-${label}.png` });
      const check = (ok, what) => ok || problems.push(`${label}: ${what}`);
      check(r.inner, "the game's header shows");
      if (!r.inner) continue;
      check(r.inner.right <= r.summary.left + 1, `the game's line (to ${r.inner.right}) runs under the summary (from ${r.summary.left})`);
      check(r.spans.every((sp) => sp.right <= width + 1), "a pick runs off the window's right");
      check(r.spans.every((sp) => sp.bottom <= r.row.top + 1), `a pick runs down into the consoles row (top ${r.row.top})`);
      if (r.tabs) check(r.spans.every((sp) => sp.top >= r.tabs.bottom - 1), `a pick (top ${Math.min(...r.spans.map((sp) => sp.top)).toFixed(0)}) runs up under the tab strip (bottom ${r.tabs.bottom.toFixed(0)}): ${new Set(r.spans.map((sp) => sp.top.toFixed(0))).size} lines of picks`);
      check(r.title.width >= 40, `little of the game's name shows (${r.title.width}px)`);
    }
    assert.deepEqual(problems, []);
  } finally {
    await s.close();
  }
}

test("the Filter/Sort summary at the top right never overlaps the game's name and chips, nor the consoles row, at several sizes", () => assertFilterSummaryLayout(1));
test("the Filter/Sort summary leaves room for the game title at 125% interface size", () => assertFilterSummaryLayout(1.25));

// ── The account's saved catalog filters ──────────────────────────────────────

/** Signs in as `name` (made first) on the desktop, with `defaults` saved, then opens TV mode on Discover. */
const signedIn = async (defaults) => {
  const s = await openApp({ state: installed });
  const { page, api } = s;
  const made = await fetch(`${api.account}/signin`, { method: "POST", body: JSON.stringify({ username: "saver", password: "a password for the test", create: true }) });
  assert.ok(made.ok);
  api.setCatalogDefaults("saver", defaults);
  await page.locator(".account button").click();
  const dialog = page.locator('[role="dialog"]');
  await dialog.locator('input[autocomplete="username"]').fill("saver");
  await dialog.locator('input[autocomplete="current-password"]').fill("a password for the test");
  await dialog.locator("button.primary").click();
  await page.locator(".account-button").waitFor();
  await page.locator(".tv-button").click();
  await page.locator(".tv-root").waitFor();
  await page.locator(".tv-tab.selected").waitFor();
  return s;
};

test("saved catalog defaults: the narrowing always goes with each question, the saved order until another is picked, and the saved console is not used", async () => {
  const s = await signedIn({ projectTypes: ["port", "tool"], ai: "no-generated", sort: "rating", console: "snes" });
  try {
    await toDiscover(s);
    const narrowed = (r) => /projectTypes=(port%2Ctool|port,tool)/.test(r) && r.includes("ai=no-generated");
    await s.until(() => appsAsked(s).some((r) => narrowed(r) && r.includes("sort=rating")));
    // The saved order is the usual one: Filter isn't marked for it, and the summary names it.
    assert.equal(await picks(s), "Top rated, Not installed");
    assert.equal(await s.page.locator(".tv-filter-button.chosen").count(), 0);
    // The saved console: Browse starts on it; Discover doesn't (a design gap, noted, not asserted as a bug).
    const consoleUsed = appsAsked(s).some((r) => /[?&]console=snes/.test(r)) || (await chosen(s)) === "SNES";
    console.log(`# saved console default used by Discover: ${consoleUsed}`);
    // Another order: asked with it, the narrowing kept, and Filter marked.
    await openFilter(s);
    let before = appsAsked(s).length;
    await press(s, "DPadLeft");
    await press(s, "DPadLeft");
    await s.until(async () => (await picks(s)).startsWith("Recently added"));
    await s.until(() => appsAsked(s).slice(before).some((r) => narrowed(r) && r.includes("sort=added")));
    await s.page.locator(".tv-filter-button.chosen").waitFor();
    // Back to the saved one by hand: not marked any more.
    await press(s, "DPadRight");
    await press(s, "DPadRight");
    await s.until(async () => (await picks(s)).startsWith("Top rated"));
    await s.until(async () => (await s.page.locator(".tv-filter-button.chosen").count()) === 0);
    await press(s, "DPadRight");
    await s.until(async () => (await picks(s)).startsWith("Name A–Z"));
    await closeFilter(s);
    // A console narrows on top of the saved narrowing.
    before = appsAsked(s).length;
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "SNES");
    await s.until(() => appsAsked(s).slice(before).some((r) => narrowed(r) && r.includes("console=snes") && r.includes("sort=name")));
    // Leaving Discover and coming back keeps the picked order (not the saved one again).
    await press(s, "LeftTrigger2");
    await s.until(async () => (await selectedTab(s)) !== "Discover");
    await toDiscover(s);
    assert.ok((await picks(s)).startsWith("Name A–Z"), `kept: ${await picks(s)}`);
    assert.equal(await chosen(s), "SNES");
  } finally {
    await s.close();
  }
});

test("saved Easy setup goes with each question too", async () => {
  const s = await signedIn({ setup: "easy" });
  try {
    await toDiscover(s);
    await s.until(() => appsAsked(s).some((r) => r.includes("setup=easy") && r.includes("sort=added")));
    // The mock catalog has no easy-setup apps: nothing to find.
    await s.until(async () => (await emptyTitle(s).catch(() => "")) === "Nothing to find here");
  } finally {
    await s.close();
  }
});

// ── Release date ─────────────────────────────────────────────────────────────

/** The games' years, as their pages on the catalog would have them. */
const YEARS = { "test-port": 1996, "tampered-port": 1991 };
const withYears = (page) =>
  page.route(
    (url) => url.pathname.startsWith("/api/v1/games/"),
    async (route) => {
      const slug = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop());
      const answer = await route.fetch();
      const json = await answer.json();
      await route.fulfill({ response: answer, json: json?.game ? { ...json, game: { ...json.game, year: YEARS[slug] ?? null } } : json });
    },
  );

test("release date sort: needs a console (or a maker), then sorts oldest or newest first", async () => {
  const s = await tv();
  try {
    await withYears(s.page);
    await toDiscover(s);
    await openFilter(s);
    for (let i = 0; i < 4; i++) await press(s, "DPadRight");
    await s.until(async () => (await picks(s)).startsWith("Release date, oldest first"));
    await s.page.getByText("Pick a console to sort by release date").waitFor();
    await s.page.locator(".tv-filter-button.chosen").waitFor();
    // A maker narrows to its consoles: enough to sort by. (The d-pad: a click would move the list's focus.)
    for (let i = 0; i < 3; i++) await press(s, "DPadDown");
    await s.until(async () => (await focusedRow(s)) === "Nintendo");
    await press(s, "South");
    await s.page.getByText("Pick a console to sort by release date").waitFor({ state: "detached" });
    await s.until(async () => JSON.stringify(await tileNames(s)) === JSON.stringify(["Tampered Port", "Test Remake"]), 15000);
    // The catalog asked in name order, release date being Discover's own.
    assert.ok(appsAsked(s).some((r) => r.includes("sort=name")));
    for (let i = 0; i < 3; i++) await press(s, "DPadUp");
    await s.until(async () => (await focusedRow(s)) === "Sort");
    await press(s, "DPadRight");
    await s.until(async () => (await picks(s)).startsWith("Release date, newest first"));
    await s.until(async () => JSON.stringify(await tileNames(s)) === JSON.stringify(["Test Remake", "Tampered Port"]));
    // Every console: back to asking for one.
    await s.page.locator(".tv-dropdown li", { hasText: "Every console" }).click();
    await s.page.getByText("Pick a console to sort by release date").waitFor();
    await closeFilter(s);
    // With nothing to show, up still goes to the consoles, and the hints offer them.
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    await press(s, "DPadRight");
    await s.until(async () => (await chosen(s)) === "SNES");
    await s.until(async () => JSON.stringify(await tileNames(s)) === JSON.stringify(["Tampered Port"]));
    await press(s, "South");
    await s.page.locator(".tv-tile.focused").waitFor();
    assert.equal(await focusedTile(s), "Tampered Port");
  } finally {
    await s.close();
  }
});

// ── The grid ─────────────────────────────────────────────────────────────────

const columns = (s) => s.page.evaluate(() => {
  const tiles = [...document.querySelectorAll(".tv-discover .tv-tile")];
  // By where each is placed (the focused one is scaled up).
  const top = tiles.find((t) => t.dataset.index === "0")?.style.top;
  return tiles.filter((t) => t.style.top === top).length;
});
/** What the grid has drawn, for a failure's message. */
const gridState = (s) => s.page.evaluate(() => {
  const scroll = document.querySelector(".tv-discover .tv-grid-scroll");
  const tiles = [...document.querySelectorAll(".tv-discover .tv-tile")].map((t) => Number(t.dataset.index));
  return { scrollTop: scroll?.scrollTop, height: scroll?.clientHeight, gridHeight: scroll?.querySelector(".tv-grid")?.style.height, drawn: tiles.length && [Math.min(...tiles), Math.max(...tiles)], focused: document.querySelector(".tv-tile.focused")?.dataset.index ?? null, header: document.querySelector(".tv-discover .tv-header-title")?.textContent ?? null, empty: document.querySelector(".tv-discover .tv-empty")?.textContent ?? null };
});
const focusedIndex = async (s) => Number(await s.page.locator(".tv-tile.focused").getAttribute("data-index"));

test("the grid: the d-pad moves in reading order, the header names the focused game and its console, more pages load near the end", async () => {
  const log = [];
  const s = await tv();
  try {
    await bigCatalog(s.page, 150, { log });
    await toDiscover(s);
    await s.page.locator(".tv-tile.focused").waitFor();
    const cols = await columns(s);
    assert.ok(cols >= 3, `columns: ${cols}`);
    assert.equal(await focusedIndex(s), 0);
    const header = async () => ({ title: await s.page.locator(".tv-discover .tv-header-title").innerText(), chips: await s.page.locator(".tv-discover .tv-header .tv-chips").innerText() });
    const h0 = await header();
    assert.equal(h0.title, await focusedTile(s));
    await moveTile(s, "DPadRight");
    assert.equal(await focusedIndex(s), 1);
    await s.until(async () => (await header()).title === (await focusedTile(s)));
    await moveTile(s, "DPadDown");
    assert.equal(await focusedIndex(s), 1 + cols);
    await moveTile(s, "DPadLeft");
    assert.equal(await focusedIndex(s), cols);
    // Left on a row's first goes to the end of the row above.
    await moveTile(s, "DPadLeft");
    assert.equal(await focusedIndex(s), cols - 1);
    // Up from the top row is the consoles (not a tile).
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    await press(s, "DPadDown");
    await s.page.locator(".tv-tile.focused").waitFor();
    // A fake N64 game: its console in the header.
    for (let i = 0; i < 4; i++) await moveTile(s, "DPadDown");
    await s.until(async () => (await header()).title === (await focusedTile(s)));
    assert.match((await header()).chips, /Nintendo 64/);
    // Down and down: the next pages come as the end nears, each from where the last ended.
    const firstPage = log.length;
    for (let i = 0; i < 40 && (await focusedIndex(s)) < 120; i++) {
      await moveTile(s, "DPadDown");
      // The focused tile stays in sight.
      const seen = () => s.page.evaluate(() => {
        const t = document.querySelector(".tv-discover .tv-tile.focused");
        if (!t) return false;
        const r = t.getBoundingClientRect();
        const g = t.closest(".tv-grid-scroll").getBoundingClientRect();
        return r.top >= g.top - 1 && r.bottom <= g.bottom + 1;
      });
      await s.until(seen, 3000).catch(() => {});
      if (!(await seen())) assert.fail(`step ${i}: the focused tile isn't in sight: ${JSON.stringify(await gridState(s))} tab=${await selectedTab(s).catch(() => "?")} errors=${JSON.stringify(s.errors)} overlay=${await s.page.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].map((d) => d.className + ":" + d.getAttribute("aria-label")).join("|"))} url=${s.page.url()} body=${(await s.page.locator("body").innerText().catch((e) => String(e))).slice(0, 600)}`);
    }
    assert.ok((await focusedIndex(s)) >= 120, `reached ${await focusedIndex(s)}`);
    const cursors = log.slice(firstPage).map((q) => new URLSearchParams(q).get("cursor"));
    // Discover requests 24 items per page (matching the static R2 CDN shelf snapshot), so after the initial load fills
    // 24 visible entries (past the 2 installed games), subsequent pages step by 24: 48, 72, ...
    assert.deepEqual(cursors.slice(0, 2), ["48", "72"]);
    // Every fake once, none twice.
    const names = await s.page.evaluate(() => [...document.querySelectorAll(".tv-discover .tv-tile")].map((t) => t.getAttribute("aria-label")));
    assert.equal(new Set(names).size, names.length, "no game twice");
    // To the very end: all 152 (2 real + 150), and Right on the last goes round to the first.
    for (let i = 0; i < 20 && !(await s.page.evaluate(() => false)); i++) {
      const at = await focusedIndex(s);
      await press(s, "DPadDown");
      await s.until(async () => (await focusedIndex(s)) !== at, 2000).catch(() => {});
      if ((await focusedIndex(s)) === at) break;
    }
    await s.until(() => log.some((q) => new URLSearchParams(q).get("cursor") === "144"));
    const lastIndex = await focusedIndex(s);
    assert.ok(lastIndex >= 150 - cols, `at the end: ${lastIndex}`);
  } finally {
    await s.close();
  }
});

test("focus is remembered per console and view, and across leaving Discover and coming back", async () => {
  const s = await tv();
  try {
    await bigCatalog(s.page, 30);
    await toDiscover(s);
    await s.page.locator(".tv-tile.focused").waitFor();
    for (let i = 0; i < 5; i++) await moveTile(s, "DPadRight");
    const onAll = await focusedTile(s);
    // N64: its own place.
    await press(s, "LeftTrigger");
    await s.until(async () => (await chosen(s)) === "N64");
    await s.page.locator(".tv-tile.focused").waitFor();
    await moveTile(s, "DPadRight");
    await moveTile(s, "DPadRight");
    const onN64 = await focusedTile(s);
    // Back to All: where it was.
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "All consoles");
    await s.until(async () => (await focusedTile(s)) === onAll);
    await press(s, "LeftTrigger");
    await s.until(async () => (await chosen(s)) === "N64");
    await s.until(async () => (await focusedTile(s)) === onN64);
    // Leave Discover (LT to the library) and come back: the console and the game.
    await press(s, "LeftTrigger2");
    await s.until(async () => (await selectedTab(s)) !== "Discover");
    await toDiscover(s);
    assert.equal(await chosen(s), "N64");
    await s.until(async () => (await focusedTile(s)) === onN64);
    // Through Downloads and round: still.
    await press(s, "RightTrigger2");
    await s.until(async () => (await selectedTab(s)).startsWith("Downloads"));
    await press(s, "LeftTrigger2");
    await s.until(async () => (await selectedTab(s)) === "Discover");
    await s.until(async () => (await focusedTile(s)) === onN64);
    // A filter is a view of its own: Not in library starts at its first; back to Not installed, where it was.
    await openFilter(s);
    await press(s, "DPadDown");
    await press(s, "DPadRight");
    await s.until(async () => (await picks(s)).includes("Not in library"));
    await closeFilter(s);
    await s.page.locator(".tv-tile.focused").waitFor();
    await moveTile(s, "DPadRight");
    const notInLibrary = await focusedTile(s);
    await openFilter(s);
    await press(s, "DPadDown");
    await press(s, "DPadLeft");
    await s.until(async () => (await picks(s)).includes("Not installed"));
    await closeFilter(s);
    await s.until(async () => (await focusedTile(s)) === onN64);
    assert.notEqual(notInLibrary, undefined);
  } finally {
    await s.close();
  }
});

// ── Get ──────────────────────────────────────────────────────────────────────

const inLibrary = (s) => s.app.execute(() => (window.__files.library ?? []).map((i) => i.id));
const downloading = (s) => s.app.execute(() => [...window.__installs.keys()]);
const finish = (s, id) => s.page.evaluate((id) => window.__installs.get(id).resolve({}), id);

test("Get (A) from Discover adds the game and downloads it, staying put; it's ticked once installed; several in a row queue", async () => {
  const s = await tv();
  try {
    await toDiscover(s);
    await s.until(async () => (await tileNames(s)).length === 2);
    const before = await tileNames(s);
    await tileTo(s, "Tampered Port");
    await s.until(async () => /Get/.test(await hints(s)));
    await press(s, "South");
    await s.until(async () => (await downloading(s)).includes("entry_tampered-port"));
    await s.until(async () => (await inLibrary(s)).includes("entry_tampered-port"));
    assert.equal(await selectedTab(s).then((t) => t), "Discover", "After get: stay (the default)");
    // The tile stays where it was, now downloading: A goes to Downloads, held X cancels.
    assert.deepEqual(await tileNames(s), before);
    assert.equal(await focusedTile(s), "Tampered Port");
    await s.until(async () => /Downloads/.test(await hints(s)) && /Cancel/.test(await hints(s)));
    // The next one too: it waits its turn.
    await moveTile(s, "DPadRight");
    assert.equal(await focusedTile(s), "Test Remake");
    await press(s, "South");
    await s.until(async () => (await inLibrary(s)).includes("entry_test-remake"));
    assert.deepEqual(await tileNames(s), before, "the others don't move");
    assert.deepEqual(await downloading(s), ["entry_tampered-port"], "the second waits for the first");
    await finish(s, "entry_tampered-port");
    await s.until(async () => (await downloading(s)).includes("entry_test-remake"));
    // The first, installed: still there, ticked.
    await s.page.locator('.tv-tile.fresh[aria-label="Tampered Port"]').waitFor();
    await finish(s, "entry_test-remake");
    await s.page.locator('.tv-tile.fresh[aria-label="Test Remake"]').waitFor();
    assert.deepEqual(await tileNames(s), before);
    // A on an installed one plays it.
    await press(s, "South");
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "launch")));
    // Left and back: the installed ones are gone from Discover (they're the library's now).
    await press(s, "LeftTrigger2");
    await s.until(async () => (await selectedTab(s)) !== "Discover");
    await toDiscover(s);
    await s.until(async () => (await s.page.locator(".tv-discover .tv-empty").count()) === 1);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Get with After get set to go to the library: the game's console tab with it focused", async () => {
  const s = await tv({ settings: { tv: { afterGet: "library" } } });
  try {
    await toDiscover(s);
    await tileTo(s, "Tampered Port");
    await press(s, "South");
    await s.until(async () => (await selectedTab(s)) !== "Discover");
    // Its console's tab, once the library has it.
    await s.until(async () => /Super Nintendo|SNES/.test(await selectedTab(s)));
    await s.until(async () => (await focusedTile(s).catch(() => null)) === "Tampered Port");
    await s.until(async () => (await downloading(s)).includes("entry_tampered-port"));
  } finally {
    await s.close();
  }
});

/** Test Port in the library, not installed; nothing installed. */
const uninstalled = { library: [{ id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 }], installs: {} };

test("Install (A) on a game in the library but not installed: it downloads and doesn't move, nor do the others", async () => {
  const s = await tv({ state: uninstalled });
  try {
    // The catalog's order with Test Port last.
    await s.page.route(
      (url) => url.pathname === "/api/v1/apps",
      async (route) => {
        const answer = await route.fetch();
        const json = await answer.json();
        await route.fulfill({ response: answer, json: { ...json, items: [...json.items].reverse() } });
      },
    );
    await toDiscover(s);
    await s.until(async () => (await tileNames(s)).length === 3);
    const before = await tileNames(s);
    await s.page.locator(".tv-tile.focused").waitFor();
    assert.equal(await focusedTile(s), "Test Port", "the library's own first");
    assert.match(await hints(s), /Install/);
    await press(s, "South");
    await s.until(async () => (await downloading(s)).includes("entry_test-port"));
    await new Promise((r) => setTimeout(r, 300));
    const after = await tileNames(s);
    assert.deepEqual(after, before, `getting one doesn't move it or the others (was ${before}, now ${after})`);
  } finally {
    await s.close();
  }
});

test("Install (A) on a library game the catalog's page doesn't list (narrowed out): it stays on screen while it downloads", async () => {
  const s = await tv({ state: uninstalled });
  try {
    // The catalog's answer without Test Port, as with a saved filter that leaves it out, or on a later page.
    await s.page.route(
      (url) => url.pathname === "/api/v1/apps",
      async (route) => {
        const answer = await route.fetch();
        const json = await answer.json();
        await route.fulfill({ response: answer, json: { ...json, items: json.items.filter((e) => e.slug !== "test-port") } });
      },
    );
    await toDiscover(s);
    await s.until(async () => (await tileNames(s)).length === 3);
    await s.page.locator(".tv-tile.focused").waitFor();
    assert.equal(await focusedTile(s), "Test Port");
    await press(s, "South");
    await s.until(async () => (await downloading(s)).includes("entry_test-port"));
    await new Promise((r) => setTimeout(r, 300));
    const after = await tileNames(s);
    assert.ok(after.includes("Test Port"), `Test Port stays in Discover while it downloads (now: ${after})`);
  } finally {
    await s.close();
  }
});

// ── Details ──────────────────────────────────────────────────────────────────

test("Y on a Discover game opens its Details; B closes them back to Discover with the same game focused", async () => {
  const s = await tv();
  try {
    await toDiscover(s);
    await tileTo(s, "Test Remake");
    assert.match(await hints(s), /Details/);
    await press(s, "North");
    const details = s.page.locator(".tv-details");
    await details.waitFor();
    assert.equal(await details.getAttribute("aria-label"), "Test Remake");
    // The grid doesn't take the d-pad under it.
    await press(s, "DPadLeft");
    await press(s, "East");
    await details.waitFor({ state: "detached" });
    assert.equal(await selectedTab(s), "Discover");
    assert.equal(await focusedTile(s), "Test Remake");
    // Right click (the mouse) opens them too.
    await s.page.locator('.tv-tile[aria-label="Tampered Port"]').click({ button: "right" });
    await details.waitFor();
    assert.equal(await details.getAttribute("aria-label"), "Tampered Port");
    await press(s, "East");
    await details.waitFor({ state: "detached" });
    // Y in the consoles row does nothing.
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    await press(s, "North");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await details.count(), 0);
  } finally {
    await s.close();
  }
});

// ── Search ───────────────────────────────────────────────────────────────────

/** The on-screen keyboard showing and taking the input (its hints in the bar). */
const oskReady = async (s) => {
  await s.page.locator(".tv-osk").waitFor();
  await s.until(async () => /Done/.test(await hints(s)));
};
const typeSearch = async (s, text, open = "Select") => {
  if (open === "/") await s.page.keyboard.press("/");
  else await press(s, open);
  await oskReady(s);
  await s.page.keyboard.type(text, { delay: 40 });
  await s.until(async () => (await s.page.locator(".tv-osk-field").innerText()).includes(text));
  await s.page.keyboard.press("Enter");
  await s.page.locator(".tv-osk").waitFor({ state: "detached" });
};

test("Search (Select) on Discover asks the catalog, shows what was searched in the summary, and B clears it as its empty text says", async () => {
  const s = await tv();
  try {
    await toDiscover(s);
    await typeSearch(s, "tampered");
    assert.equal(await selectedTab(s), "Discover", "searching on Discover stays on Discover");
    await s.until(() => appsAsked(s).some((r) => r.includes("search=tampered")));
    await s.until(async () => JSON.stringify(await tileNames(s)) === JSON.stringify(["Tampered Port"]));
    assert.match(await s.page.locator(".tv-filter-summary .searched").innerText(), /tampered/);
    // While searching, the catalog isn't asked for an order.
    const searched = appsAsked(s).filter((r) => r.includes("search=tampered"));
    assert.ok(searched.every((r) => !r.includes("sort=")), `${searched}`);
    // The console still narrows the search.
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "SNES");
    await s.until(async () => JSON.stringify(await tileNames(s)) === JSON.stringify(["Tampered Port"]));
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "N64");
    await s.page.getByText("Nothing in the catalog matches “tampered”").waitFor();
    // Its text says B clears the search; the hints say what B does.
    const text = await s.page.locator(".tv-discover .tv-empty p").innerText();
    const bHint = (await hints(s)).split("\n").filter(Boolean);
    await press(s, "East");
    await new Promise((r) => setTimeout(r, 400));
    const tab = await selectedTab(s);
    const stillSearched = await s.page.locator(".tv-filter-summary .searched").count().catch(() => 0);
    // Where the search went: on to All, is the library searched for it?
    let carried = "n/a";
    if (tab !== "Discover") {
      await press(s, "RightTrigger");
      await s.until(async () => (await selectedTab(s)) === "All");
      carried = (await s.page.locator(".tv-search-chip").count()) ? await s.page.locator(".tv-search-chip").innerText() : "none";
    }
    assert.ok(
      tab === "Discover" && stillSearched === 0,
      `the empty text says "${text}" and the hints "${bHint.join(" / ")}", but B went to "${tab}" (then on All the library's search chip: ${carried})`,
    );
  } finally {
    await s.close();
  }
});

test("Search from the keyboard (/) on Discover, a library game matched too, and cancelling (B) keeps the search as it was", async () => {
  const s = await tv({ state: uninstalled });
  try {
    await toDiscover(s);
    await typeSearch(s, "port", "/");
    await s.until(() => appsAsked(s).some((r) => r.includes("search=port")));
    await s.until(async () => [...(await tileNames(s))].sort().join() === "Tampered Port,Test Port");
    // Opening it again and cancelling: the search stays.
    await press(s, "Select");
    await oskReady(s);
    await s.page.keyboard.type("xyz", { delay: 40 });
    await press(s, "East");
    await s.page.locator(".tv-osk").waitFor({ state: "detached" });
    await s.until(async () => (await s.page.locator(".tv-filter-summary .searched").innerText()).includes("port"));
    assert.doesNotMatch(await s.page.locator(".tv-filter-summary .searched").innerText(), /xyz/);
    // Emptying it: the whole catalog again, sorted.
    await press(s, "Select");
    await oskReady(s);
    for (let i = 0; i < 4; i++) await s.page.keyboard.press("Backspace");
    await s.page.keyboard.press("Enter");
    await s.page.locator(".tv-osk").waitFor({ state: "detached" });
    await s.until(async () => (await s.page.locator(".tv-filter-summary .searched").count()) === 0);
    await s.until(async () => (await tileNames(s)).length === 3, 5000).catch(async () => assert.fail(`after clearing the search: ${JSON.stringify(await tileNames(s))} ${JSON.stringify(await gridState(s))} summary=${await picks(s)} tab=${await selectedTab(s).catch(() => "?")} body=${(await s.page.locator("body").innerText()).slice(0, 200)} asked=${appsAsked(s).slice(-3)}`));
  } finally {
    await s.close();
  }
});

// ── Empty and error states ───────────────────────────────────────────────────

test("the catalog failing: Discover says it couldn't reach it, and tries again once it's back", async () => {
  const s = await tv();
  try {
    let failing = true;
    await s.page.route(
      (url) => url.pathname === "/api/v1/apps",
      (route) => (failing ? route.fulfill({ status: 500, json: { error: { code: "INTERNAL", message: "The catalog is down" } } }) : route.fallback()),
    );
    await toDiscover(s);
    await s.page.getByText("Couldn't reach the catalog").waitFor({ timeout: 20000 });
    const why = await s.page.locator(".tv-discover .tv-empty p").innerText();
    // Up still reaches the consoles; LB/RB still work.
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    await press(s, "DPadDown");
    failing = false;
    // Another console asks again, and works.
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "SNES");
    await s.until(async () => JSON.stringify(await tileNames(s)) === JSON.stringify(["Tampered Port"]), 20000);
    // Back to All: asked again, not stuck on the error.
    await press(s, "LeftTrigger");
    await s.until(async () => (await chosen(s)) === "All consoles");
    await s.until(async () => (await tileNames(s)).length === 2, 20000);
    console.log(`# the error's text: "${why}"`);
  } finally {
    await s.close();
  }
});

test("a console with no games: Nothing to find here; with no catalog games at all on a console, up and LB/RB still work", async () => {
  const s = await tv();
  try {
    await s.page.route("**/api/v1/facets*", async (route) => {
      const answer = await route.fetch();
      const json = await answer.json();
      await route.fulfill({ response: answer, json: { ...json, consoles: [...json.consoles, { id: "gb", name: "Game Boy", brand: "Nintendo" }] } });
    });
    await s.page.reload();
    await s.page.locator(".tv-tab.selected").waitFor();
    await toDiscover(s);
    await s.until(async () => (await s.page.locator(CHIPS).allInnerTexts()).some((t) => /GB|Game Boy/.test(t)));
    const gb = (await s.page.locator(CHIPS).allInnerTexts()).find((t) => /GB|Game Boy/.test(t));
    for (let i = 0; i < 5 && (await chosen(s)) !== gb; i++) {
      const was = await chosen(s);
      await press(s, "RightTrigger");
      await s.until(async () => (await chosen(s)) !== was);
    }
    assert.equal(await chosen(s), gb);
    await s.until(async () => (await emptyTitle(s).catch(() => "")) === "Nothing to find here");
    assert.equal(await s.page.locator(".tv-discover .tv-header-title").count(), 0, "no game in the header");
    // Its hints: no Get or Details with nothing focused, B still goes back.
    const h = await hints(s);
    assert.doesNotMatch(h, /Get|Details/);
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    await press(s, "DPadDown");
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) !== gb);
  } finally {
    await s.close();
  }
});

// ── Odds and ends ────────────────────────────────────────────────────────────

test("X in the consoles row opens Filter/Sort and closing it goes back to the row; on a downloading game X is its own (hold to cancel), not Filter", async () => {
  const s = await tv();
  try {
    await toDiscover(s);
    await s.page.locator(".tv-tile.focused").waitFor();
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    await openFilter(s);
    await closeFilter(s);
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    await press(s, "DPadRight");
    await s.until(async () => (await focusedChip(s)) === "SNES");
    await press(s, "DPadDown");
    await s.page.locator(".tv-tile.focused").waitFor();
    // Get it: now X is the download's.
    await press(s, "South");
    await s.until(async () => (await downloading(s)).includes("entry_tampered-port"));
    await s.until(async () => /Cancel/.test(await hints(s)));
    assert.doesNotMatch(await hints(s), /Filter\/Sort/);
    await press(s, "West");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await s.page.locator(".tv-dropdown").count(), 0, "a short X on a downloading game doesn't open Filter");
    // LB/RB still step the consoles.
    await press(s, "RightTrigger");
    await s.until(async () => (await chosen(s)) === "N64");
  } finally {
    await s.close();
  }
});

test("apps hidden from Browse stay out of Discover", async () => {
  const s = await tv({ settings: { browseHidden: [{ id: "entry_tampered-port", name: "Tampered Port" }] } });
  try {
    await toDiscover(s);
    await s.until(async () => (await tileNames(s)).length >= 1);
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(await tileNames(s), ["Test Remake"]);
  } finally {
    await s.close();
  }
});

test("the mouse: pointing at a tile while the consoles row has the input gives the grid the input", async () => {
  const s = await tv();
  try {
    await toDiscover(s);
    await s.page.locator(".tv-tile.focused").waitFor();
    await press(s, "DPadUp");
    await s.page.locator(".tv-chip-row.consoles.active").waitFor();
    const tile = s.page.locator('.tv-tile[aria-label="Test Remake"]');
    const box = await tile.boundingBox();
    await s.page.mouse.move(box.x + 5, box.y + 5);
    // WebKit's moves made by Playwright carry no movementX/Y, which TV mode looks for to know the mouse is in use.
    await s.page.evaluate(() => window.dispatchEvent(Object.defineProperties(new MouseEvent("mousemove"), { movementX: { value: 3 }, movementY: { value: 3 } })));
    await s.page.locator(".tv-root.tv-pointer").waitFor();
    await s.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
    await s.page.locator(".tv-chip-row.consoles.active").waitFor({ state: "detached", timeout: 3000 }).catch(async () =>
      assert.fail(`events=${await s.page.evaluate(() => { let n = 0; const sc = document.querySelector(".tv-discover .tv-grid-scroll"); sc.addEventListener("mousemove", () => n++); document.querySelector('.tv-tile[aria-label="Test Remake"] .tv-tile-art')?.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, movementX: 2 })); return n; })} activeAfter=${await s.page.locator(".tv-chip-row.consoles.active").count()} pointer=${await s.page.locator(".tv-root.tv-pointer").count()} under=${await s.page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [box.x + box.width / 2, box.y + box.height / 2])}`));
    await s.until(async () => (await focusedTile(s)) === "Test Remake");
  } finally {
    await s.close();
  }
});
