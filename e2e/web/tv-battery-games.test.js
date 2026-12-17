/**
 * TV mode: a game's lifecycle, end to end. Details in each state and its held buttons; the install queue, cancelling,
 * Downloads; the questions an install or Play asks over TV mode; Play with an update; picking a program; a game that
 * fails right after it starts; and updating from a tile and from Home.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

const PORT = "entry_test-port";
const TAMPERED = "entry_tampered-port";
const REMAKE = "entry_test-remake";
const HOUR = 3600_000;

const press = async (s, key) => {
  await s.pad(key, true);
  await s.pad(key, false);
};
const selectedTab = (s) => s.page.locator(".tv-tab.selected").innerText();
const hints = (s) => s.page.locator(".tv-hints-right").innerText();
const focusedTile = (s) => s.page.locator(".tv-tile.focused").getAttribute("aria-label");
const calls = (s, cmd) => s.app.execute((cmd) => window.__calls.filter((c) => c.cmd === cmd).map((c) => c.args), cmd);
const requests = (s) => s.app.execute(() => (window.__installRequests ?? []).map((r) => r.id));
const underWay = (s) => s.app.execute(() => [...window.__installs.keys()]);
const finish = (s, id) => s.app.execute((id) => (window.__installs.get(id).resolve({}), window.__installs.delete(id)), id);
const failInstall = (s, id, why) => s.app.execute(([id, why]) => (window.__installs.get(id).reject(why), window.__installs.delete(id)), [id, why]);
const files = (s) => s.app.execute(() => ({ library: window.__files.library.filter((i) => !i.removed).map((i) => i.id), installs: Object.keys(window.__files.installs) }));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** TV mode, opened with `state` as the saved files. */
const tv = ({ library = [], installs = {}, settings = {}, ...more } = {}, options = {}) =>
  openApp({ state: { library, installs, settings: { tvMode: "on", ...settings }, ...more }, ready: ".tv-tab.selected", ...options });

const item = (id, slug, addedAt = Date.now() - 86400_000) => ({ id, slug, addedAt });
const inst = (folder, more = {}) => ({ version: "1.0.0", folder, executables: [], installedAt: Date.now() - 86400_000, ...more });

/** Steps with the triggers (library, Discover, Downloads) to the tab named `name`. */
async function toPage(s, name) {
  for (let i = 0; i < 4; i++) {
    const now = await selectedTab(s);
    if (now.startsWith(name)) return;
    const was = now;
    await press(s, "RightTrigger2");
    await s.until(async () => (await selectedTab(s)) !== was);
  }
  assert.match(await selectedTab(s), new RegExp(`^${name}`));
}
/** The shoulder buttons along the library's tabs to `name`. */
async function toTab(s, name) {
  for (let i = 0; i < 6; i++) {
    const tabs = await s.page.locator(".tv-tab").allInnerTexts();
    const now = await selectedTab(s);
    if (now.startsWith(name)) return;
    const to = tabs.findIndex((t) => t.startsWith(name));
    const at = tabs.indexOf(now);
    await press(s, to > at ? "RightTrigger" : "LeftTrigger");
    await s.until(async () => (await selectedTab(s)) !== now);
  }
  assert.match(await selectedTab(s), new RegExp(`^${name}`));
}
/** Along the grid to the tile named `title`. */
async function toTile(s, title) {
  await s.page.locator(".tv-tile.focused").waitFor();
  for (const key of ["DPadLeft", "DPadRight"]) {
    for (let i = 0; i < 10; i++) {
      const was = await focusedTile(s);
      if (was.startsWith(title)) return;
      await press(s, key);
      const moved = await s.until(async () => (await focusedTile(s)) !== was, 1500).then(() => true, () => false);
      if (!moved) break;
    }
  }
  assert.match(await focusedTile(s), new RegExp(`^${title}`));
}
/** Up or down Downloads' rows to the one for `title`. */
async function toRow(s, title) {
  const focused = () => s.page.locator(".tv-dl-row.focused").innerText();
  for (const key of ["DPadDown", "DPadUp"]) {
    for (let i = 0; i < 8; i++) {
      const was = await focused();
      if (was.includes(title)) return;
      await press(s, key);
      const moved = await s.until(async () => (await focused()) !== was, 1500).then(() => true, () => false);
      if (!moved) break;
    }
  }
  assert.match(await focused(), new RegExp(title));
}
/** Y on the focused tile: its Details. */
async function details(s) {
  await press(s, "North");
  await s.page.locator(".tv-details").waitFor();
}
const buttons = (s) => s.page.locator(".tv-details-button").allInnerTexts();
const focusedButton = (s) => s.page.locator(".tv-details-button.focused").innerText();
/** Along Details' buttons to `label`. */
async function toButton(s, label) {
  const all = await buttons(s);
  const to = all.indexOf(label);
  assert.ok(to >= 0, `Details has ${label}: ${all.join(", ")}`);
  for (let i = 0; i < 10 && (await focusedButton(s)) !== label; i++) {
    const at = all.indexOf(await focusedButton(s));
    const was = await focusedButton(s);
    await press(s, to > at ? "DPadRight" : "DPadLeft");
    await s.until(async () => (await focusedButton(s)) !== was);
  }
  assert.equal(await focusedButton(s), label);
}
/** X on Details: opens the slide-over Options drawer. */
async function openOptions(s) {
  await press(s, "West");
  await s.page.locator(".tv-options-drawer").waitFor();
}
/** Up/down inside the topmost open TvDrawer until the row with `data-row-id={rowId}` is focused. */
async function toDrawerRow(s, rowId) {
  const drawer = s.page.locator(".tv-drawer").last();
  const focused = () => drawer.locator(".tv-drawer-row.focused").getAttribute("data-row-id");
  const all = await drawer.locator(".tv-drawer-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-row-id")));
  const target = all.indexOf(rowId);
  assert.ok(target >= 0, `Drawer has row "${rowId}": ${all.join(", ")}`);
  for (let i = 0; i < all.length + 2 && (await focused()) !== rowId; i++) {
    const cur = all.indexOf(await focused());
    const was = await focused();
    await press(s, target > cur ? "DPadDown" : "DPadUp");
    await s.until(async () => (await focused()) !== was);
  }
  assert.equal(await focused(), rowId);
}
/** Holds `key` until `done`, then lets go; how long it took. */
async function hold(s, key, done, timeout = 6000) {
  const start = Date.now();
  await s.pad(key, true);
  try {
    await s.until(done, timeout);
  } finally {
    await s.pad(key, false);
  }
  return Date.now() - start;
}

// ---------------------------------------------------------------------------------------------------------------------
// Details

test("Details of a game not in the library: Get and Options; Get adds it and downloads it, then it's installed", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    assert.match(await hints(s), /Get/);
    await details(s);
    assert.deepEqual(await buttons(s), ["Get", "Options"]);
    assert.equal(await focusedButton(s), "Get");
    assert.match(await hints(s), /Get/);
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    // Downloading: Get disappears while downloading, leaving Options and the progress indicator.
    await s.until(async () => (await buttons(s)).join() === "Options");
    await s.page.locator(".tv-details-busy").waitFor();
    assert.match(await s.page.locator(".tv-details-busy").innerText(), /Downloading/);
    assert.ok((await files(s)).library.includes(TAMPERED));
    await finish(s, TAMPERED);
    await s.until(async () => (await buttons(s)).join() === "Play,Saves,Options");
    assert.equal(await s.page.locator(".tv-details-busy").count(), 0);
    assert.ok((await files(s)).installs.includes(TAMPERED));
    // B closes it.
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Details of a game in the library, not installed: Install and Options → Remove from library (held)", async () => {
  const s = await tv({ library: [item(PORT, "test-port")] });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    assert.match(await hints(s), /Install/);
    await details(s);
    await s.until(async () => (await buttons(s)).includes("Install") && (await buttons(s)).includes("Options"));
    await openOptions(s);
    await toDrawerRow(s, "remove");
    assert.match(await hints(s), /Remove from library\s*hold/i);
    // A tap does nothing.
    await press(s, "South");
    await pause(1800);
    assert.equal(await s.page.locator(".tv-details").count(), 1);
    assert.ok((await files(s)).library.includes(PORT));
    // Held, it goes from the library, and Details closes. Not before the hold's time.
    const took = await hold(s, "South", async () => (await s.page.locator(".tv-details").count()) === 0);
    assert.ok(took >= 1300, `held for ${took} ms`);
    await s.until(async () => !(await files(s)).library.includes(PORT));
    // Discover still has it, now as a game not in the library: Get.
    await toTile(s, "Test Port");
    await s.until(async () => /Get/.test(await hints(s)));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Details of an installed game: Options → Uninstall (held) keeps it in the library, where Discover's Not installed finds it", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await details(s);
    await s.until(async () => (await buttons(s)).includes("Play") && (await buttons(s)).includes("Options"));
    await openOptions(s);
    await toDrawerRow(s, "uninstall");
    assert.match(await hints(s), /Uninstall\s*hold/i);
    await press(s, "South");
    await pause(1800);
    assert.equal((await calls(s, "uninstall")).length, 0, "a tap doesn't uninstall");
    await hold(s, "South", async () => (await s.page.locator(".tv-details").count()) === 0);
    await s.until(async () => (await calls(s, "uninstall")).length === 1);
    await s.until(async () => !(await files(s)).installs.includes(PORT));
    assert.ok((await files(s)).library.includes(PORT), "still in the library");
    // Out of the library's tabs: its console's tab goes, and All has nothing.
    await s.until(async () => (await s.page.locator(".tv-tab", { hasText: "Nintendo 64" }).count()) === 0);
    await s.page.locator(".tv-empty").waitFor();
    // Discover's Not installed has it, to install again.
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    await s.until(async () => /Install/.test(await hints(s)));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Details: Options → Uninstall and remove from library (held) takes it out of both", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await details(s);
    await openOptions(s);
    await toDrawerRow(s, "remove");
    await hold(s, "South", async () => (await s.page.locator(".tv-details").count()) === 0);
    await s.until(async () => {
      const f = await files(s);
      return !f.installs.includes(PORT) && !f.library.includes(PORT);
    });
    assert.equal((await calls(s, "uninstall")).length, 1);
    // Discover offers it as a game to get.
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    await s.until(async () => /Get/.test(await hints(s)));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Details: a hold started on Uninstall does Uninstall, not the row the d-pad moved to meanwhile", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await details(s);
    await openOptions(s);
    await toDrawerRow(s, "uninstall");
    await s.pad("South", true);
    await pause(300);
    // Down while A is still held: on to "Uninstall and remove from library".
    await press(s, "DPadDown");
    await pause(2200);
    await s.pad("South", false);
    await pause(300);
    const f = await files(s);
    assert.ok(!f.installs.includes(PORT) || (await s.page.locator(".tv-details").count()) === 1, "something happened or nothing did");
    assert.ok(f.library.includes(PORT), "the hold that started on Uninstall must not take the game out of the library too");
  } finally {
    await s.close();
  }
});

test("Details of a game with an update: Update to the newest, which installs it", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - HOUR }) } });
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    assert.match(await hints(s), /Play[\s\S]*Update/);
    await details(s);
    await s.until(async () => (await buttons(s)).includes("Update to v1.0.0"));
    await toButton(s, "Update to v1.0.0");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(PORT));
    // Updating: Play stays, Update disappears while downloading.
    await s.until(async () => !(await buttons(s)).some((b) => b.startsWith("Update")));
    await finish(s, PORT);
    await s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].version)) === "1.0.0");
    await s.until(async () => !(await buttons(s)).some((b) => b.startsWith("Update")));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a failed download: Details says why and offers Install again; Downloads lists it with Retry", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    await failInstall(s, TAMPERED, "The server said no.");
    // TV mode says it didn't install.
    await s.page.locator(".tv-notice", { hasText: "Tampered Port didn't install" }).waitFor();
    await s.until(async () => /Retry/.test(await hints(s)));
    await details(s);
    await s.page.locator(".tv-details .tv-error", { hasText: "The server said no." }).waitFor();
    assert.equal((await buttons(s))[0], "Install");
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await toPage(s, "Downloads");
    const row = s.page.locator(".tv-dl-row.failed");
    await row.waitFor();
    assert.match(await row.innerText(), /Tampered Port[\s\S]*The server said no\./);
    assert.match(await hints(s), /Retry/);
    // A retries.
    const before = (await requests(s)).length;
    await press(s, "South");
    await s.until(async () => (await requests(s)).length === before + 1);
    await s.page.locator(".tv-dl-row.active", { hasText: "Tampered Port" }).waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// The install queue, cancelling, Downloads

test("several Gets in a row install one at a time, in order; the ones waiting say so", async () => {
  const s = await tv();
  try {
    await toPage(s, "Discover");
    for (const title of ["Test Port", "Tampered Port", "Test Remake"]) {
      await toTile(s, title);
      await s.until(async () => /Get/.test(await hints(s)));
      await press(s, "South");
      await s.until(async () => !/Get/.test(await hints(s)));
    }
    await s.until(async () => (await requests(s)).length === 1);
    assert.deepEqual(await requests(s), [PORT]);
    // The tiles waiting: Cancel (hold) offered on them too.
    assert.match(await hints(s), /Downloads[\s\S]*Cancel\s*hold/i);
    await details(s);
    await s.page.locator(".tv-details-busy", { hasText: "Waiting to download…" }).waitFor();
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await toPage(s, "Downloads");
    await s.page.locator(".tv-dl-row.active", { hasText: "Test Port" }).waitFor();
    const queued = s.page.locator(".tv-dl-row.queued");
    await s.until(async () => (await queued.count()) === 2);
    assert.deepEqual((await queued.locator("strong").allInnerTexts()), ["Tampered Port", "Test Remake"]);
    for (const text of await queued.allInnerTexts()) assert.match(text, /Waiting for the download ahead/);
    // Each starts only when the one before it is done.
    await finish(s, PORT);
    await s.until(async () => (await requests(s)).length === 2);
    assert.deepEqual(await requests(s), [PORT, TAMPERED]);
    assert.deepEqual(await underWay(s), [TAMPERED]);
    await finish(s, TAMPERED);
    await s.until(async () => (await requests(s)).length === 3);
    assert.deepEqual(await requests(s), [PORT, TAMPERED, REMAKE]);
    await finish(s, REMAKE);
    // Finished this session: each row says what's installed, newest first.
    await s.until(async () => (await s.page.locator(".tv-dl-row.done").count()) === 3);
    assert.deepEqual(await s.page.locator(".tv-dl-row.done strong").allInnerTexts(), ["Test Remake", "Tampered Port", "Test Port"]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Downloads lists the waiting downloads in the order they'll start, whatever the library's order", async () => {
  // In the library already, not installed, in the opposite order to the one they're got in.
  const s = await tv({ library: [item(REMAKE, "test-remake"), item(TAMPERED, "tampered-port"), item(PORT, "test-port")] });
  try {
    await toPage(s, "Discover");
    for (const title of ["Test Port", "Tampered Port", "Test Remake"]) {
      await toTile(s, title);
      await s.until(async () => /Install/.test(await hints(s)));
      await press(s, "South");
      await s.until(async () => !/Install/.test(await hints(s)));
    }
    await toPage(s, "Downloads");
    const queued = s.page.locator(".tv-dl-row.queued strong");
    await s.until(async () => (await queued.count()) === 2);
    const shown = await queued.allInnerTexts();
    await finish(s, PORT);
    await s.until(async () => (await requests(s)).length === 2);
    const started = (await requests(s))[1] === TAMPERED ? "Tampered Port" : "Test Remake";
    assert.equal(shown[0], started, `the first waiting row (${shown.join(", ")}) is the next to start`);
  } finally {
    await s.close();
  }
});

test("held X takes a waiting game out of the queue, and stops one downloading, whose next then starts", async () => {
  const s = await tv();
  try {
    await toPage(s, "Discover");
    for (const title of ["Test Port", "Tampered Port", "Test Remake"]) {
      await toTile(s, title);
      await press(s, "South");
      await s.until(async () => !/Get/.test(await hints(s)));
    }
    await s.until(async () => (await requests(s)).length === 1);
    // Test Remake, waiting: a tap of X does nothing to it.
    await toTile(s, "Test Remake");
    assert.match(await hints(s), /Cancel\s*hold/i);
    await press(s, "West");
    await pause(1500);
    await toPage(s, "Downloads");
    assert.equal(await s.page.locator(".tv-dl-row.queued").count(), 2);
    // Held on its row in Downloads: out of the queue.
    const row = (title) => s.page.locator(".tv-dl-row", { hasText: title });
    await toRow(s, "Test Remake");
    assert.match(await hints(s), /Cancel\s*hold/i);
    const took = await hold(s, "West", async () => (await row("Test Remake").count()) === 0);
    assert.ok(took >= 800, `held ${took} ms`);
    // Test Port, downloading: held X on its row stops it, and Tampered Port starts.
    await toRow(s, "Test Port");
    assert.match(await hints(s), /Cancel\s*hold/i);
    await hold(s, "West", async () => (await calls(s, "cancel_install")).length === 1);
    await s.until(async () => (await requests(s)).length === 2);
    assert.deepEqual(await requests(s), [PORT, TAMPERED]);
    await s.until(async () => (await row("Test Port").count()) === 0);
    await finish(s, TAMPERED);
    await pause(500);
    assert.deepEqual(await requests(s), [PORT, TAMPERED], "the one taken out of the queue never starts");
    // Both cancelled stay in the library, not installed: Discover has them to install.
    const f = await files(s);
    assert.deepEqual(f.installs, [TAMPERED]);
    assert.ok(f.library.includes(PORT) && f.library.includes(REMAKE));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("held X on a downloading tile stops it; Cancel isn't offered once it's installing", async () => {
  const s = await tv({ library: [item(PORT, "test-port")] });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(PORT));
    await s.until(async () => /Cancel\s*hold/i.test(await hints(s)));
    // Unpacking: no Cancel.
    await s.emit("install-progress", { id: PORT, phase: "installing", received: 10, total: 10 });
    await s.until(async () => !/Cancel/.test(await hints(s)));
    await s.pad("West", true);
    await pause(1500);
    await s.pad("West", false);
    assert.equal((await calls(s, "cancel_install")).length, 0);
    // X there is Discover's own again: its Filter list, which B closes.
    await s.page.locator(".tv-dropdown").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-dropdown").waitFor({ state: "detached" });
    // Its Downloads row: Installing…, and no Cancel either.
    await toPage(s, "Downloads");
    await s.page.locator(".tv-dl-row.active", { hasText: "Installing…" }).waitFor();
    assert.doesNotMatch(await hints(s), /Cancel/);
    await s.pad("West", true);
    await pause(1500);
    await s.pad("West", false);
    assert.equal((await calls(s, "cancel_install")).length, 0);
    // Downloading again (a progress event), Cancel is back; held on the tile, it stops.
    await s.emit("install-progress", { id: PORT, phase: "downloading", received: 5, total: 10 });
    await s.page.locator(".tv-dl-row.active", { hasText: "Downloading 50%" }).waitFor();
    await s.until(async () => /Cancel\s*hold/i.test(await hints(s)));
    // Its tile in All (Discover leaves out what the library's tabs have, once it's left).
    await press(s, "East");
    await s.until(async () => !(await selectedTab(s)).startsWith("Downloads"));
    await toTab(s, "All");
    await toTile(s, "Test Port");
    assert.match(await hints(s), /Downloads[\s\S]*Cancel\s*hold/i);
    await hold(s, "West", async () => (await calls(s, "cancel_install")).length === 1);
    // Stopped, not installed: out of All again.
    await s.page.locator(".tv-empty").waitFor();
    assert.deepEqual((await files(s)).installs, []);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Cancel isn't offered on an installed or not-installed game, and X there opens the list it usually does", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    assert.doesNotMatch(await hints(s), /Cancel/);
    await press(s, "West");
    await s.page.locator(".tv-sort-list").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-sort-list").waitFor({ state: "detached" });
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    assert.doesNotMatch(await hints(s), /Cancel/);
    await press(s, "West");
    await s.page.locator(".tv-dropdown").waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Downloads: Update all (X) updates every game, one at a time; focus stays on its row as rows move", async () => {
  const s = await tv({
    library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")],
    installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - HOUR }), [TAMPERED]: inst("tampered-port", { version: "0.7.0" }) },
  });
  try {
    await toPage(s, "Downloads");
    const updateAll = s.page.locator(".tv-dl-row.update-all");
    await updateAll.waitFor();
    assert.match(await updateAll.innerText(), /Update all[\s\S]*2 games have updates/);
    assert.match(await updateAll.getAttribute("class"), /focused/);
    assert.match(await hints(s), /Update all/);
    await press(s, "West");
    await s.until(async () => (await requests(s)).length === 1);
    await s.until(async () => (await updateAll.count()) === 0);
    // One updating, the other waiting its turn.
    await s.page.locator(".tv-dl-row.active").waitFor();
    await s.page.locator(".tv-dl-row.queued").waitFor();
    const second = await s.page.locator(".tv-dl-row.queued strong").innerText();
    // Focus on the waiting one, which stays on it as it moves up to downloading.
    await toRow(s, second);
    const [firstId] = await requests(s);
    await finish(s, firstId);
    await s.until(async () => (await requests(s)).length === 2);
    await s.page.locator(".tv-dl-row.active", { hasText: second }).waitFor();
    assert.match(await s.page.locator(".tv-dl-row.focused").innerText(), new RegExp(second));
    await finish(s, (await requests(s))[1]);
    await s.until(async () => (await s.app.execute(() => Object.values(window.__files.installs).every((i) => i.version === "1.0.0"))));
    assert.deepEqual(s.errors, []);
    // Updated this session: the finished rows say so, as a first install's do.
    await s.until(async () => (await s.page.locator(".tv-dl-row.done").count()) === 2, 3000).catch(() => {});
    assert.equal(await s.page.locator(".tv-dl-row.done").count(), 2, `an update that finished this session is listed as finished: rows now ${JSON.stringify(await s.page.locator(".tv-dl-row").allInnerTexts())}`);
  } finally {
    await s.close();
  }
});

test("Downloads: A plays a finished game, Y opens its Details, B goes back to the library", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    await toPage(s, "Downloads");
    // Downloading: A does nothing, Y is Details.
    await s.page.locator(".tv-dl-row.active.focused", { hasText: "Tampered Port" }).waitFor();
    assert.doesNotMatch(await hints(s), /Play/);
    await finish(s, TAMPERED);
    await s.page.locator(".tv-dl-row.done.focused", { hasText: "Installed v1.0.0" }).waitFor();
    assert.match(await hints(s), /Play[\s\S]*Details[\s\S]*Library/);
    await press(s, "South");
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.equal((await calls(s, "launch"))[0].id, TAMPERED);
    await press(s, "North");
    await s.page.locator(".tv-details").waitFor();
    assert.equal(await s.page.locator(".tv-details").getAttribute("aria-label"), "Tampered Port");
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    assert.match(await selectedTab(s), /^Downloads/);
    await press(s, "East");
    await s.until(async () => !(await selectedTab(s)).startsWith("Downloads"));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// The questions an install asks, over TV mode

const asset = (filename, os = "windows", more = {}) => ({ id: filename, url: `https://example.com/${filename}`, filename, os, architecture: "x64", format: filename.split(".").pop(), checksum: `sha256:${"b".repeat(64)}`, ...more });
const releaseOf = (...assets) => [{ id: "release_1.0.0", version: "1.0.0", releasedAt: Date.UTC(2026, 0, 1), prerelease: false, assets }];
const reachable = (locator) => locator.evaluate((el) => el.closest("[inert]") === null);
const activeText = (s) => s.page.evaluate(() => document.activeElement?.textContent?.trim());
/** TV mode has the controller again: RB/LB change tab. */
async function tvHasController(s) {
  const was = await selectedTab(s);
  await press(s, was === "Discover" ? "RightTrigger2" : "LeftTrigger2");
  await s.until(async () => (await selectedTab(s)) !== was);
  await press(s, was === "Discover" ? "LeftTrigger2" : "RightTrigger2");
  await s.until(async () => (await selectedTab(s)) === was);
}

test("declining a release Quiver hasn't verified leaves the game as it was, and the next in the queue starts", async () => {
  const changed = (api) => api.setReleases("test-port", releaseOf(asset("Port-windows-x64.zip", "windows", { checksum: undefined, unverifiedChecksum: `sha256:${"a".repeat(64)}` })));
  const s = await tv({}, { config: { os: "windows", arch: "x64" }, prepare: changed });
  try {
    await toPage(s, "Discover");
    // Tampered Port downloading, then Test Port and Test Remake waiting behind it.
    for (const title of ["Tampered Port", "Test Port", "Test Remake"]) {
      await toTile(s, title);
      await press(s, "South");
      await s.until(async () => !/Get/.test(await hints(s)));
    }
    await s.until(async () => (await requests(s)).length === 1);
    await finish(s, TAMPERED);
    // Test Port's turn: its question, over TV mode, with the controller.
    const prompt = s.page.locator(".unverified-prompt");
    await prompt.waitFor();
    assert.equal(await reachable(prompt), true);
    await s.until(async () => (await activeText(s)) === "Cancel");
    // B is Cancel too.
    await press(s, "East");
    await prompt.waitFor({ state: "detached" });
    // Not stuck: Test Remake starts, and Test Port is in the library to install.
    await s.until(async () => (await requests(s)).length === 2);
    assert.deepEqual(await requests(s), [TAMPERED, REMAKE]);
    await toTile(s, "Test Port");
    await s.until(async () => /Install/.test(await hints(s)));
    await tvHasController(s);
    // Asked again: Install anyway with the d-pad and A, and it downloads once Test Remake is done.
    await toTile(s, "Test Port");
    await press(s, "South");
    await finish(s, REMAKE);
    await prompt.waitFor();
    await s.until(async () => (await activeText(s)) === "Cancel");
    await press(s, "DPadRight");
    await s.until(async () => (await activeText(s)) === "Install anyway");
    await press(s, "South");
    await prompt.waitFor({ state: "detached" });
    await s.until(async () => (await underWay(s)).includes(PORT));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a Windows installer's setup question opens over TV mode: Cancel or B leave it not installed, Run its setup installs it", async () => {
  const msi = (api) => api.setReleases("test-port", releaseOf(asset("Port-setup.msi")));
  const s = await tv({ library: [item(PORT, "test-port")] }, { config: { os: "windows", arch: "x64" }, prepare: msi });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    await press(s, "South");
    const prompt = s.page.locator(".setup-prompt");
    await prompt.waitFor();
    assert.equal(await reachable(prompt), true);
    assert.match(await prompt.innerText(), /Open Test Port's setup program\?/);
    await s.until(async () => (await activeText(s)) === "Run its setup");
    // Waiting on the player, the tile says so rather than downloading for ever.
    assert.equal(await s.page.locator(".tv-root.tv-asking").count(), 1);
    // B: not installed, nothing downloading.
    await press(s, "East");
    await prompt.waitFor({ state: "detached" });
    await s.until(async () => /Install/.test(await hints(s)));
    assert.equal((await requests(s)).length, 0);
    await tvHasController(s);
    // Cancel, by the d-pad and A.
    await toTile(s, "Test Port");
    await press(s, "South");
    await prompt.waitFor();
    await s.until(async () => (await activeText(s)) === "Run its setup");
    await press(s, "DPadRight");
    await s.until(async () => (await activeText(s)) === "Cancel");
    await press(s, "South");
    await prompt.waitFor({ state: "detached" });
    await s.until(async () => /Install/.test(await hints(s)));
    assert.equal((await requests(s)).length, 0);
    // Run its setup: it installs.
    await press(s, "South");
    await prompt.waitFor();
    await s.until(async () => (await activeText(s)) === "Run its setup");
    await press(s, "South");
    await prompt.waitFor({ state: "detached" });
    await s.until(async () => (await underWay(s)).includes(PORT));
    assert.equal(await s.app.execute(() => window.__installRequests[0].filename), "Port-setup.msi");
    await finish(s, PORT);
    await s.until(async () => (await files(s)).installs.includes(PORT));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a release with several files for this computer: TV mode's own Which download?, with the d-pad, A and B", async () => {
  const two = (api) => api.setReleases("test-port", releaseOf(asset("Port-linux-a.zip", "linux"), asset("Port-linux-b.zip", "linux")));
  const s = await tv({ library: [item(PORT, "test-port")] }, { prepare: two });
  try {
    await toPage(s, "Discover");
    // Queued behind it, to see a cancelled pick doesn't hold the queue up.
    await toTile(s, "Tampered Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    await toTile(s, "Test Port");
    await press(s, "South");
    await finish(s, TAMPERED);
    const picker = s.page.locator('.tv-dialog-backdrop[aria-label="Choose a download"]');
    await picker.waitFor();
    assert.equal(await reachable(picker), true);
    assert.deepEqual(await picker.locator(".tv-asset-list li span").allInnerTexts(), ["Port-linux-a.zip", "Port-linux-b.zip"]);
    assert.match(await hints(s), /Download this[\s\S]*Cancel/);
    assert.match(await picker.locator("li.focused").innerText(), /Port-linux-a\.zip/);
    // B: no download, and nothing stuck.
    await press(s, "East");
    await picker.waitFor({ state: "detached" });
    await s.until(async () => /Install/.test(await hints(s)));
    assert.deepEqual(await underWay(s), []);
    // Again: down to the second, A downloads it.
    await press(s, "South");
    await picker.waitFor();
    await press(s, "DPadDown");
    await s.until(async () => /Port-linux-b\.zip/.test(await picker.locator("li.focused").innerText()));
    await press(s, "DPadDown");
    await press(s, "South");
    await picker.waitFor({ state: "detached" });
    await s.until(async () => (await underWay(s)).includes(PORT));
    assert.equal(await s.app.execute(() => window.__installRequests.at(-1).filename), "Port-linux-b.zip");
    await finish(s, PORT);
    await s.until(async () => (await files(s)).installs.includes(PORT));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Which download? in TV mode shows VirusTotal status, expands Show all files, and never mounts desktop ChooseFile", async () => {
  const mixed = (api) =>
    api.setReleases(
      "test-port",
      releaseOf(
        { ...asset("Port-linux-a.zip", "linux"), scan: { verdict: "warning", engines: "2/70" } },
        asset("Port-linux-b.zip", "linux"),
        asset("Port-windows.zip", "windows"),
      ),
    );
  const s = await tv({ library: [item(PORT, "test-port")] }, { prepare: mixed });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    await press(s, "South");
    const picker = s.page.locator('.tv-dialog-backdrop[aria-label="Choose a download"]');
    await picker.waitFor();
    // Desktop ChooseFile must not mount while TV mode is open.
    assert.equal(await s.page.locator(".tv-desktop [role='dialog']").count(), 0);
    // Shows the 2 Linux assets (with VirusTotal warning metadata) plus "Show all files".
    assert.deepEqual(await picker.locator(".tv-asset-list li span").allInnerTexts(), ["Port-linux-a.zip", "Port-linux-b.zip", "Show all files"]);
    assert.match(await picker.locator(".tv-asset-list li").first().innerText(), /VirusTotal warning \(2\/70\)/);
    // Navigate down to "Show all files" and press A to reveal the Windows asset.
    await press(s, "DPadDown");
    await press(s, "DPadDown");
    await s.until(async () => /Show all files/.test(await picker.locator("li.focused").innerText()));
    await press(s, "South");
    await s.until(async () => (await picker.locator(".tv-asset-list li span").allInnerTexts()).includes("Port-windows.zip"));
    assert.deepEqual(await picker.locator(".tv-asset-list li span").allInnerTexts(), ["Port-linux-a.zip", "Port-linux-b.zip", "Port-windows.zip"]);
    await press(s, "East");
    await picker.waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Play on a game that needs the player's own copy: Play without it starts it, from the controller", async () => {
  const needsCopy = (api) =>
    api.setEntry("test-port", {
      launcher: { folderName: "test-port", filesToAdd: ["portable.txt"], setupFiles: [{ id: "rom", label: "Test Port ROM", accepted: [], destination: "baserom.z64" }] },
    });
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } }, { prepare: needsCopy });
  try {
    await toTab(s, "All");
    await press(s, "South");
    const prompt = s.page.locator(".own-copy-prompt");
    await prompt.waitFor();
    assert.equal(await reachable(prompt), true);
    await s.until(async () => (await activeText(s)) === "Choose a file…");
    await press(s, "DPadRight");
    await s.until(async () => (await activeText(s)) === "Play without it");
    await press(s, "South");
    await prompt.waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "launch")).length === 1);
    await tvHasController(s);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Get with Ask where to install on: the folder question opens over TV mode, where the controller reaches it", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) }, settings: { askWhereToInstall: true } });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await press(s, "South");
    const place = s.page.locator(".place-app");
    await place.waitFor({ state: "attached" });
    assert.equal(await reachable(place), true, "the folder question is reachable, not under the inert desktop");
  } finally {
    await s.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// Play with an update waiting (updates/PlayFlow.tsx)

const outdated = (more = {}) => ({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - HOUR }) }, ...more });
const prompt = (s) => s.page.locator(".tv-dialog-backdrop", { hasText: "Update available" });
/** A on Home's first tile (Recently played): Test Port. */
async function playFromHome(s) {
  await s.page.locator(".tv-tile.focused").waitFor();
  assert.equal(await focusedTile(s), "Test Port");
  await press(s, "South");
}

test("Play with an update: the question says from what to what; Play without updating starts the installed one", async () => {
  const s = await tv(outdated());
  try {
    await playFromHome(s);
    await prompt(s).waitFor();
    assert.match(await prompt(s).locator(".tv-dialog-delta").innerText(), /v0\.7\.0\s*→\s*v1\.0\.0/);
    assert.deepEqual(await prompt(s).locator(".tv-dialog-buttons button").allInnerTexts(), ["Update & play", "Update", "Play without updating", "Skip this version", "Cancel"]);
    assert.match(await hints(s), /Update & play[\s\S]*Update[\s\S]*Play without updating[\s\S]*Skip this version[\s\S]*Cancel/);
    await press(s, "North");
    await prompt(s).waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.equal((await requests(s)).length, 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Play with an update: Skip this version plays, and the update isn't offered again", async () => {
  const s = await tv(outdated());
  try {
    await s.page.locator(".tv-shelf h3", { hasText: "Updates available" }).waitFor();
    await playFromHome(s);
    await prompt(s).waitFor();
    await press(s, "Start");
    await prompt(s).waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.equal(await s.app.execute(() => window.__files.installs["entry_test-port"].declined), "1.0.0");
    await s.page.locator(".tv-shelf h3", { hasText: "Updates available" }).waitFor({ state: "detached" });
    assert.doesNotMatch(await hints(s), /Update/);
    // The next Play doesn't ask.
    await press(s, "South");
    await s.until(async () => (await calls(s, "launch")).length === 2);
    assert.equal(await prompt(s).count(), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Play with an update: Cancel does nothing; Update downloads it without starting the game", async () => {
  const s = await tv(outdated());
  try {
    await playFromHome(s);
    await prompt(s).waitFor();
    await press(s, "East");
    await prompt(s).waitFor({ state: "detached" });
    await pause(500);
    assert.equal((await calls(s, "launch")).length, 0);
    assert.equal((await requests(s)).length, 0);
    await press(s, "South");
    await prompt(s).waitFor();
    await press(s, "West");
    await prompt(s).waitFor({ state: "detached" });
    await s.until(async () => (await underWay(s)).includes(PORT));
    await finish(s, PORT);
    await s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].version)) === "1.0.0");
    await pause(500);
    assert.equal((await calls(s, "launch")).length, 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Play with an update: Update & play updates, then starts it; B meanwhile lets it update without starting", async () => {
  const s = await tv(outdated());
  try {
    await playFromHome(s);
    await prompt(s).waitFor();
    await press(s, "South");
    const updating = s.page.locator(".tv-dialog-backdrop", { hasText: "Updating to v1.0.0…" });
    await updating.waitFor();
    assert.match(await hints(s), /Don't start it/);
    await s.until(async () => (await underWay(s)).includes(PORT));
    assert.equal((await calls(s, "launch")).length, 0);
    await finish(s, PORT);
    await updating.waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.equal(await s.app.execute(() => window.__files.installs["entry_test-port"].version), "1.0.0");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
  // B while it updates: no game started after.
  const s2 = await tv(outdated());
  try {
    await playFromHome(s2);
    await prompt(s2).waitFor();
    await press(s2, "South");
    const updating = s2.page.locator(".tv-dialog-backdrop", { hasText: "Updating to v1.0.0…" });
    await updating.waitFor();
    await s2.until(async () => (await underWay(s2)).includes(PORT));
    await press(s2, "East");
    await updating.waitFor({ state: "detached" });
    await finish(s2, PORT);
    await s2.until(async () => (await s2.app.execute(() => window.__files.installs["entry_test-port"].version)) === "1.0.0");
    await pause(500);
    assert.equal((await calls(s2, "launch")).length, 0);
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

test("Play with an update: Update & play when the update fails offers to play the installed version", async () => {
  const s = await tv(outdated());
  try {
    await playFromHome(s);
    await prompt(s).waitFor();
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(PORT));
    await failInstall(s, PORT, "The server said no.");
    const failed = s.page.locator(".tv-dialog-backdrop", { hasText: "Update failed" });
    await failed.waitFor();
    assert.match(await failed.innerText(), /The server said no\./);
    assert.match(await hints(s), /Play v0\.7\.0[\s\S]*Back/);
    await press(s, "South");
    await failed.waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("TV mode's Updates setting: Off plays at once, Automatic updates first", async () => {
  const off = await tv(outdated({ settings: { tv: { updateBehavior: "off" } } }));
  try {
    await playFromHome(off);
    await off.until(async () => (await calls(off, "launch")).length === 1);
    assert.equal(await prompt(off).count(), 0);
    assert.equal((await requests(off)).length, 0);
  } finally {
    await off.close();
  }
  const auto = await tv(outdated({ settings: { tv: { updateBehavior: "auto" } } }));
  try {
    await playFromHome(auto);
    await auto.until(async () => (await underWay(auto)).includes(PORT));
    assert.equal(await prompt(auto).count(), 0);
    assert.equal((await calls(auto, "launch")).length, 0);
    await finish(auto, PORT);
    await auto.until(async () => (await calls(auto, "launch")).length === 1);
  } finally {
    await auto.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// Which program starts it (programs/ProgramPrompt.tsx)

test("a game with several programs picked asks which starts it: d-pad, A starts that one, B starts none", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR, launch: { programs: ["bin/game.sh", "bin/editor.sh"] } }) } });
  try {
    await playFromHome(s);
    const dialog = s.page.locator('.tv-dialog-backdrop[aria-label="Choose a program"]');
    await dialog.waitFor();
    assert.equal(await reachable(dialog), true);
    assert.deepEqual(await dialog.locator("li span").allInnerTexts(), ["bin/game.sh", "bin/editor.sh"]);
    assert.match(await hints(s), /Start this[\s\S]*Cancel/);
    await press(s, "East");
    await dialog.waitFor({ state: "detached" });
    await pause(300);
    assert.equal((await calls(s, "launch")).length, 0);
    await press(s, "South");
    await dialog.waitFor();
    await press(s, "DPadDown");
    await s.until(async () => (await dialog.locator("li.focused span").textContent()) === "bin/editor.sh");
    await press(s, "South");
    await dialog.waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.equal((await calls(s, "launch"))[0].launch.executable, "bin/editor.sh");
    // Not remembered: it asks again.
    await press(s, "South");
    await dialog.waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a folder with several programs and none named: the pick is remembered, and Details' Change program forgets it", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await s.page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) =>
        cmd === "tv_programs" ? (window.__calls.push({ cmd, args }), Promise.resolve({ matched: null, choices: ["gpu-check", "game"], unsure: false })) : invoke(cmd, args);
    });
    await playFromHome(s);
    const dialog = s.page.locator('.tv-dialog-backdrop[aria-label="Choose a program"]');
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /Play remembers the one you pick/);
    await press(s, "DPadDown");
    await s.until(async () => (await dialog.locator("li.focused span").textContent()) === "game");
    await press(s, "South");
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.equal(await s.app.execute(() => window.__files.installs["entry_test-port"].launch?.executable), "game");
    // The next Play starts it without asking.
    await press(s, "South");
    await s.until(async () => (await calls(s, "launch")).length === 2);
    assert.equal(await dialog.count(), 0);
    // Options → Launch options → Start program → Let Quiver choose forgets the remembered program.
    await details(s);
    await openOptions(s);
    await toDrawerRow(s, "launch-options");
    await press(s, "South");
    await s.page.locator(".tv-launch-options").waitFor();
    await toDrawerRow(s, "start-program");
    await press(s, "South");
    await s.page.locator('.tv-drawer-row[data-row-id="exe-auto"]').waitFor();
    await toDrawerRow(s, "exe-auto");
    await press(s, "South");
    await s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].launch?.executable)) === undefined);
    // Close Launch options & Details, then Play asks again.
    await press(s, "East");
    await s.page.locator(".tv-launch-options").waitFor({ state: "detached" });
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await press(s, "South");
    await dialog.waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// A game that fails right after starting (programs/usePrograms.ts), and the ROM it needs (RomDialog.tsx)

test("a game that crashes right after starting is said in TV mode, and A plays it again", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await playFromHome(s);
    await s.until(async () => (await calls(s, "launch")).length === 1);
    // The game's log, as the Rust side reads it (the desktop's report dialog asks for it).
    await s.page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd === "game_log" ? Promise.resolve("Loading, then Segmentation fault") : invoke(cmd, args));
    });
    await s.emit("app-failed", { id: PORT, folder: "test-port", kind: "crashed", code: null, what: "segmentation fault", line: null });
    await s.page.locator(".tv-notice", { hasText: "Test Port" }).waitFor();
    await s.page.locator(".tv-tile.focused .tv-badge.error").waitFor();
    await details(s);
    await s.page.locator(".tv-details .tv-error").waitFor();
    assert.equal((await buttons(s))[0], "Play");
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    assert.match(await hints(s), /Play/);
    await press(s, "South");
    await s.until(async () => (await calls(s, "launch")).length === 2);
    assert.deepEqual(s.errors, []);
    // The desktop's report dialog isn't left waiting under TV mode, to greet the player when they leave it.
    const hidden = await s.page.locator('.tv-desktop [role="dialog"]').evaluateAll((d) => d.map((x) => x.getAttribute("aria-label")));
    assert.deepEqual(hidden, [], "no desktop dialog left waiting under TV mode");
  } finally {
    await s.close();
  }
});

test("a game that closes for want of its ROM: TV mode's dialog, Close, Open folder, then Choose the file plays it", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await s.page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd === "tv_place_rom" ? (window.__calls.push({ cmd, args }), Promise.resolve(true)) : invoke(cmd, args));
    });
    await playFromHome(s);
    await s.until(async () => (await calls(s, "launch")).length === 1);
    const rom = { file: "baserom.us.z64", into: "roms", dir: "/home/player/Games/Quiver/test-port", readme: null };
    await s.emit("app-failed", { id: PORT, folder: "test-port", kind: "early", code: 1, what: null, line: "ROM not found", rom });
    const dialog = s.page.locator(".tv-dialog-backdrop", { hasText: "Test Port needs your own copy of the game" });
    await dialog.waitFor();
    assert.equal(await reachable(dialog), true);
    assert.match(await dialog.innerText(), /baserom\.us\.z64[\s\S]*roms folder/);
    assert.match(await hints(s), /Choose the file…[\s\S]*Open folder[\s\S]*Close/);
    // No notice besides the dialog.
    assert.equal(await s.page.locator(".tv-notice").count(), 0);
    await press(s, "West");
    await s.until(async () => (await calls(s, "open_folder")).length === 1);
    await press(s, "East");
    await dialog.waitFor({ state: "detached" });
    await s.page.locator(".tv-tile.focused .tv-badge.error").waitFor();
    await s.emit("app-failed", { id: PORT, folder: "test-port", kind: "early", code: 1, what: null, line: "ROM not found", rom });
    await dialog.waitFor();
    await press(s, "South");
    await dialog.waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "tv_place_rom")).length === 1);
    assert.deepEqual((await calls(s, "tv_place_rom"))[0], { dir: rom.dir, into: "roms", file: rom.file });
    await s.until(async () => (await calls(s, "launch")).length === 2);
    await s.page.locator(".tv-tile.focused .tv-badge.error").waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// Updating from a tile, and from Home's Updates shelf

test("X on a game with an update updates it, from All", async () => {
  const s = await tv(outdated());
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    assert.match(await hints(s), /Play[\s\S]*Update/);
    assert.doesNotMatch(await hints(s), /Sort/);
    await press(s, "West");
    await s.until(async () => (await underWay(s)).includes(PORT));
    await s.page.locator(".tv-tile.focused .tv-badge.busy").waitFor();
    await s.until(async () => /Downloads[\s\S]*Cancel\s*hold/i.test(await hints(s)));
    await finish(s, PORT);
    await s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].version)) === "1.0.0");
    await s.until(async () => !/Update/.test(await hints(s)));
    assert.equal((await calls(s, "launch")).length, 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Home's Updates shelf: Update all (A or X) updates every game; X on one of its tiles updates that one", async () => {
  const two = {
    library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")],
    installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - HOUR }), [TAMPERED]: inst("tampered-port", { version: "0.7.0" }) },
  };
  const s = await tv(two);
  try {
    await s.page.locator(".tv-shelf h3", { hasText: "Updates available" }).waitFor();
    // Down from Recently played: the Updates shelf, its Update all card first.
    await press(s, "DPadDown");
    await s.page.locator(".tv-shelf.active", { hasText: "Updates available" }).waitFor();
    await s.until(async () => /Update all/.test(await hints(s)));
    await s.page.locator(".tv-home-info", { hasText: "Updates waiting" }).waitFor();
    // X on a tile of the shelf: that game alone.
    await press(s, "DPadRight");
    await s.until(async () => !/Update all/.test(await hints(s)));
    const one = await focusedTile(s);
    await press(s, "West");
    await s.until(async () => (await requests(s)).length === 1);
    await finish(s, (await requests(s))[0]);
    await s.until(async () => (await s.app.execute(() => Object.values(window.__files.installs).filter((i) => i.version === "1.0.0").length)) === 1);
    assert.equal(await s.page.locator(".tv-shelf", { hasText: "Updates available" }).locator(".tv-tile:not(.tv-update-all)").count(), 1);
    assert.notEqual(await s.page.locator(".tv-shelf", { hasText: "Updates available" }).locator(".tv-tile:not(.tv-update-all)").getAttribute("aria-label"), one);
  } finally {
    await s.close();
  }
  const s2 = await tv(two);
  try {
    await s2.page.locator(".tv-shelf h3", { hasText: "Updates available" }).waitFor();
    await press(s2, "DPadDown");
    await s2.until(async () => /Update all/.test(await hints(s2)));
    await press(s2, "South");
    await s2.until(async () => (await requests(s2)).length === 1);
    await finish(s2, (await requests(s2))[0]);
    await s2.until(async () => (await requests(s2)).length === 2);
    await finish(s2, (await requests(s2))[1]);
    await s2.page.locator(".tv-shelf h3", { hasText: "Updates available" }).waitFor({ state: "detached" });
    assert.equal((await calls(s2, "launch")).length, 0);
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// Edges: a queued update, a failed update, a crash with an update waiting, Change version

test("an installed game waiting its turn to update stays on Home's shelves", async () => {
  const s = await tv({
    library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")],
    installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - HOUR }), [TAMPERED]: inst("tampered-port", { version: "0.7.0", lastPlayed: Date.now() - 2 * HOUR }) },
  });
  try {
    await toPage(s, "Downloads");
    await s.page.locator(".tv-dl-row.update-all").waitFor();
    await press(s, "West");
    await s.until(async () => (await requests(s)).length === 1);
    const waiting = (await requests(s))[0] === PORT ? "Tampered Port" : "Test Port";
    await s.page.locator(".tv-dl-row.queued", { hasText: waiting }).waitFor();
    // Home: the one waiting is still among Recently played.
    await press(s, "East");
    await s.until(async () => (await selectedTab(s)) === "Home");
    await s.page.locator(".tv-shelf", { hasText: "Recently played" }).waitFor();
    const recent = await s.page.locator(".tv-shelf", { hasText: "Recently played" }).locator(".tv-tile").evaluateAll((t) => t.map((x) => x.getAttribute("aria-label")));
    assert.ok(recent.includes(waiting), `Recently played has ${waiting} while its update waits: ${recent.join(", ")}`);
  } finally {
    await s.close();
  }
});

test("an installed game waiting its turn to update: its Details still offer Play", async () => {
  const s = await tv({
    library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")],
    installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - HOUR }), [TAMPERED]: inst("tampered-port", { version: "0.7.0", lastPlayed: Date.now() - 2 * HOUR }) },
  });
  try {
    await toPage(s, "Downloads");
    await s.page.locator(".tv-dl-row.update-all").waitFor();
    await press(s, "West");
    await s.until(async () => (await requests(s)).length === 1);
    const waiting = (await requests(s))[0] === PORT ? "Tampered Port" : "Test Port";
    await toRow(s, waiting);
    await press(s, "North");
    await s.page.locator(".tv-details").waitFor();
    await s.page.locator(".tv-details-busy", { hasText: "Waiting to download…" }).waitFor();
    assert.ok((await buttons(s)).includes("Play"), `Details of ${waiting}, installed and waiting to update, offer Play: ${(await buttons(s)).join(", ")}`);
  } finally {
    await s.close();
  }
});

test("a failed update can be tried again from TV mode", async () => {
  const s = await tv(outdated());
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await press(s, "West");
    await s.until(async () => (await underWay(s)).includes(PORT));
    await failInstall(s, PORT, "The server said no.");
    await s.page.locator(".tv-notice", { hasText: "Test Port didn't update" }).waitFor();
    await s.page.locator(".tv-tile.focused .tv-badge.error").waitFor();
    // Somewhere it can be updated again: X on the tile, Details' Update, or Downloads' row.
    const tile = await hints(s);
    await details(s);
    const offered = await buttons(s);
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await toPage(s, "Downloads");
    await s.page.locator(".tv-dl-row.failed").waitFor();
    const row = await hints(s);
    assert.ok(/Update|Retry/.test(tile) || offered.some((b) => b.startsWith("Update")) || /Retry|Update/.test(row), `tile: ${tile.replace(/\n+/g, " ")} | Details: ${offered.join(", ")} | Downloads: ${row.replace(/\n+/g, " ")}`);
  } finally {
    await s.close();
  }
});

test("a game with an update that crashed once still has its update offered", async () => {
  const s = await tv(outdated());
  try {
    await s.page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd === "game_log" ? Promise.resolve("") : invoke(cmd, args));
    });
    await s.page.locator(".tv-shelf h3", { hasText: "Updates available" }).waitFor();
    await playFromHome(s);
    await prompt(s).waitFor();
    await press(s, "North");
    await s.until(async () => (await calls(s, "launch")).length === 1);
    await s.emit("app-failed", { id: PORT, folder: "test-port", kind: "crashed", code: null, what: "segmentation fault", line: null });
    await s.page.locator(".tv-notice", { hasText: "Test Port" }).waitFor();
    await pause(300);
    const shelf = await s.page.locator(".tv-shelf h3", { hasText: "Updates available" }).count();
    const tile = await hints(s);
    // The next Play: the update question again, as the update may be the fix.
    await press(s, "South");
    await pause(800);
    const asked = await prompt(s).count();
    assert.ok(shelf === 1 && /Update/.test(tile) && asked === 1, `Updates shelf: ${shelf}, tile hints: ${tile.replace(/\n+/g, " ")}, Play asked: ${asked}`);
  } finally {
    await s.close();
  }
});

test("Details' Options → Change version lists the releases; A installs the one picked, B closes it", async () => {
  const two = (api) =>
    api.setReleases("test-port", [
      { id: "release_1.0.0", version: "1.0.0", releasedAt: Date.UTC(2026, 0, 2), prerelease: false, assets: [asset("Port-linux.zip", "linux")] },
      { id: "release_0.9.0", version: "0.9.0", releasedAt: Date.UTC(2026, 0, 1), prerelease: false, assets: [asset("Port-linux-old.zip", "linux")] },
    ]);
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } }, { prepare: two });
  try {
    await details(s);
    await openOptions(s);
    await toDrawerRow(s, "version");
    await press(s, "South");
    const picker = s.page.locator('.tv-dialog-backdrop[aria-label="Change version"]');
    await picker.waitFor();
    await picker.locator(".tv-version-list li").first().waitFor();
    assert.match(await picker.innerText(), /Installed: v1\.0\.0/);
    const rows = await picker.locator(".tv-version-list li").allInnerTexts();
    assert.equal(rows.length, 2);
    assert.match(rows[0], /v1\.0\.0[\s\S]*Installed/);
    assert.match(await hints(s), /Install this version[\s\S]*Back/);
    await press(s, "East");
    await picker.waitFor({ state: "detached" });
    assert.equal(await s.page.locator(".tv-details").count(), 1, "B closes only the list");
    await openOptions(s);
    await toDrawerRow(s, "version");
    await press(s, "South");
    await picker.waitFor();
    await picker.locator(".tv-version-list li").first().waitFor();
    await press(s, "DPadDown");
    await s.until(async () => /v0\.9\.0/.test(await picker.locator("li.focused").innerText()));
    await press(s, "South");
    await picker.waitFor({ state: "detached" });
    await s.until(async () => (await underWay(s)).includes(PORT));
    assert.equal(await s.app.execute(() => window.__installRequests[0].version), "0.9.0");
    await finish(s, PORT);
    await s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].version)) === "0.9.0");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Options drawer: Pin to Home adds Pinned shelf on Home, Updates policy pins version, and Playlists works end-to-end", async () => {
  const s = await tv({
    library: [item(PORT, "test-port")],
    installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) },
    collections: [{ key: "favs", name: "Favorites", tags: [], consoles: [], apps: [], order: 0 }],
  });
  try {
    await details(s);
    await openOptions(s);
    // Pin to Home
    await toDrawerRow(s, "pin-home");
    await press(s, "South");
    await s.until(async () => (await s.page.locator('.tv-drawer-row[data-row-id="pin-home"]').innerText()).includes("Unpin from Home"));
    // Updates policy: cycle to "Stay on v1.0.0" (pinned)
    await toDrawerRow(s, "updates-policy");
    for (let i = 0; i < 4; i++) {
      const txt = await s.page.locator('.tv-drawer-row[data-row-id="updates-policy"]').innerText();
      if (txt.includes("Stay on")) break;
      await press(s, "DPadRight");
      await pause(120);
    }
    assert.match(await s.page.locator('.tv-drawer-row[data-row-id="updates-policy"]').innerText(), /Stay on v1\.0\.0/);
    // Playlists sub-drawer: add to Favorites
    await toDrawerRow(s, "playlists");
    await press(s, "South");
    await s.page.locator('.tv-drawer-row[data-row-id="pl:favs"]').waitFor();
    await press(s, "South");
    await s.until(async () => (await s.page.locator('.tv-drawer-row[data-row-id="pl:favs"]').innerText()).includes("✓"));
    await press(s, "East"); // close Playlists
    await s.until(async () => (await s.page.locator(".tv-drawer").count()) === 1);
    await press(s, "East"); // close Options
    await s.page.locator(".tv-options-drawer").waitFor({ state: "detached" });
    // Details shows Paused (pinned) fact
    await s.page.locator(".tv-details-facts", { hasText: "Paused (pinned)" }).waitFor();
    await press(s, "East"); // close Details -> back on Home
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    // Home now has the Pinned shelf at the top
    await s.page.locator(".tv-shelf h3", { hasText: "Pinned" }).waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Ways to play on Details: opens the original game's page and switches Details to another port", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await details(s);
    await s.page.locator(".tv-details-identity", { hasText: "Based on Test Port (original)" }).waitFor();
    await s.until(async () => (await buttons(s)).includes("2 ways to play"));
    await toButton(s, "2 ways to play");
    await press(s, "South");
    const ways = s.page.locator(".tv-ways-page");
    await ways.waitFor();
    assert.equal(await ways.locator(".tv-way-row").count(), 2);
    // Focused row starts on Test Port (current); move down to Test Remake and press A
    await press(s, "DPadDown");
    await s.until(async () => (await ways.locator(".tv-way-row.focused").getAttribute("data-slug")) === "test-remake");
    await press(s, "South");
    await ways.waitFor({ state: "detached" });
    // Details switched to Test Remake
    await s.until(async () => (await s.page.locator(".tv-details").getAttribute("aria-label")) === "Test Remake");
    // B pops back to Test Port's Details, then B closes Details
    await press(s, "East");
    await s.until(async () => (await s.page.locator(".tv-details").getAttribute("aria-label")) === "Test Port");
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Saves and Mods buttons on Details open their TV views and close back cleanly", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await details(s);
    await s.until(async () => (await buttons(s)).includes("Saves") && (await buttons(s)).includes("Mods"));
    // Open Saves drawer
    await toButton(s, "Saves");
    await press(s, "South");
    await s.page.locator(".tv-saves").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-saves").waitFor({ state: "detached" });
    // Open Mods overlay
    await toButton(s, "Mods");
    await press(s, "South");
    await s.page.locator(".tv-mods").waitFor();
    // Switch between Browse and Installed tabs with RB/LB
    await press(s, "RightTrigger");
    await s.until(async () => (await s.page.locator(".tv-mods [role=tab][aria-selected=true]").innerText()).includes("Installed"));
    await press(s, "East");
    await s.page.locator(".tv-mods").waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Playlists tab: appears after All when playlists exist, switches playlists with the d-pad, and opens Details", async () => {
  const s = await tv({
    library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")],
    installs: {
      [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }),
      [TAMPERED]: inst("tampered-port", { lastPlayed: Date.now() - 2 * HOUR }),
    },
    collections: [
      { key: "favs", name: "Favorites", tags: [], consoles: [], apps: [PORT], order: 0 },
      { key: "snes-smart", name: "SNES Smart", tags: [], consoles: ["snes"], apps: [], order: 1 },
      { key: "empty-list", name: "Empty List", tags: [], consoles: [], apps: [], order: 2 },
    ],
  });
  try {
    // Playlists tab sits right after All
    await toTab(s, "Playlists");
    await s.page.locator('.tv-playlist-chip.chosen[data-playlist="favs"]').waitFor();
    assert.equal(await focusedTile(s), "Test Port");
    // Up from the grid enters the playlist chips; Right switches to SNES Smart
    await press(s, "DPadUp");
    await s.page.locator('.tv-playlist-chip.focused[data-playlist="favs"]').waitFor();
    await press(s, "DPadRight");
    await s.page.locator('.tv-playlist-chip.focused[data-playlist="snes-smart"]').waitFor();
    // Down enters the grid showing Tampered Port (matched via consoles: ["snes"])
    await press(s, "DPadDown");
    await s.until(async () => (await focusedTile(s)) === "Tampered Port");
    // Y opens Details directly from a playlist
    await details(s);
    assert.equal(await s.page.locator(".tv-details").getAttribute("aria-label"), "Tampered Port");
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    // Right to Empty List shows empty state, and Left switches back to SNES Smart cleanly
    await press(s, "DPadUp");
    await s.page.locator('.tv-playlist-chip.focused[data-playlist="snes-smart"]').waitFor();
    await press(s, "DPadRight");
    await s.page.locator('.tv-playlist-chip.focused[data-playlist="empty-list"]').waitFor();
    await s.page.locator(".tv-empty", { hasText: "This playlist is empty" }).waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("A on a downloading tile goes to Downloads; getting it again doesn't queue it twice", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    await s.until(async () => /Downloads/.test(await hints(s)));
    await press(s, "South");
    await s.until(async () => (await selectedTab(s)).startsWith("Downloads"));
    await s.page.locator(".tv-dl-row.active.focused", { hasText: "Tampered Port" }).waitFor();
    // Details' Get is gone meanwhile; Update all on Home isn't there to queue it again.
    await press(s, "North");
    await s.page.locator(".tv-details").waitFor();
    assert.ok(!(await buttons(s)).includes("Get") && !(await buttons(s)).includes("Install"));
    await press(s, "East");
    await finish(s, TAMPERED);
    await pause(500);
    assert.deepEqual(await requests(s), [TAMPERED]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
