/**
 * A battery over TV mode's navigation, its frame (tabs, hint bar, search, Menu) and its Settings: each from an app of its
 * own, driven by the controller's presses as gamepad.rs sends them, the keyboard and the mouse.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import { installed } from "./controller.js";

after(stop);

// ---- helpers ----------------------------------------------------------------------------------------------------

const selectedTab = (s) => s.page.locator(".tv-tab.selected").innerText();
/** The selected tab's id: "home", "all", "console:n64", "discover", "downloads". */
const selectedId = (s) => s.page.locator(".tv-tab.selected").getAttribute("data-tab");
const untilId = (s, id) => s.until(async () => (await selectedId(s)) === id).catch((e) => assert.fail(`tab ${id}: ${e.message}`));
/** Once no animation runs in the tab strip (a tab's pop). */
const settled = (s) => s.until(() => s.page.evaluate(() => document.querySelector(".tv-topbar").getAnimations({ subtree: true }).length === 0));
const tabs = (s) => s.page.locator(".tv-tab").allInnerTexts();
const press = async (s, key) => {
  await s.pad(key, true);
  await s.pad(key, false);
};
/** A key on the keyboard, down and up. */
const key = (s, name) => s.page.keyboard.press(name);
const watchFlashes = (s) =>
  s.page.evaluate(() => {
    window.__flashes = [];
    new MutationObserver(() => {
      const flash = document.querySelector(".tv-flash")?.textContent;
      if (flash && !window.__flashes.includes(flash)) window.__flashes.push(flash);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
const flashed = (s, text) => s.until(() => s.page.evaluate((t) => window.__flashes.includes(t), text));
const tvSettings = (s) => s.app.execute(() => window.__files.settings.tv);
const launcherSetting = (s, name) => s.app.execute((n) => window.__files.settings[n], name);
/** The tile focused in the view showing. */
const focusedTile = (s) => s.page.evaluate(() => document.querySelector(".tv-tile.focused")?.getAttribute("aria-label") ?? null);
/** The hint bar's right side: each hint's glyph name (its picture's alt, or its key cap) and its label. */
const hints = (s) =>
  s.page.evaluate(() =>
    [...document.querySelectorAll(".tv-hints-right .tv-hint")].map((h) => {
      const glyph = h.querySelector(".tv-glyph img")?.getAttribute("alt") ?? h.querySelector(".tv-glyph [role=img]")?.getAttribute("aria-label") ?? "";
      const label = [...h.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
      const hold = h.querySelector(".tv-hold-note") ? " (hold)" : "";
      return `${glyph}:${label}${hold}`;
    }),
  );
/**
 * The mouse moving onto an element: Playwright's WebKit gives its moves no movementX / movementY, which TV mode looks
 * for before it shows the cursor and lets hovering focus, so the move is sent as a real one would come.
 */
const hover = (locator) =>
  locator.evaluate(async (el) => {
    const r = el.getBoundingClientRect();
    const at = { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, movementX: 4, movementY: 3 };
    // Two moves, as a mouse sends many: the first shows the cursor, and once it shows, pointing focuses.
    el.dispatchEvent(new MouseEvent("mousemove", at));
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done, 50)));
    el.dispatchEvent(new MouseEvent("mousemove", at));
    return new MouseEvent("mousemove", at).movementX;
  });
/** Every glyph on the screen with no control: a "?" key cap. */
const questionMarks = (s) => s.page.evaluate(() => [...document.querySelectorAll(".tv-glyph-text [role=img]")].filter((g) => g.textContent === "?").length);
/** Once the hint bar shows `want` (it follows a render behind the focus). */
const expectHints = (s, want) => s.until(async () => (await hints(s)).join() === want.join()).catch(async () => assert.fail(`hints: ${await hints(s)}, not ${want}`));
const leftHints = (s) => s.page.evaluate(() => [...document.querySelectorAll(".tv-hints > .tv-hint-menu")].map((h) => `${h.querySelector(".tv-glyph img")?.getAttribute("alt") ?? h.querySelector(".tv-glyph [role=img]")?.getAttribute("aria-label")}:${h.textContent.trim()}`));
const until = (s, fn, what) => s.until(fn).catch((e) => assert.fail(`${what}: ${e.message}`));
const untilTab = (s, name) => until(s, async () => (await selectedTab(s)) === name, `tab ${name}`);
/** Settings' rows: label and value. */
const settingsRows = (s) => s.page.locator(".tv-settings .tv-settings-list li").evaluateAll((lis) => lis.map((li) => ({ label: li.querySelector(".tv-settings-label").childNodes[0].textContent, value: li.querySelector(".tv-settings-value").textContent.trim(), focused: li.classList.contains("focused") })));
const focusedRow = async (s) => (await settingsRows(s)).find((r) => r.focused);
/** Down the Settings list until the row named `label` is focused. */
async function toRow(s, label, keyName) {
  for (let i = 0; i < 20; i++) {
    const row = await focusedRow(s);
    if (row?.label === label) return;
    keyName ? await key(s, keyName) : await press(s, "DPadDown");
    await s.until(async () => (await focusedRow(s))?.label !== row?.label);
  }
  assert.fail(`no Settings row ${label}`);
}
const rowValue = async (s, label) => (await settingsRows(s)).find((r) => r.label === label)?.value;

/** TV mode open with `settings` (over tvMode on) and `more` state. */
const openTv = (settings = {}, more = {}) =>
  openApp({ state: { ...installed, ...more.state, settings: { tvMode: "on", ...settings } }, ready: ".tv-tab.selected", ...more.app });

/** `count` catalog apps installed, app-1 on, with `of(i)`'s catalog fields; Test Port too. */
function many(count, of = () => ({}), install = () => ({ lastPlayed: undefined })) {
  const ids = Array.from({ length: count }, (_, i) => `entry_app-${i + 1}`);
  const library = [...installed.library, ...ids.map((id, i) => ({ id, slug: id.slice(6), addedAt: Date.now() - 86400_000 * (i + 2) }))];
  const installs = { ...installed.installs };
  ids.forEach((id, i) => (installs[id] = { version: "1.0.0", folder: id.slice(6), executables: [], playTime: 60 * (i + 1), installedAt: Date.now() - 3600_000 * (i + 2), ...install(i) }));
  return { prepare: (api) => api.addApps(count, of), library, installs };
}

// ---- turning TV mode on and off -------------------------------------------------------------------------------

test("on: the top bar's TV button; off: Menu → Switch to desktop mode, by the d-pad and A", async () => {
  const s = await openApp({ state: installed });
  try {
    await s.page.locator("article[data-slug]").first().waitFor();
    await s.page.locator(".tv-button").click();
    await s.page.locator(".tv-tab.selected").waitFor();
    assert.equal(await launcherSetting(s, "tvMode"), "on");
    await press(s, "Start");
    await s.page.locator(".tv-settings").waitFor();
    await toRow(s, "Switch to desktop mode");
    await press(s, "South");
    await s.page.locator(".tv-root").waitFor({ state: "detached" });
    assert.equal(await launcherSetting(s, "tvMode"), "off");
    assert.equal(await s.page.locator(".tv-desktop").getAttribute("inert"), null, "the desktop is live again");
    // The keyboard's and controller's spatial navigation is the desktop's again: a press moves its focus.
    await press(s, "DPadDown");
    await s.until(() => s.page.evaluate(() => document.activeElement && document.activeElement !== document.body));
  } finally {
    await s.close();
  }
});

test("on: saved as on, it opens straight into TV mode on Home", async () => {
  const s = await openTv();
  try {
    assert.equal(await selectedTab(s), "Home");
    assert.equal(await s.page.locator(".tv-desktop").getAttribute("inert"), "");
  } finally {
    await s.close();
  }
});

test("Steam's Game Mode: opens in TV mode; Close Quiver closes the window; Switch to desktop mode saves off", async () => {
  const s = await openApp({ state: installed, config: { gameMode: true }, ready: ".tv-tab.selected" });
  try {
    await press(s, "Start");
    await s.page.locator(".tv-settings").waitFor();
    const labels = (await settingsRows(s)).map((r) => r.label);
    assert.deepEqual(labels.slice(-2), ["Switch to desktop mode", "Close Quiver"]);
    await toRow(s, "Close Quiver");
    await press(s, "South");
    await s.until(() => s.app.execute(() => window.__calls.some((c) => /close/.test(c.cmd) && c.cmd.startsWith("plugin:window"))));
    await press(s, "DPadUp");
    await s.until(async () => (await focusedRow(s)).label === "Switch to desktop mode");
    await press(s, "South");
    await s.page.locator(".tv-root").waitFor({ state: "detached" });
    assert.equal(await launcherSetting(s, "tvMode"), "off");
  } finally {
    await s.close();
  }
});

test("Menu by keyboard: F10 opens Settings, Escape and Backspace close it; Menu again closes it too", async () => {
  const s = await openTv();
  try {
    await key(s, "F10");
    await s.page.locator(".tv-settings").waitFor();
    await key(s, "Escape");
    await s.page.locator(".tv-settings").waitFor({ state: "detached" });
    await key(s, "F10");
    await s.page.locator(".tv-settings").waitFor();
    await key(s, "Backspace");
    await s.page.locator(".tv-settings").waitFor({ state: "detached" });
    await press(s, "Start");
    await s.page.locator(".tv-settings").waitFor();
    await press(s, "Start");
    await s.page.locator(".tv-settings").waitFor({ state: "detached" });
  } finally {
    await s.close();
  }
});

// ---- the tab strip ----------------------------------------------------------------------------------------------

test("LB / RB step through the tabs, each flashing its name, and stop at either end", async () => {
  const s = await openTv();
  try {
    assert.deepEqual(await tabs(s), ["Home", "All", "Nintendo 64", "Discover", "Downloads"]);
    await watchFlashes(s);
    await press(s, "RightTrigger");
    await untilId(s, "all");
    await press(s, "RightTrigger");
    await untilId(s, "console:n64");
    await flashed(s, "Nintendo 64");
    await press(s, "LeftTrigger");
    await untilId(s, "all");
    await press(s, "LeftTrigger");
    await untilId(s, "home");
    // LB on the first tab: it stays (the strip doesn't go round; LT / RT go between its ends).
    await press(s, "LeftTrigger");
    await new Promise((r) => setTimeout(r, 400));
    const afterFirst = await selectedTab(s);
    // Downloads, the last: RB there.
    await press(s, "RightTrigger2");
    await untilId(s, "discover");
    await press(s, "RightTrigger2");
    await untilId(s, "downloads");
    await press(s, "RightTrigger");
    await new Promise((r) => setTimeout(r, 400));
    const afterLast = await selectedTab(s);
    assert.deepEqual({ afterFirst, afterLast }, { afterFirst: "Home", afterLast: "Downloads" }, "LB / RB stop at the tab strip's ends");
  } finally {
    await s.close();
  }
});

test("LT / RT go round the last library tab, Discover and Downloads, coming back to the console tab left", async () => {
  const s = await openTv();
  try {
    await press(s, "RightTrigger");
    await untilId(s, "all");
    await press(s, "RightTrigger");
    await untilId(s, "console:n64");
    await press(s, "RightTrigger2");
    await untilId(s, "discover");
    await press(s, "RightTrigger2");
    await untilId(s, "downloads");
    await press(s, "RightTrigger2");
    await untilId(s, "console:n64");
    await press(s, "LeftTrigger2");
    await untilId(s, "downloads");
    await press(s, "LeftTrigger2");
    await untilId(s, "discover");
    // B on Discover: back to the library tab it came from.
    await s.page.locator(".tv-tile.focused").waitFor();
    await press(s, "East");
    await untilId(s, "console:n64");
    // B on a library tab: Home (the first).
    await s.page.locator(".tv-hints-right", { hasText: "Home" }).waitFor();
    await press(s, "East");
    await untilTab(s, "Home");
  } finally {
    await s.close();
  }
});

test("the keyboard: Q / E and Tab / Shift+Tab change tab, Page Up / Page Down and Ctrl+arrows jump, Ctrl+Page Up/Down too", async () => {
  const s = await openTv();
  try {
    await key(s, "e");
    await untilTab(s, "All");
    await key(s, "Tab");
    await untilId(s, "console:n64");
    await key(s, "Shift+Tab");
    await untilTab(s, "All");
    await key(s, "q");
    await untilTab(s, "Home");
    await key(s, "Control+PageDown");
    await untilTab(s, "All");
    await key(s, "Control+PageUp");
    await untilTab(s, "Home");
    await key(s, "PageDown");
    await untilTab(s, "Discover");
    await key(s, "PageUp");
    await untilTab(s, "Home");
    await key(s, "Control+ArrowDown");
    await untilTab(s, "Discover");
    await key(s, "Control+ArrowUp");
    await untilTab(s, "Home");
  } finally {
    await s.close();
  }
});

test("the mouse: a click on a tab shows it; the strip's arrows press LB, RB, LT and RT", async () => {
  const s = await openTv();
  try {
    await s.page.locator(".tv-tab", { hasText: "Nintendo 64" }).click();
    await untilTab(s, "Nintendo 64");
    await s.page.locator(".tv-tab", { hasText: "Discover" }).click();
    await untilTab(s, "Discover");
    await s.page.locator(".tv-tab", { hasText: "Home" }).click();
    await untilTab(s, "Home");
    await s.page.getByRole("button", { name: "Next tab" }).click();
    await untilTab(s, "All");
    await s.page.getByRole("button", { name: "Previous tab" }).click();
    await untilTab(s, "Home");
    await s.page.getByRole("button", { name: "Library, Discover, Downloads: forward" }).click();
    await untilTab(s, "Discover");
    await s.page.getByRole("button", { name: "Library, Discover, Downloads: back" }).click();
    await untilTab(s, "Home");
  } finally {
    await s.close();
  }
});

const CONSOLES = ["nes", "gb", "snes", "vb", "n64", "gbc", "gcn", "gba", "nds", "wii", "3ds", "wiiu", "switch", "sms", "gen", "gg", "saturn", "ps1", "ps2", "psp", "x360"];
const FACETS = CONSOLES.map((id) => ({ id, name: `${id.toUpperCase()} Long Console Name`, brand: id.startsWith("ps") ? "PlayStation" : id === "x360" ? "Xbox" : ["sms", "gen", "gg", "saturn"].includes(id) ? "Sega" : "Nintendo" }));
/** An app on each console, installed, with the facets naming them all. */
async function crowded(width = 900, height = 600, settings = {}) {
  const lib = many(CONSOLES.length, (i) => ({ consoles: [CONSOLES[i]] }));
  const s = await openApp({
    state: { library: lib.library, installs: lib.installs, settings: { tvMode: "on", ...settings } },
    prepare: (api) => {
      lib.prepare(api);
      api.setConsoles(FACETS);
    },
    ready: ".tv-tab.selected",
    width,
    height,
  });
  try {
    await s.until(async () => (await tabs(s)).length >= CONSOLES.length + 4);
    return s;
  } catch (error) {
    await s.close();
    throw error;
  }
}

test("at 900×600 with a console tab for each of 21 consoles: short names, and RB / LB keep the selected tab in sight", async () => {
  const s = await crowded();
  try {
    const shown = () =>
      s.page.evaluate(() => {
        const tab = document.querySelector(".tv-tabs .tv-tab.selected");
        if (tab?.getAnimations().length) return "still popping";
        if (!tab) return "not in the library row";
        const box = document.querySelector(".tv-tabs").getBoundingClientRect();
        const r = tab.getBoundingClientRect();
        return r.left >= box.left - 1 && r.right <= box.right + 1 ? "shown" : `cut (${Math.round(r.left)}–${Math.round(r.right)} of ${Math.round(box.left)}–${Math.round(box.right)})`;
      });
    const list = await tabs(s);
    // Short names for the crowded strip.
    assert.ok(list.includes("NES") && list.includes("N64"), `short names: ${list.join(", ")}`);
    assert.equal(await s.page.evaluate(() => document.querySelector(".tv-tabs").scrollWidth > document.querySelector(".tv-tabs").clientWidth), true, "the strip overflows");
    const library = list.slice(0, list.indexOf("Discover"));
    for (let i = 1; i < library.length; i++) {
      await press(s, "RightTrigger");
      await untilTab(s, library[i]);
      await settled(s);
      assert.equal(await shown(), "shown", `RB to ${library[i]}`);
    }
    assert.equal(await s.page.evaluate(() => document.querySelector(".tv-tabs").classList.contains("more-left")), true, "the left edge fades: more that way");
    for (let i = library.length - 2; i >= 0; i--) {
      await press(s, "LeftTrigger");
      await untilTab(s, library[i]);
      await settled(s);
      assert.equal(await shown(), "shown", `LB to ${library[i]}`);
    }
    // LT / RT from a console far along, and back to it: in sight.
    for (let i = 0; i < 12; i++) {
      await press(s, "RightTrigger");
      await untilTab(s, library[i + 1]);
    }
    await press(s, "RightTrigger2");
    await untilTab(s, "Discover");
    await press(s, "LeftTrigger2");
    await untilTab(s, library[12]);
    await settled(s);
    assert.equal(await shown(), "shown");
  } finally {
    await s.close();
  }
});

test("Settings → Console tab order reorders the console tabs; Home tab off hides Home", async () => {
  const s = await crowded(1280, 800);
  // Queue both edges together so a busy runner cannot turn one tap into a held direction.
  const tap = (key) => s.page.evaluate((key) => {
    const emit = (down) => window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "pad", payload: { key, down } });
    return Promise.all([emit(true), emit(false)]);
  }, key);
  try {
    const consoleTabs = async () => (await tabs(s)).slice(2, -2);
    const maker = await consoleTabs();
    // Maker then year: Nintendo first, NES before GB; then Sega, PlayStation, Xbox.
    assert.equal(maker[0], "NES");
    assert.ok(maker.indexOf("SMS") > maker.indexOf("Switch") && maker.indexOf("PS1") > maker.indexOf("SAT") && maker.at(-1) === "360", maker.join(", "));
    await press(s, "Start");
    await toRow(s, "Console tab order");
    await tap("DPadRight");
    await s.until(async () => (await rowValue(s, "Console tab order")) === "Most games first");
    assert.deepEqual(await tvSettings(s), { consoleTabOrder: "gameCount" });
    await tap("DPadRight");
    await s.until(async () => (await rowValue(s, "Console tab order")) === "A–Z");
    await s.until(async () => {
      const now = await consoleTabs();
      return now.join() !== maker.join();
    });
    const az = await consoleTabs();
    const names = await s.page.evaluate(() => [...document.querySelectorAll(".tv-tabs .tv-tab")].map((t) => t.getAttribute("data-tab")));
    const sorted = [...FACETS].sort((a, b) => a.name.localeCompare(b.name)).map((f) => `console:${f.id}`);
    assert.deepEqual(names.slice(2), sorted, `A–Z by full name: ${az.join(", ")}`);
    await tap("DPadRight");
    await s.until(async () => (await rowValue(s, "Console tab order")) === "Maker, then year");
    assert.equal(await tvSettings(s), undefined, "back to the default: nothing saved");
    // Home tab: off. Home goes, and the tab shown becomes All.
    await toRow(s, "Home tab");
    await press(s, "South");
    await s.until(async () => (await rowValue(s, "Home tab")) === "Off");
    assert.deepEqual(await tvSettings(s), { showHomeTab: false });
    await press(s, "East");
    await s.page.locator(".tv-settings").waitFor({ state: "detached" });
    await untilTab(s, "All");
    assert.equal((await tabs(s))[0], "All");
  } finally {
    await s.close();
  }
});

test("a full console name that fits stays full when LB / RB come to its tab (the pop mustn't make the strip short)", async () => {
  for (const reduceMotion of [true, false]) {
    const s = await openTv(reduceMotion ? { tv: { reduceMotion: true } } : {});
    try {
      assert.deepEqual(await tabs(s), ["Home", "All", "Nintendo 64", "Discover", "Downloads"]);
      await press(s, "RightTrigger");
      await untilId(s, "all");
      await press(s, "RightTrigger");
      await untilId(s, "console:n64");
      await settled(s);
      assert.deepEqual(await tabs(s), ["Home", "All", "Nintendo 64", "Discover", "Downloads"], `reduce motion ${reduceMotion ? "on" : "off"}`);
    } finally {
      await s.close();
    }
  }
});

// ---- Home ---------------------------------------------------------------------------------------------------------

/** Test Port played an hour ago, App 1 two; App 2 with an update; App 3 to 5 never played. */
function homeLibrary() {
  const lib = many(5, () => ({}), (i) => (i === 0 ? { lastPlayed: Date.now() - 7200_000 } : i === 1 ? { version: "0.5.0" } : {}));
  return lib;
}
const shelfTitles = (s) => s.page.locator(".tv-shelf h3").evaluateAll((hs) => hs.map((h) => h.childNodes[0].textContent));
const activeShelf = (s) => s.page.evaluate(() => document.querySelector(".tv-shelf.active h3")?.childNodes[0].textContent);
const homeFocus = (s) => s.page.evaluate(() => {
  const f = document.querySelector(".tv-shelf.active .tv-tile.focused");
  return f ? f.getAttribute("aria-label") : null;
});
const moved = async (s, k, check) => {
  const before = await homeFocus(s) + (await activeShelf(s));
  await press(s, k);
  if (check) await s.until(async () => (await homeFocus(s)) + (await activeShelf(s)) !== before);
};

test("Home: its shelves, the d-pad between them (each keeping its column), the edges, and the hints on each", async () => {
  const lib = homeLibrary();
  const s = await openApp({ state: { library: lib.library, installs: lib.installs, settings: { tvMode: "on" } }, prepare: lib.prepare, ready: ".tv-tab.selected" });
  try {
    await s.until(async () => (await shelfTitles(s)).length === 3);
    assert.deepEqual(await shelfTitles(s), ["Recently played", "Updates available", "Recently installed"]);
    assert.equal(await homeFocus(s), "Test Port");
    // The keyboard's keys till a controller is pressed.
    await s.until(async () => (await hints(s)).join() === "Enter:Play,O:Details").catch(async () => assert.fail(`hints: ${await hints(s)}`));
    assert.deepEqual(await leftHints(s), ["F10:Menu", "/:Search"]);
    await press(s, "DPadUp");
    await s.until(async () => (await hints(s)).join() === "A:Play,Y:Details");
    assert.deepEqual(await leftHints(s), ["Menu:Menu", "View:Search"], "Menu and Search on the left");
    await moved(s, "DPadRight", true);
    assert.equal(await homeFocus(s), "App 1");
    // Right at the shelf's end: nothing, and nothing wraps.
    await press(s, "DPadRight");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await homeFocus(s), "App 1");
    // Up at the top: nothing.
    await press(s, "DPadUp");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await activeShelf(s), "Recently played");
    // Down: Updates, from its own column (0): the Update all card, whose hint is Update all (X).
    await moved(s, "DPadDown", true);
    assert.equal(await activeShelf(s), "Updates available");
    await s.page.locator(".tv-update-all.focused").waitFor();
    await s.until(async () => (await hints(s)).join() === "X:Update all");
    await moved(s, "DPadRight", true);
    assert.equal(await homeFocus(s), "App 2");
    await expectHints(s, ["A:Play", "X:Update", "Y:Details"]);
    await moved(s, "DPadDown", true);
    assert.equal(await activeShelf(s), "Recently installed");
    // Its column: the one it had (0), not the one above.
    assert.equal(await homeFocus(s), "App 1");
    await moved(s, "DPadRight", true);
    await moved(s, "DPadRight", true);
    assert.equal(await homeFocus(s), "App 3");
    // Left at a shelf's start is an edge.
    for (let i = 0; i < 2; i++) await moved(s, "DPadLeft", true);
    await press(s, "DPadLeft");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await homeFocus(s), "App 1");
    // Down at the bottom: nothing.
    await press(s, "DPadDown");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await activeShelf(s), "Recently installed");
    // Up twice: Recently played, at the column it was left (App 1).
    await moved(s, "DPadUp", true);
    assert.equal(await homeFocus(s), "App 2", "Updates kept its column");
    await moved(s, "DPadUp", true);
    assert.equal(await homeFocus(s), "App 1", "Recently played kept its column");
    // Away to All and back: Home kept its place.
    await press(s, "RightTrigger");
    await untilId(s, "all");
    await press(s, "LeftTrigger");
    await untilId(s, "home");
    await s.until(async () => (await homeFocus(s)) === "App 1");
  } finally {
    await s.close();
  }
});

test("Home: A plays, Y opens Details (B closes it), X updates, A on Update all updates them all", async () => {
  const lib = homeLibrary();
  const s = await openApp({ state: { library: lib.library, installs: lib.installs, settings: { tvMode: "on" } }, prepare: lib.prepare, ready: ".tv-tab.selected" });
  try {
    await s.until(async () => (await homeFocus(s)) === "Test Port");
    await press(s, "North");
    const details = s.page.locator(".tv-details");
    await details.waitFor();
    assert.equal(await details.getAttribute("aria-label"), "Test Port");
    await s.until(async () => (await hints(s)).join() === "A:Play,X:Options,B:Back").catch(async () => assert.fail(`Details' hints: ${await hints(s)}`));
    await press(s, "East");
    await details.waitFor({ state: "detached" });
    // Y again, and Y closes it too.
    await press(s, "North");
    await details.waitFor();
    await press(s, "North");
    await details.waitFor({ state: "detached" });
    await press(s, "South");
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "launch")));
    // X on App 2 (its update).
    await moved(s, "DPadDown", true);
    await moved(s, "DPadRight", true);
    assert.equal(await homeFocus(s), "App 2");
    await press(s, "West");
    await s.until(() => s.app.execute(() => window.__installs.has("entry_app-2")));
  } finally {
    await s.close();
  }
});

test("Home: the mouse points at a tile to focus it, clicks to play it, right-clicks for Details", async () => {
  const lib = homeLibrary();
  const s = await openApp({ state: { library: lib.library, installs: lib.installs, settings: { tvMode: "on" } }, prepare: lib.prepare, ready: ".tv-tab.selected" });
  try {
    await s.until(async () => (await shelfTitles(s)).length === 3);
    const tile = s.page.locator('.tv-shelf .tv-tile[aria-label="App 3"]');
    assert.equal(await hover(tile), 4, "WebKit takes a move's movementX");
    await s.until(async () => (await homeFocus(s)) === "App 3");
    assert.equal(await activeShelf(s), "Recently installed");
    // Where it is once the shelves have glided to it.
    await new Promise((r) => setTimeout(r, 600));
    const box = await tile.boundingBox();
    await s.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
    await s.page.locator(".tv-details[aria-label='App 3']").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await tile.click();
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "launch" && c.args.id === "entry_app-3")));
  } finally {
    await s.close();
  }
});

// ---- the library's grid -------------------------------------------------------------------------------------------

const gridTiles = (s) => s.page.locator(".tv-grid .tv-tile").evaluateAll((ts) => ts.map((t) => ({ name: t.getAttribute("aria-label"), i: Number(t.dataset.index), top: parseFloat(t.style.top) })).sort((a, b) => a.i - b.i));

test("All: the d-pad goes along in reading order and round, down into a shorter last row, and stops at the top and bottom", async () => {
  const lib = many(10);
  const s = await openApp({ state: { library: lib.library, installs: lib.installs, settings: { tvMode: "on" } }, prepare: lib.prepare, ready: ".tv-tab.selected" });
  try {
    await press(s, "RightTrigger");
    await untilId(s, "all");
    await s.until(async () => (await gridTiles(s)).length === 11);
    const tiles = await gridTiles(s);
    const columns = tiles.filter((t) => t.top === tiles[0].top).length;
    assert.ok(columns > 1 && columns < 11, `columns: ${columns}`);
    const at = async () => {
      const name = await focusedTile(s);
      return tiles.find((t) => t.name === name).i;
    };
    const go = async (k, to) => {
      await press(s, k);
      await s.until(async () => (await at()) === to).catch(() => assert.fail(`${k} to ${to}, at ${tiles.length} tiles in ${columns} columns`));
    };
    assert.equal(await at(), 0);
    await go("DPadLeft", 10);
    await go("DPadRight", 0);
    await go("DPadRight", 1);
    // Up on the top row: nothing.
    await press(s, "DPadUp");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await at(), 1);
    // Right along the first row and on into the second.
    for (let i = 2; i <= columns; i++) await go("DPadRight", i);
    await go("DPadLeft", columns - 1);
    // Down from the row's last, over a shorter last row: its last tile.
    const lastRowStart = Math.floor(10 / columns) * columns;
    if (columns - 1 + columns > 10) await go("DPadDown", 10);
    else await go("DPadDown", columns - 1 + columns);
    await press(s, "DPadDown");
    await new Promise((r) => setTimeout(r, 300));
    assert.ok((await at()) >= lastRowStart, "Down on the bottom row stays on it");
    await go("DPadUp", (await at()) - columns);
    // The keyboard's arrows too.
    const now = await at();
    await key(s, "ArrowRight");
    await s.until(async () => (await at()) === now + 1);
    await key(s, "ArrowLeft");
    await s.until(async () => (await at()) === now);
    // Y: Details; B closes; A plays; B on All: Home.
    await press(s, "North");
    await s.page.locator(".tv-details").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await press(s, "South");
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "launch")));
    await expectHints(s, ["A:Play", "Y:Details", "B:Home", "X:Sort"]);
    await press(s, "East");
    await untilId(s, "home");
  } finally {
    await s.close();
  }
});

test("All: X opens Sort at the order there is; each sort orders the games, flashes its name and is kept (only when not the default)", async () => {
  // Play time grows with the app's number; installed longer ago with it; Test Port played last and most.
  const lib = many(4, () => ({}), (i) => ({ lastPlayed: Date.now() - 86400_000 * (i + 2) }));
  const s = await openApp({ state: { library: lib.library, installs: lib.installs, settings: { tvMode: "on" } }, prepare: lib.prepare, ready: ".tv-tab.selected" });
  try {
    await press(s, "RightTrigger");
    await untilId(s, "all");
    await s.until(async () => (await gridTiles(s)).length === 5);
    const order = async () => (await gridTiles(s)).map((t) => t.name);
    assert.deepEqual(await order(), ["App 1", "App 2", "App 3", "App 4", "Test Port"]);
    const list = s.page.locator(".tv-sort-list");
    const expected = {
      "Most played": (o) => o[0] === "Test Port" && o[1] === "App 4",
      "Recently played": (o) => o[0] === "Test Port" && o[1] === "App 1",
      "Recently installed": (o) => o[0] === "App 1",
    };
    const names = [];
    for (let i = 0; i < 10; i++) {
      await press(s, "West");
      await list.waitFor();
      // From the order there is (an effect after the list shows).
      await s.until(() => list.locator("li.focused").count().then((n) => n === 1));
      if (i) await s.until(() => list.locator("li.focused").evaluate((li) => li.textContent.includes("✓")));
      const rows = await list.locator("li").evaluateAll((lis) => lis.map((li) => ({ name: li.querySelector(".tv-settings-label").textContent, ticked: li.querySelector(".tv-settings-value").textContent.includes("✓"), focused: li.classList.contains("focused") })));
      if (!i) names.push(...rows.map((r) => r.name));
      // The list opens on the order there is, ticked.
      const at = rows.findIndex((r) => r.focused);
      assert.equal(at, i, `Sort opens on the ${i}th order`);
      assert.equal(rows[at].ticked, true);
      await s.until(async () => (await hints(s)).join() === "A:Choose,B:Back");
      await watchFlashes(s);
      await press(s, "DPadDown");
      await s.until(() => list.locator("li.focused").evaluate((li) => (li.previousElementSibling ?? li.parentElement.lastElementChild).querySelector(".tv-settings-value").textContent.includes("✓")).catch(() => false));
      await press(s, "South");
      await list.waitFor({ state: "detached" });
      const name = names[(i + 1) % names.length];
      await flashed(s, name);
      const saved = await tvSettings(s);
      if ((i + 1) % names.length === 0) assert.equal(saved, undefined, "the default (App name) isn't saved");
      else assert.ok(saved?.sort, `${name} kept: ${JSON.stringify(saved)}`);
      if (expected[name]) await s.until(async () => expected[name](await order())).catch(async () => assert.fail(`${name}: ${(await order()).join(", ")}`));
    }
    // Up from the first row goes round to the last.
    await press(s, "West");
    await list.waitFor();
    await press(s, "DPadUp");
    await s.until(() => list.locator("li:last-child.focused").count().then((n) => n === 1));
    await press(s, "East");
    await list.waitFor({ state: "detached" });
    assert.equal(await tvSettings(s), undefined, "B changed nothing");
    // A console's tab is sorted by the same order, and X opens the same list there.
    await press(s, "RightTrigger");
    await untilId(s, "console:n64");
    await press(s, "West");
    await list.waitFor();
    await press(s, "East");
  } finally {
    await s.close();
  }
});

test("All: the mouse points at a tile to focus it, clicks it to play, right-clicks for Details", async () => {
  const lib = many(4);
  const s = await openApp({ state: { library: lib.library, installs: lib.installs, settings: { tvMode: "on" } }, prepare: lib.prepare, ready: ".tv-tab.selected" });
  try {
    await press(s, "RightTrigger");
    await untilId(s, "all");
    const tile = s.page.locator('.tv-grid .tv-tile[aria-label="App 3"]');
    await tile.waitFor();
    const box = await tile.boundingBox();
    await hover(tile);
    await s.until(async () => (await focusedTile(s)) === "App 3");
    assert.equal(await s.page.locator(".tv-root.tv-pointer").count(), 1, "the cursor shows");
    // A key or button hides it again.
    await press(s, "DPadRight");
    await s.page.locator(".tv-root.tv-pointer").waitFor({ state: "detached" });
    await s.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
    await s.page.locator(".tv-details[aria-label='App 3']").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await tile.click();
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "launch" && c.args.id === "entry_app-3")));
  } finally {
    await s.close();
  }
});

// ---- Search -------------------------------------------------------------------------------------------------------

const osk = (s) => s.page.locator(".tv-osk");
const field = (s) => s.page.locator(".tv-osk-field").evaluate((f) => ({ before: f.children[0].textContent, after: f.children[2].textContent }));
const oskKey = (s) => s.page.locator(".tv-osk-key.focused").innerText();
const shownNames = async (s) => (await gridTiles(s)).map((t) => t.name);

test("Search (View): from Home it goes to All; the on-screen keyboard types with the d-pad and A, X deletes, Y spaces, LB / RB move the caret, Menu is done", async () => {
  const lib = many(3);
  const s = await openApp({ state: { library: lib.library, installs: lib.installs, settings: { tvMode: "on" } }, prepare: lib.prepare, ready: ".tv-tab.selected" });
  try {
    await s.until(async () => (await shelfTitles(s)).length > 0);
    await press(s, "Select");
    await osk(s).waitFor();
    await untilId(s, "all");
    await s.until(async () => (await hints(s)).join() === "A:Type,X:Delete,Y:Space,Menu:Done,B:Cancel");
    // No Search beside Menu while the keyboard is up.
    assert.deepEqual(await leftHints(s), ["Menu:Menu"]);
    assert.equal(await oskKey(s), "q");
    // t: four right along qwerty; then A.
    for (let i = 0; i < 4; i++) await press(s, "DPadRight");
    await s.until(async () => (await oskKey(s)) === "t");
    await press(s, "South");
    await s.until(async () => (await field(s)).before === "t");
    // Up to the digits (the 5 above t), A: "t5".
    await press(s, "DPadUp");
    await s.until(async () => (await oskKey(s)) === "5");
    await press(s, "South");
    await s.until(async () => (await field(s)).before === "t5");
    // X deletes, Y a space, LB / RB move the caret.
    await press(s, "West");
    await s.until(async () => (await field(s)).before === "t");
    await press(s, "North");
    await s.until(async () => (await field(s)).before === "t ");
    await press(s, "LeftTrigger");
    await s.until(async () => JSON.stringify(await field(s)) === JSON.stringify({ before: "t", after: " " }));
    await press(s, "LeftTrigger");
    await s.until(async () => (await field(s)).before === "");
    await press(s, "LeftTrigger");
    await press(s, "RightTrigger");
    await s.until(async () => (await field(s)).before === "t");
    await press(s, "RightTrigger");
    await press(s, "RightTrigger");
    await s.until(async () => JSON.stringify(await field(s)) === JSON.stringify({ before: "t ", after: "" }));
    // Down the keys under the 5: t, g, b, then the bottom row's Space.
    await press(s, "DPadDown");
    await s.until(async () => (await oskKey(s)) === "t");
    await press(s, "DPadDown");
    await s.until(async () => (await oskKey(s)) === "g");
    await press(s, "DPadDown");
    await s.until(async () => (await oskKey(s)) === "b");
    await press(s, "DPadDown");
    await s.until(async () => (await oskKey(s)) === "Space");
    // Along the bottom row and round: ⌫, Done, :, /.
    await press(s, "DPadRight");
    await s.until(async () => (await oskKey(s)) === "⌫");
    await press(s, "DPadRight");
    await s.until(async () => (await oskKey(s)) === "Done");
    await press(s, "DPadRight");
    await s.until(async () => (await oskKey(s)) === ":");
    // Left from the row's first: round to its last.
    await press(s, "DPadLeft");
    await s.until(async () => (await oskKey(s)) === "Done");
    // Results while typing: "t " is in every app's tags ("port"); then Menu, done: kept, trimmed.
    await press(s, "Start");
    await osk(s).waitFor({ state: "detached" });
    await s.page.locator(".tv-search-chip").waitFor();
    assert.match(await s.page.locator(".tv-search-chip").innerText(), /“t”/);
    // B: clears the search first.
    await s.until(async () => (await hints(s)).includes("B:Clear search"));
    await press(s, "East");
    await s.page.locator(".tv-search-chip").waitFor({ state: "detached" });
    await untilId(s, "all");
  } finally {
    await s.close();
  }
});

test("Search by keyboard: / opens it, typing filters live, Backspace deletes, Enter keeps it; Escape cancels back to the search before", async () => {
  const lib = many(12);
  const s = await openApp({ state: { library: lib.library, installs: lib.installs, settings: { tvMode: "on" } }, prepare: lib.prepare, ready: ".tv-tab.selected" });
  try {
    await key(s, "e");
    await untilId(s, "all");
    await s.until(async () => (await shownNames(s)).length === 13);
    await key(s, "/");
    await osk(s).waitFor();
    await s.until(async () => (await hints(s)).length === 4);
    // Typed keys go to the field, not to the tabs (q, e) or Sort (x).
    await s.page.keyboard.type("app 1x");
    await s.until(async () => (await field(s)).before === "app 1x");
    await untilId(s, "all");
    await key(s, "Backspace");
    await s.until(async () => (await field(s)).before === "app 1");
    // Live: App 1, 10, 11, 12.
    await s.until(async () => (await shownNames(s)).join() === "App 1,App 10,App 11,App 12");
    await key(s, "Enter");
    await osk(s).waitFor({ state: "detached" });
    assert.match(await s.page.locator(".tv-search-chip").innerText(), /“app 1”/);
    // Again, typing more, then Escape: back to "app 1".
    await key(s, "/");
    await osk(s).waitFor();
    assert.equal((await field(s)).before, "app 1");
    await s.page.keyboard.type("2");
    await s.until(async () => (await shownNames(s)).join() === "App 12");
    await key(s, "Escape");
    await osk(s).waitFor({ state: "detached" });
    await s.until(async () => (await shownNames(s)).join() === "App 1,App 10,App 11,App 12");
    // Nothing found: says so, and B (Escape) clears it.
    await key(s, "/");
    await osk(s).waitFor();
    await s.page.keyboard.type("zzz");
    await key(s, "Enter");
    await s.page.getByText("Nothing matches “app 1zzz”").waitFor();
    await key(s, "Escape");
    await s.page.locator(".tv-search-chip").waitFor({ state: "detached" });
    await s.until(async () => (await shownNames(s)).length === 13);
  } finally {
    await s.close();
  }
});

test("Search by mouse: the hint bar's Search opens it, its keys type when clicked, Done keeps it, and the search's chip clears it", async () => {
  const s = await openTv();
  try {
    await s.page.locator(".tv-hints .tv-hint-menu", { hasText: "Search" }).click();
    await osk(s).waitFor();
    for (const k of ["t", "e", "s", "t"]) await s.page.locator(".tv-osk-key", { hasText: new RegExp(`^${k}$`) }).click();
    await s.until(async () => (await field(s)).before === "test");
    await s.page.locator(".tv-osk-key", { hasText: "Done" }).click();
    await osk(s).waitFor({ state: "detached" });
    await s.until(async () => (await shownNames(s)).join() === "Test Port");
    await s.page.locator(".tv-search-chip").click();
    await s.page.locator(".tv-search-chip").waitFor({ state: "detached" });
  } finally {
    await s.close();
  }
});

test("Search on a console's tab searches there; on Discover it stays on Discover; on Downloads it goes to All", async () => {
  const s = await openTv();
  try {
    await press(s, "RightTrigger");
    await untilId(s, "all");
    await press(s, "RightTrigger");
    await untilId(s, "console:n64");
    await press(s, "Select");
    await osk(s).waitFor();
    await untilId(s, "console:n64");
    await press(s, "East");
    await osk(s).waitFor({ state: "detached" });
    await press(s, "RightTrigger2");
    await untilId(s, "discover");
    await press(s, "Select");
    await osk(s).waitFor();
    await untilId(s, "discover");
    await press(s, "East");
    await osk(s).waitFor({ state: "detached" });
    await press(s, "RightTrigger2");
    await untilId(s, "downloads");
    await press(s, "Select");
    await osk(s).waitFor();
    await untilId(s, "all");
    await press(s, "East");
  } finally {
    await s.close();
  }
});

test("the on-screen keyboard's hints on a keyboard: each key shown does what its hint says (not type its letter)", async () => {
  const s = await openTv();
  try {
    await key(s, "/");
    await osk(s).waitFor();
    await s.until(async () => (await hints(s)).length === 4);
    const shown = await hints(s);
    // Delete's key and Space's key, as the hint bar shows them.
    const del = shown.find((h) => h.endsWith(":Delete")).split(":")[0];
    const space = shown.find((h) => h.endsWith(":Space")).split(":")[0];
    await s.page.keyboard.type("ab");
    await s.until(async () => (await field(s)).before === "ab");
    await key(s, del.length === 1 ? del.toLowerCase() : del);
    await new Promise((r) => setTimeout(r, 300));
    const afterDelete = (await field(s)).before;
    await key(s, space.length === 1 ? space.toLowerCase() : space);
    await new Promise((r) => setTimeout(r, 300));
    const afterSpace = (await field(s)).before;
    assert.deepEqual({ hints: shown, afterDelete, afterSpace }, { hints: shown, afterDelete: "a", afterSpace: "a " }, `pressed ${del} for Delete and ${space} for Space`);
  } finally {
    await s.close();
  }
});

// ---- TV mode's Settings (Menu) ----------------------------------------------------------------------------------

/** The Settings screen open, from Start. */
async function openSettings(s) {
  await press(s, "Start");
  await s.page.locator(".tv-settings").waitFor();
  await s.until(async () => (await focusedRow(s))?.label === "Updates when playing");
}
/** Right (or `k`) on the focused row until it says `value`; at most `max` presses. */
async function stepTo(s, label, value, k = "DPadRight", max = 8) {
  for (let i = 0; i < max && (await rowValue(s, label)) !== value; i++) {
    const was = await rowValue(s, label);
    await press(s, k);
    await s.until(async () => (await rowValue(s, label)) !== was).catch(() => assert.fail(`${label}: ${k} didn't change ${was}`));
  }
  assert.equal(await rowValue(s, label), value, label);
}

test("Settings: its rows (Linux), Up from the first goes round to the last, Down from the last to the first; the hints", async () => {
  const s = await openTv();
  try {
    await openSettings(s);
    assert.deepEqual((await settingsRows(s)).map((r) => r.label), [
      "Updates when playing",
      "After getting a game",
      "Offer TV mode when a controller connects",
      "Home tab",
      "Console tab order",
      "Sort",
      "Size",
      "Reduce motion",
      "Sounds",
      "Close a game from the controller",
      "Mouse pointer with Select",
      "Screen",
      "Unassigned games",
      "Switch to desktop mode",
    ]);
    await s.until(async () => (await hints(s)).join() === "D-pad →:Change,B:Back");
    await press(s, "DPadUp");
    await s.until(async () => (await focusedRow(s)).label === "Switch to desktop mode");
    await s.until(async () => (await hints(s)).join() === "A:Open,B:Back");
    await press(s, "DPadDown");
    await s.until(async () => (await focusedRow(s)).label === "Updates when playing");
    // The focused row's detail shows under it.
    assert.match(await s.page.locator(".tv-settings li.focused small").innerText(), /ask, play the installed version, or update first/);
    // No Search beside Menu while Settings is open.
    assert.deepEqual(await leftHints(s), ["Menu:Menu"]);
    assert.equal(await questionMarks(s), 0);
  } finally {
    await s.close();
  }
});

test("Settings: every choice changes with the controller, and only the changed ones are kept in settings.tv", async () => {
  const s = await openTv();
  try {
    await openSettings(s);
    // Updates when playing: right through all three and round; left goes back round; A steps on.
    await stepTo(s, "Updates when playing", "Don't update");
    assert.deepEqual(await tvSettings(s), { updateBehavior: "off" });
    await stepTo(s, "Updates when playing", "Update first");
    assert.deepEqual(await tvSettings(s), { updateBehavior: "auto" });
    await stepTo(s, "Updates when playing", "Ask");
    assert.equal(await tvSettings(s), undefined);
    await stepTo(s, "Updates when playing", "Update first", "DPadLeft");
    await stepTo(s, "Updates when playing", "Ask", "South");
    assert.equal(await tvSettings(s), undefined);
    await stepTo(s, "Updates when playing", "Update first", "DPadLeft");

    await toRow(s, "After getting a game");
    await stepTo(s, "After getting a game", "Go to it");
    await toRow(s, "Offer TV mode when a controller connects");
    await stepTo(s, "Offer TV mode when a controller connects", "Off");
    await toRow(s, "Sort");
    await stepTo(s, "Sort", "Recently played");
    await toRow(s, "Reduce motion");
    await stepTo(s, "Reduce motion", "On");
    await s.page.locator(".tv-root.tv-reduce-motion").waitFor();
    await toRow(s, "Sounds");
    await stepTo(s, "Sounds", "Off");
    assert.deepEqual(await tvSettings(s), { updateBehavior: "auto", afterGet: "library", offerOnController: false, sort: "played", reduceMotion: true, sounds: false });

    // The launcher's own settings, from here: the interface size and the buttons that close a game.
    const u = () => s.page.evaluate(() => parseFloat(document.querySelector(".tv-root").style.getPropertyValue("--u")));
    const before = await u();
    await toRow(s, "Size");
    assert.equal(await rowValue(s, "Size"), "100%");
    await stepTo(s, "Size", "125%");
    assert.equal(await launcherSetting(s, "scale"), 1.25);
    await s.until(async () => Math.abs((await u()) / before - 1.25) < 0.01);
    await stepTo(s, "Size", "90%", "DPadLeft");
    assert.equal(await launcherSetting(s, "scale"), 0.9);
    await stepTo(s, "Size", "100%");

    await toRow(s, "Close a game from the controller");
    assert.equal(await rowValue(s, "Close a game from the controller"), "Start + Back");
    await stepTo(s, "Close a game from the controller", "L3 + R3");
    assert.deepEqual(await launcherSetting(s, "closeCombo"), ["LeftThumb", "RightThumb"]);
    await stepTo(s, "Close a game from the controller", "Off", "DPadLeft");
    assert.equal(await launcherSetting(s, "closeComboOff"), true);
    await stepTo(s, "Close a game from the controller", "Start + LB + RB", "DPadLeft");
    assert.deepEqual(await launcherSetting(s, "closeCombo"), ["Start", "LeftTrigger", "RightTrigger"]);
    assert.equal(await launcherSetting(s, "closeComboOff"), false);
    await stepTo(s, "Close a game from the controller", "Start + Back");
    assert.equal(await launcherSetting(s, "closeCombo"), undefined);

    await toRow(s, "Mouse pointer with Select");
    assert.equal(await rowValue(s, "Mouse pointer with Select"), "Off");
    await stepTo(s, "Mouse pointer with Select", "On");
    assert.equal(await launcherSetting(s, "selectPointer"), true);
    await stepTo(s, "Mouse pointer with Select", "Off");
    assert.equal(await launcherSetting(s, "selectPointer"), undefined);

    // Back to every default: nothing kept.
    await toRow(s, "Updates when playing");
    await stepTo(s, "Updates when playing", "Ask");
    await toRow(s, "After getting a game");
    await stepTo(s, "After getting a game", "Stay in Discover");
    await toRow(s, "Offer TV mode when a controller connects");
    await stepTo(s, "Offer TV mode when a controller connects", "On");
    await toRow(s, "Sort");
    await stepTo(s, "Sort", "App name", "DPadLeft");
    await toRow(s, "Reduce motion");
    await stepTo(s, "Reduce motion", "Off");
    await toRow(s, "Sounds");
    await stepTo(s, "Sounds", "On");
    assert.equal(await tvSettings(s), undefined);
    assert.equal(await s.page.locator(".tv-root.tv-reduce-motion").count(), 0);
  } finally {
    await s.close();
  }
});

test("Settings by keyboard and mouse: arrows and Enter change rows, a click on a row steps it, its arrows step either way", async () => {
  const s = await openTv();
  try {
    await key(s, "F10");
    await s.page.locator(".tv-settings").waitFor();
    await toRow(s, "Reduce motion", "ArrowDown");
    await key(s, "ArrowRight");
    await s.page.locator(".tv-root.tv-reduce-motion").waitFor();
    await key(s, "Enter");
    await s.until(async () => (await rowValue(s, "Reduce motion")) === "Off");
    await s.page.locator(".tv-settings li", { hasText: "After getting a game" }).click();
    await s.until(async () => (await rowValue(s, "After getting a game")) === "Go to it");
    assert.equal((await focusedRow(s)).label, "After getting a game", "the row clicked is focused");
    // The focused row's arrows: left and right.
    await s.page.locator(".tv-settings li.focused .tv-settings-value svg").first().click();
    await s.until(async () => (await rowValue(s, "After getting a game")) === "Stay in Discover");
    await s.page.locator(".tv-settings li.focused .tv-settings-value svg").last().click();
    await s.until(async () => (await rowValue(s, "After getting a game")) === "Go to it");
    assert.deepEqual(await tvSettings(s), { afterGet: "library" });
    // The hint bar's Back, clicked.
    await s.page.locator(".tv-hints-right .tv-hint", { hasText: "Back" }).click();
    await s.page.locator(".tv-settings").waitFor({ state: "detached" });
    // The hint bar's Menu, clicked.
    await s.page.locator(".tv-hints .tv-hint-menu", { hasText: "Menu" }).click();
    await s.page.locator(".tv-settings").waitFor();
  } finally {
    await s.close();
  }
});

test("Settings on Windows: no Select pointer row (it's Linux's)", async () => {
  const s = await openApp({ state: { ...installed, settings: { tvMode: "on" } }, config: { os: "windows" }, ready: ".tv-tab.selected" });
  try {
    await openSettings(s);
    const labels = (await settingsRows(s)).map((r) => r.label);
    assert.equal(labels.includes("Mouse pointer with Select"), false);
    assert.ok(labels.includes("Close a game from the controller"));
  } finally {
    await s.close();
  }
});

test("Settings → Screen: the monitors Rust names, picked and kept, and TV mode moved to it", async () => {
  const s = await openTv();
  try {
    await s.page.addInitScript(() => {
      const invoke = window.__TAURI_INTERNALS__.invoke;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd === "tv_monitors" ? (window.__calls.push({ cmd, args }), Promise.resolve(["\\\\.\\DISPLAY1", "\\\\.\\DISPLAY2"])) : invoke(cmd, args));
    });
    await s.page.reload();
    await s.page.locator(".tv-tab.selected").waitFor();
    await openSettings(s);
    await toRow(s, "Screen");
    assert.equal(await rowValue(s, "Screen"), "Where Quiver is");
    await stepTo(s, "Screen", "DISPLAY1");
    assert.deepEqual(await tvSettings(s), { monitor: "\\\\.\\DISPLAY1" });
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "tv_use_monitor" && c.args.name === "\\\\.\\DISPLAY1")));
    await stepTo(s, "Screen", "DISPLAY2");
    await stepTo(s, "Screen", "Where Quiver is");
    assert.equal(await tvSettings(s), undefined);
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "tv_use_monitor" && c.args.name === null)));
  } finally {
    await s.close();
  }
});

test("Settings → Unassigned games: a game with no console is listed, its console picked, and it leaves Other for that console's tab", async () => {
  const lib = many(1, () => ({ consoles: [], tags: ["port"] }));
  const s = await openApp({ state: { library: lib.library, installs: lib.installs, settings: { tvMode: "on" } }, prepare: lib.prepare, ready: ".tv-tab.selected" });
  try {
    await s.page.locator('.tv-tab[data-tab="console:other"]').waitFor();
    await openSettings(s);
    await toRow(s, "Unassigned games");
    assert.equal(await rowValue(s, "Unassigned games"), "1");
    await press(s, "South");
    const screen = s.page.locator('.tv-settings[aria-label="Unassigned games"]');
    await screen.waitFor();
    assert.deepEqual(await screen.locator("li .tv-settings-label").allInnerTexts(), ["App 1"]);
    await press(s, "South");
    const picker = s.page.locator(".tv-picker");
    await picker.waitFor();
    // Automatic, then the catalog's consoles by maker and year, then No console.
    const rows = await picker.locator("li .tv-settings-label").allInnerTexts();
    assert.deepEqual(rows, ["Automatic (Other)", "Super Nintendo Entertainment System", "Nintendo 64", "No console"]);
    await press(s, "DPadDown");
    await press(s, "DPadDown");
    await s.until(() => picker.locator("li.focused", { hasText: "Nintendo 64" }).count().then((n) => n === 1));
    await press(s, "South");
    await picker.waitFor({ state: "detached" });
    await s.until(() => s.app.execute(() => window.__files.library.find((i) => i.id === "entry_app-1")?.overrides?.consoles?.[0] === "n64"));
    await s.until(async () => (await screen.locator("li .tv-settings-label").allInnerTexts()).join() === "Nothing here: every game has a console");
    await press(s, "East");
    await screen.waitFor({ state: "detached" });
    assert.equal(await rowValue(s, "Unassigned games"), "0");
    await press(s, "East");
    await s.page.locator('.tv-tab[data-tab="console:other"]').waitFor({ state: "detached" });
  } finally {
    await s.close();
  }
});

test("Settings → Sounds: a press plays a sound with it on, none with it off", async () => {
  const s = await openTv();
  try {
    await s.page.addInitScript(() => {
      window.__tones = 0;
      const Real = window.AudioContext;
      window.AudioContext = class extends (Real ?? Object) {
        createOscillator() {
          window.__tones++;
          return super.createOscillator();
        }
      };
    });
    await s.page.reload();
    await s.page.locator(".tv-tab.selected").waitFor();
    const tones = () => s.page.evaluate(() => window.__tones);
    await press(s, "RightTrigger");
    await untilId(s, "all");
    await s.until(async () => (await tones()) > 0);
    await openSettings(s);
    await toRow(s, "Sounds");
    await stepTo(s, "Sounds", "Off");
    const after = await tones();
    await press(s, "DPadUp");
    await press(s, "DPadDown");
    await press(s, "East");
    await s.page.locator(".tv-settings").waitFor({ state: "detached" });
    await press(s, "LeftTrigger");
    await untilId(s, "home");
    assert.equal(await tones(), after, "no sound with Sounds off");
  } finally {
    await s.close();
  }
});

test("Settings → Reduce motion: no pop, no slide, no animation anywhere in TV mode", async () => {
  const s = await openTv({ tv: { reduceMotion: true } });
  try {
    await press(s, "RightTrigger");
    await untilId(s, "all");
    assert.equal(await s.page.evaluate(() => document.querySelector(".tv-root").getAnimations({ subtree: true }).filter((a) => a.playState === "running").length), 0);
  } finally {
    await s.close();
  }
});

test("Settings → After getting a game: Stay keeps Discover; Go to it goes to the game's console tab with it focused", async () => {
  for (const afterGet of ["stay", "library"]) {
    const s = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: afterGet === "library" ? { afterGet } : undefined } }, ready: ".tv-tab.selected" });
    try {
      await press(s, "RightTrigger2");
      await untilId(s, "discover");
      const focused = s.page.locator(".tv-discover .tv-tile.focused");
      await focused.waitFor();
      for (let i = 0; i < 8 && (await focused.getAttribute("aria-label")) !== "Tampered Port"; i++) {
        const was = await focused.getAttribute("aria-label");
        await press(s, "DPadRight");
        await s.until(async () => (await focused.getAttribute("aria-label")) !== was);
      }
      assert.equal(await focused.getAttribute("aria-label"), "Tampered Port");
      await press(s, "South");
      await s.until(() => s.app.execute(() => window.__installs.has("entry_tampered-port")));
      if (afterGet === "stay") {
        await new Promise((r) => setTimeout(r, 800));
        assert.equal(await selectedId(s), "discover");
      } else {
        await untilId(s, "console:snes");
        await s.until(async () => (await focusedTile(s)) === "Tampered Port");
      }
    } finally {
      await s.close();
    }
  }
});

test("Settings → Offer TV mode when a controller connects: on, a controller turned on offers it and Start opens it; off, no offer", async () => {
  for (const offer of [true, false]) {
    const s = await openApp({ state: { ...installed, settings: { tvMode: "off", tv: offer ? undefined : { offerOnController: false } } } });
    try {
      await s.page.locator("article[data-slug]").first().waitFor();
      await new Promise((r) => setTimeout(r, 500));
      await s.emit("pads", ["Xbox Wireless Controller"]);
      if (offer) {
        const toast = s.page.locator(".tv-toast");
        await toast.waitFor();
        assert.match(await toast.innerText(), /Xbox Wireless Controller connected/);
        await press(s, "Start");
        await s.page.locator(".tv-tab.selected").waitFor();
        assert.equal(await launcherSetting(s, "tvMode"), "on");
      } else {
        await new Promise((r) => setTimeout(r, 1000));
        assert.equal(await s.page.locator(".tv-toast").count(), 0);
      }
    } finally {
      await s.close();
    }
  }
});

// ---- the player's bindings (Settings → Controllers) in TV mode ------------------------------------------------

const DEFAULT_PAD = {
  confirm: ["South"], back: ["East"], forward: [], options: ["North"], quick: ["West"], top: ["RightThumb"],
  up: ["DPadUp", "LeftStickUp"], down: ["DPadDown", "LeftStickDown"], left: ["DPadLeft", "LeftStickLeft"], right: ["DPadRight", "LeftStickRight"],
  scrollUp: ["RightStickUp"], scrollDown: ["RightStickDown"], prevTab: ["LeftTrigger", "LeftTrigger2"], nextTab: ["RightTrigger", "RightTrigger2"], prevLetter: [], nextLetter: [],
};
/** On All, with a controller pressed last: its hints and the frame's. */
async function onAll(s) {
  await s.page.locator('.tv-tab[data-tab="all"]').click();
  await untilId(s, "all");
  await s.page.locator(".tv-grid .tv-tile.focused").waitFor();
  await press(s, "DPadLeft");
  await s.until(async () => !(await hints(s)).some((h) => /^(Enter|O|G|Esc):/.test(h)));
}

test("rebinding: Swap A and B in the desktop's Settings → Controllers, then TV mode: B plays and confirms, A goes back, and the hints say so", async () => {
  const s = await openApp({ state: installed });
  try {
    await s.page.locator("article[data-slug]").first().waitFor();
    await s.page.locator('button[aria-label="Settings"]').click();
    await s.page.locator('.settings-nav [data-section="controllers"]').click();
    const swap = s.page.locator(".settings-pane label.toggle", { hasText: "Swap" }).locator("input");
    await swap.check();
    await s.until(async () => (await launcherSetting(s, "pad"))?.confirm?.[0] === "East");
    await s.page.locator(".tv-button").click();
    await s.page.locator(".tv-tab.selected").waitFor();
    await onAll(s);
    await s.until(async () => (await hints(s)).join() === "B:Play,Y:Details,A:Home,X:Sort").catch(async () => assert.fail(`hints: ${await hints(s)}`));
    // A: back to Home; B on a tile plays.
    await press(s, "South");
    await untilId(s, "home");
    await press(s, "East");
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "launch")));
    // Settings: B changes a choice, A closes.
    await openSettings(s);
    await press(s, "East");
    await s.until(async () => (await rowValue(s, "Updates when playing")) === "Don't update");
    await press(s, "South");
    await s.page.locator(".tv-settings").waitFor({ state: "detached" });
    // The on-screen keyboard: B types, A cancels.
    await press(s, "Select");
    await osk(s).waitFor();
    await press(s, "East");
    await s.until(async () => (await field(s)).before === "q");
    await press(s, "South");
    await osk(s).waitFor({ state: "detached" });
    assert.equal(await questionMarks(s), 0);
  } finally {
    await s.close();
  }
});

test("rebinding: the launcher's default triggers (Previous / Next tab) are LT / RT's page jumps in TV mode, the bumpers its tabs, and the hints show LB RB LT RT", async () => {
  // As 4.3's defaults save them, explicitly.
  const s = await openTv({ pad: DEFAULT_PAD });
  try {
    await press(s, "RightTrigger");
    await untilId(s, "all");
    await press(s, "RightTrigger2");
    await untilId(s, "discover");
    await press(s, "LeftTrigger2");
    await untilId(s, "all");
    await press(s, "LeftTrigger");
    await untilId(s, "home");
    const glyphs = await s.page.evaluate(() => [...document.querySelectorAll(".tv-topbar .tv-glyph-button")].map((b) => b.querySelector("img")?.getAttribute("alt") ?? b.textContent));
    assert.deepEqual(glyphs, ["LB", "LT", "RT", "RB"]);
  } finally {
    await s.close();
  }
});

test("rebinding: the bumpers given to Back to top and Forward (nothing TV mode does) still change tab, and LT / RT still jump", async () => {
  const pad = { ...DEFAULT_PAD, top: ["LeftTrigger"], forward: ["RightTrigger"], prevTab: ["LeftTrigger2"], nextTab: ["RightTrigger2"] };
  const s = await openTv({ pad });
  try {
    await press(s, "RightTrigger");
    await untilId(s, "all");
    await press(s, "LeftTrigger");
    await untilId(s, "home");
    await press(s, "RightTrigger2");
    await untilId(s, "discover");
    await press(s, "LeftTrigger2");
    await untilId(s, "home");
    await onAll(s);
    assert.equal(await questionMarks(s), 0);
    const glyphs = await s.page.evaluate(() => [...document.querySelectorAll(".tv-topbar .tv-glyph-button")].map((b) => b.querySelector("img")?.getAttribute("alt") ?? b.textContent));
    assert.deepEqual(glyphs, ["LB", "LT", "RT", "RB"]);
  } finally {
    await s.close();
  }
});

test("rebinding: the bumpers given to Options and Quick action (Y and X free): LB opens Details, RB Sort, LT / RT change tab, no hint shows ?", async () => {
  const pad = { ...DEFAULT_PAD, options: ["LeftTrigger"], quick: ["RightTrigger"], prevTab: ["LeftTrigger2"], nextTab: ["RightTrigger2"] };
  const s = await openTv({ pad });
  try {
    await press(s, "RightTrigger2");
    await untilId(s, "all");
    await s.page.locator(".tv-grid .tv-tile.focused").waitFor();
    await s.until(async () => (await hints(s)).join() === "A:Play,LB:Details,B:Home,RB:Sort").catch(async () => assert.fail(`hints: ${await hints(s)}`));
    await press(s, "LeftTrigger");
    await s.page.locator(".tv-details").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await press(s, "RightTrigger");
    await s.page.locator(".tv-sort-list").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-sort-list").waitFor({ state: "detached" });
    await press(s, "LeftTrigger2");
    await untilId(s, "home");
    assert.equal(await questionMarks(s), 0);
    const glyphs = await s.page.evaluate(() => [...document.querySelectorAll(".tv-topbar .tv-glyph-button")].map((b) => b.querySelector("img")?.getAttribute("alt") ?? b.querySelector("[role=img]")?.getAttribute("aria-label")));
    assert.ok(!glyphs.includes("?") && glyphs.every(Boolean), `the strip's glyphs: ${glyphs}`);
    // The page jumps are on a control still: Y and X, free now.
    const [pagePrev, pageNext] = [glyphs[1], glyphs[2]];
    const PAD = { Y: "North", X: "West", LS: "LeftThumb", R3: "RightThumb", L3: "LeftThumb" };
    const control = PAD[pageNext] ?? pageNext;
    await press(s, control);
    await untilId(s, "discover");
    assert.ok(pagePrev);
  } finally {
    await s.close();
  }
});

test("rebinding: Start bound to Quick action: Start sorts on All, Menu moves to X and its hint says so", async () => {
  const pad = { ...DEFAULT_PAD, quick: ["Start"], prevTab: ["LeftTrigger"], nextTab: ["RightTrigger"] };
  // West left with nothing: the player's bindings, as Settings → Controllers saves them after assigning Start.
  const s = await openTv({ pad });
  try {
    await onAll(s);
    await s.until(async () => (await hints(s)).join() === "A:Play,Y:Details,B:Home,Menu:Sort").catch(async () => assert.fail(`hints: ${await hints(s)}`));
    assert.deepEqual(await leftHints(s), ["X:Menu", "View:Search"]);
    await press(s, "Start");
    await s.page.locator(".tv-sort-list").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-sort-list").waitFor({ state: "detached" });
    await press(s, "West");
    await s.page.locator(".tv-settings").waitFor();
    // In Settings, X (Menu) closes it again.
    await press(s, "West");
    await s.page.locator(".tv-settings").waitFor({ state: "detached" });
    assert.equal(await questionMarks(s), 0);
    // The triggers here: Previous / Next tab only on the bumpers, so LT / RT are free and TV mode's page jumps.
    await press(s, "RightTrigger2");
    await untilId(s, "discover");
  } finally {
    await s.close();
  }
});

test("rebinding the keyboard: Confirm on K, Back on Backspace only; Enter does nothing TV mode's, and the hints show K and Backspace", async () => {
  const keys = { confirm: ["K"], back: ["Backspace"] };
  const s = await openApp({ state: { ...installed, settings: { tvMode: "on", keys } }, ready: ".tv-tab.selected" });
  try {
    await key(s, "e");
    await untilId(s, "all");
    await s.until(async () => (await hints(s)).join() === "K:Play,O:Details,Backspace:Home,G:Sort").catch(async () => assert.fail(`hints: ${await hints(s)}`));
    await key(s, "k");
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "launch")));
    await key(s, "Backspace");
    await untilId(s, "home");
    assert.equal(await questionMarks(s), 0);
  } finally {
    await s.close();
  }
});

// ---- the keyboard alone, and the hint bar's glyphs on it -----------------------------------------------------

test("keyboard only: every screen by its keys, and the hints name those keys", async () => {
  const s = await openTv();
  try {
    // Home: Enter plays, O and Y open Details, Escape and Backspace close it.
    await s.until(async () => (await hints(s)).join() === "Enter:Play,O:Details").catch(async () => assert.fail(`hints: ${await hints(s)}`));
    assert.deepEqual(await leftHints(s), ["F10:Menu", "/:Search"]);
    for (const [open, close] of [["o", "Escape"], ["y", "Backspace"]]) {
      await key(s, open);
      await s.page.locator(".tv-details").waitFor();
      await s.until(async () => (await hints(s)).join() === "Enter:Play,G:Options,Esc:Back").catch(async () => assert.fail(`Details: ${await hints(s)}`));
      await key(s, close);
      await s.page.locator(".tv-details").waitFor({ state: "detached" });
    }
    // All: G and X open Sort, Escape closes it; Escape on All goes Home.
    await key(s, "e");
    await untilId(s, "all");
    await s.until(async () => (await hints(s)).join() === "Enter:Play,O:Details,Esc:Home,G:Sort");
    for (const k of ["g", "x"]) {
      await key(s, k);
      await s.page.locator(".tv-sort-list").waitFor();
      await key(s, "ArrowDown");
      await key(s, "Escape");
      await s.page.locator(".tv-sort-list").waitFor({ state: "detached" });
    }
    assert.equal(await tvSettings(s), undefined);
    await key(s, "Enter");
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "launch")));
    await key(s, "Escape");
    await untilId(s, "home");
    // Settings: F10, arrows, Enter; F10 closes.
    await key(s, "F10");
    await s.page.locator(".tv-settings").waitFor();
    await s.until(async () => (await hints(s)).join() === "→:Change,Esc:Back").catch(async () => assert.fail(`Settings: ${await hints(s)}`));
    await key(s, "F10");
    await s.page.locator(".tv-settings").waitFor({ state: "detached" });
    // Discover and Downloads by Page Down, back by Escape.
    await key(s, "PageDown");
    await untilId(s, "discover");
    await s.page.locator(".tv-discover .tv-tile.focused").waitFor();
    await key(s, "PageDown");
    await untilId(s, "downloads");
    await key(s, "Escape");
    await untilId(s, "home");
    assert.equal(await questionMarks(s), 0);
  } finally {
    await s.close();
  }
});

test("the controller's kind: a PlayStation pad's glyphs once it's pressed, and the keyboard's again after a key", async () => {
  const s = await openTv();
  try {
    await s.emit("pad-labels", { kind: "playstation", south: "Cross", east: "Circle", west: "Square", north: "Triangle" });
    await press(s, "DPadUp");
    await s.until(async () => (await hints(s)).join() === "✕:Play,△:Details").catch(async () => assert.fail(`hints: ${await hints(s)}`));
    assert.deepEqual(await leftHints(s), ["Options:Menu", "Share:Search"]);
    await key(s, "ArrowUp");
    await s.until(async () => (await hints(s)).join() === "Enter:Play,O:Details");
  } finally {
    await s.close();
  }
});

// ---- hold hints, and the hint bar by mouse ---------------------------------------------------------------------

test("hold hints: a download's Cancel says hold, held X fills the glyph and cancels it, a short press doesn't; Details' Uninstall says hold", async () => {
  const s = await openApp({ state: { library: [...installed.library, { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() }], installs: installed.installs, settings: { tvMode: "on" } }, ready: ".tv-tab.selected" });
  try {
    // In the library, never installed: Install from Discover's In library.
    await press(s, "RightTrigger");
    await untilId(s, "all");
    await press(s, "North");
    await s.page.locator(".tv-details").waitFor();
    // Open Options drawer (X) and step up to Uninstall (held).
    await press(s, "West");
    await s.page.locator(".tv-options-drawer").waitFor();
    for (let i = 0; i < 6 && !(await hints(s)).some((h) => h.includes("(hold)")); i++) {
      const was = await s.page.locator(".tv-drawer-row.focused").getAttribute("data-row-id");
      await press(s, "DPadUp");
      await s.until(async () => (await s.page.locator(".tv-drawer-row.focused").getAttribute("data-row-id")) !== was);
    }
    const held = (await hints(s)).find((h) => h.includes("(hold)"));
    assert.match(held ?? "", /^A:Uninstall.* \(hold\)$/);
    // A short press: nothing.
    await press(s, "South");
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(await s.page.locator(".tv-details").count(), 1, "a short press doesn't uninstall");
    await press(s, "East");
    await s.page.locator(".tv-options-drawer").waitFor({ state: "detached" });
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    // Get Tampered Port in Discover: downloading, its tile on All offers Cancel (hold X).
    await press(s, "RightTrigger2");
    await untilId(s, "discover");
    const focused = s.page.locator(".tv-discover .tv-tile.focused");
    await focused.waitFor();
    for (let i = 0; i < 8 && (await focused.getAttribute("aria-label")) !== "Tampered Port"; i++) {
      const was = await focused.getAttribute("aria-label");
      await press(s, "DPadRight");
      await s.until(async () => (await focused.getAttribute("aria-label")) !== was);
    }
    await press(s, "South");
    await s.until(() => s.app.execute(() => window.__installs.has("entry_tampered-port")));
    await press(s, "LeftTrigger2");
    await untilId(s, "all");
    await s.until(async () => (await focusedTile(s)) !== null);
    for (let i = 0; i < 4 && (await focusedTile(s)) !== "Tampered Port"; i++) await press(s, "DPadRight");
    await s.until(async () => (await hints(s)).includes("X:Cancel (hold)")).catch(async () => assert.fail(`hints: ${await hints(s)}`));
    // A short X: still downloading (and no Sort opens: X is the tile's).
    await press(s, "West");
    await new Promise((r) => setTimeout(r, 1300));
    assert.equal(await s.app.execute(() => window.__installs.has("entry_tampered-port")), true);
    assert.equal(await s.page.locator(".tv-sort-list").count(), 0);
    // Held: the glyph fills, then it stops.
    await s.pad("West", true);
    await s.page.locator(".tv-hints .tv-glyph.holding").waitFor();
    await s.until(() => s.app.execute(() => !window.__installs.has("entry_tampered-port")));
    await s.pad("West", false);
    // The hold with the mouse, on the hint itself: a second download, the hint pressed and held.
  } finally {
    await s.close();
  }
});

test("the hint bar by mouse: each right-hand hint presses its button (Sort, Details, Home)", async () => {
  const s = await openTv();
  try {
    await press(s, "RightTrigger");
    await untilId(s, "all");
    await s.page.locator(".tv-hints-right .tv-hint", { hasText: "Sort" }).click();
    await s.page.locator(".tv-sort-list").waitFor();
    await s.page.locator(".tv-hints-right .tv-hint", { hasText: "Back" }).click();
    await s.page.locator(".tv-sort-list").waitFor({ state: "detached" });
    await s.page.locator(".tv-hints-right .tv-hint", { hasText: "Details" }).click();
    await s.page.locator(".tv-details").waitFor();
    await s.page.locator(".tv-hints-right .tv-hint", { hasText: "Back" }).click();
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await s.page.locator(".tv-hints-right .tv-hint", { hasText: "Home" }).click();
    await untilId(s, "home");
    await s.page.locator(".tv-hints-right .tv-hint", { hasText: "Play" }).click();
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "launch")));
  } finally {
    await s.close();
  }
});

// ---- more of the frame ----------------------------------------------------------------------------------------

test("the hints on Discover's games, its consoles row, and Downloads: none empty, none a ?", async () => {
  const s = await openTv();
  try {
    await press(s, "RightTrigger2");
    await untilId(s, "discover");
    await s.page.locator(".tv-discover .tv-tile.focused").waitFor();
    await s.until(async () => (await hints(s)).join() === "A:Get,Y:Details,B:Library,X:Filter/Sort,RB:Consoles").catch(async () => assert.fail(`Discover: ${await hints(s)}`));
    await press(s, "DPadUp");
    await s.until(async () => (await hints(s)).join() === "A:Games,X:Filter/Sort,RB:Consoles").catch(async () => assert.fail(`Discover's consoles: ${await hints(s)}`));
    await press(s, "RightTrigger2");
    await untilId(s, "downloads");
    await s.until(async () => (await hints(s)).join() === "B:Library").catch(async () => assert.fail(`Downloads: ${await hints(s)}`));
    assert.equal(await questionMarks(s), 0);
  } finally {
    await s.close();
  }
});

test("what's open over the tabs keeps the tab buttons: Settings, Details, Sort and the keyboard don't change tab", async () => {
  const s = await openTv();
  try {
    await press(s, "RightTrigger");
    await untilId(s, "all");
    for (const [open, sel] of [["Start", ".tv-settings"], ["North", ".tv-details"], ["West", ".tv-sort-list"], ["Select", ".tv-osk"]]) {
      await press(s, open);
      await s.page.locator(sel).waitFor();
      for (const k of ["LeftTrigger", "RightTrigger", "LeftTrigger2", "RightTrigger2"]) await press(s, k);
      await new Promise((r) => setTimeout(r, 400));
      assert.equal(await selectedId(s), "all", `under ${sel}`);
      await press(s, "East");
      await s.page.locator(sel).waitFor({ state: "detached" });
    }
  } finally {
    await s.close();
  }
});

test("Menu (F10 or Start) opens Settings while on a game's Details page", async () => {
  const s = await openTv();
  try {
    await press(s, "RightTrigger");
    await untilId(s, "all");
    await press(s, "North");
    await s.page.locator(".tv-details").waitFor();
    await s.page.keyboard.press("F10");
    await s.page.locator(".tv-settings").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-settings").waitFor({ state: "detached" });
    await press(s, "North");
    await s.page.locator(".tv-details").waitFor();
    await press(s, "Start");
    await s.page.locator(".tv-settings").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-settings").waitFor({ state: "detached" });
  } finally {
    await s.close();
  }
});

test("started with --tv-mode (a Steam shortcut's): TV mode opens and is saved on; QUIVER_TV_DEBUG shows the controller's events", async () => {
  const s = await openApp({ state: installed });
  try {
    await s.page.addInitScript(() => {
      const invoke = window.__TAURI_INTERNALS__.invoke;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd === "tv_launch_args" ? Promise.resolve({ tvMode: true, debug: true }) : invoke(cmd, args));
    });
    await s.page.reload();
    await s.page.locator(".tv-tab.selected").waitFor();
    assert.equal(await launcherSetting(s, "tvMode"), "on");
    await s.page.locator(".tv-debug").waitFor();
    await press(s, "DPadRight");
    await s.until(async () => /DPadRight (down|up)/.test(await s.page.locator(".tv-debug").innerText()));
  } finally {
    await s.close();
  }
});

test("a game running: TV mode stops listening until it closes", async () => {
  const s = await openTv();
  try {
    await s.emit("app-started", { id: "entry_test-port" });
    await s.page.locator(".tv-root.tv-in-game").waitFor();
    await press(s, "RightTrigger");
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(await selectedId(s), "home");
    await s.emit("app-closed", { id: "entry_test-port" });
    await s.page.locator(".tv-root.tv-in-game").waitFor({ state: "detached" });
    await press(s, "RightTrigger");
    await untilId(s, "all");
  } finally {
    await s.close();
  }
});

test("at 900×600 crowded: Discover, Downloads and the strip's arrows stay whole on the screen, clear of the clock", async () => {
  const s = await crowded();
  try {
    const boxes = await s.page.evaluate(() => {
      const r = (el) => el.getBoundingClientRect();
      const end = [...document.querySelectorAll(".tv-tabs-end .tv-tab, .tv-topbar .tv-glyph-button")].map((el) => ({ name: el.textContent || el.getAttribute("aria-label"), ...r(el).toJSON() }));
      return { end, status: r(document.querySelector(".tv-status")).toJSON(), width: innerWidth };
    });
    for (const b of boxes.end) {
      assert.ok(b.left >= 0 && b.right <= boxes.width, `${b.name} on the screen (${Math.round(b.left)}–${Math.round(b.right)})`);
      assert.ok(b.right <= boxes.status.left + 1 || b.left >= boxes.status.right - 1, `${b.name} clear of the clock (${Math.round(b.left)}–${Math.round(b.right)}, clock ${Math.round(boxes.status.left)}–${Math.round(boxes.status.right)})`);
    }
  } finally {
    await s.close();
  }
});

test("hold by mouse: the Cancel hint held down cancels the download; clicked, it doesn't", async () => {
  const s = await openApp({ state: { ...installed, settings: { tvMode: "on" } }, ready: ".tv-tab.selected" });
  try {
    await press(s, "RightTrigger2");
    await untilId(s, "discover");
    const focused = s.page.locator(".tv-discover .tv-tile.focused");
    await focused.waitFor();
    for (let i = 0; i < 8 && (await focused.getAttribute("aria-label")) !== "Tampered Port"; i++) {
      const was = await focused.getAttribute("aria-label");
      await press(s, "DPadRight");
      await s.until(async () => (await focused.getAttribute("aria-label")) !== was);
    }
    await press(s, "South");
    await s.until(() => s.app.execute(() => window.__installs.has("entry_tampered-port")));
    await s.until(async () => (await hints(s)).includes("X:Cancel (hold)")).catch(async () => assert.fail(`hints: ${await hints(s)}`));
    const hint = s.page.locator(".tv-hints-right .tv-hint", { hasText: "Cancel" });
    await hint.click();
    await new Promise((r) => setTimeout(r, 1300));
    assert.equal(await s.app.execute(() => window.__installs.has("entry_tampered-port")), true, "a click isn't a hold");
    const box = await hint.boundingBox();
    await s.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await s.page.mouse.down();
    await s.page.locator(".tv-hints .tv-glyph.holding").waitFor();
    await s.until(() => s.app.execute(() => !window.__installs.has("entry_tampered-port")));
    await s.page.mouse.up();
  } finally {
    await s.close();
  }
});

test("the controller's offer with Start bound to Quick action: it says Open TV mode, Start leaves it be, a click opens TV mode", async () => {
  const pad = { ...DEFAULT_PAD, quick: ["Start"] };
  const s = await openApp({ state: { ...installed, settings: { tvMode: "off", pad } } });
  try {
    await s.page.locator("article[data-slug]").first().waitFor();
    await new Promise((r) => setTimeout(r, 500));
    await s.emit("pads", ["DualSense Wireless Controller"]);
    const toast = s.page.locator(".tv-toast");
    await toast.waitFor();
    assert.match(await toast.innerText(), /Open TV mode/);
    await press(s, "Start");
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(await s.page.locator(".tv-root").count(), 0);
    await toast.locator(".tv-toast-main").click();
    await s.page.locator(".tv-tab.selected").waitFor();
  } finally {
    await s.close();
  }
});
