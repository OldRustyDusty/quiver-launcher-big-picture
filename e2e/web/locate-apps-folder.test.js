/**
 * Settings › Apps › App install folders: relocating a moved folder, auto-reconnecting missing apps across all
 * configured folders, inspecting and dismissing missing installs, and manually scanning folders.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const OLD = "/mnt/old/Quiver Launcher/Apps";
const NEW = "/mnt/new/Quiver Launcher/Apps";

after(stop);

async function openAppsSettings(page) {
  await page.locator(".topbar button[aria-label='Settings']").click();
  await page.locator('.settings-nav [data-section="apps"]').click();
  const sideItem = page.locator('.settings-side-item[data-key="Apps/App install folders"]');
  if (await sideItem.isVisible().catch(() => false)) await sideItem.hover();
  await page.locator(".apps-folders").waitFor();
}

test("Locate moved folder… on a missing default folder checks the picked folder, rejects an empty one, and remaps all apps on confirm", async () => {
  const s = await openApp({
    config: { appsDir: OLD },
    state: {
      appsFolderStates: {
        [OLD]: { exists: false, free: null },
        [NEW]: { exists: true, free: 500e9 },
      },
      pickFolder: ["/mnt/wrong", "/mnt/new/Quiver Launcher"],
      foundAppsInFolder: {
        "/mnt/wrong": { folder: "/mnt/wrong", apps: [] },
        // Simulates picking the parent folder and Rust descending into its Apps subfolder.
        "/mnt/new/Quiver Launcher": {
          folder: NEW,
          apps: [
            { id: "entry_test-port", dir: `${NEW}/test-port` },
            { id: "entry_tampered-port", dir: `${NEW}/TamperedV3` },
          ],
        },
      },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
        "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", dir: `${OLD}/TamperedV3`, inApps: true, executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    const row = page.locator(".apps-folder-row").first();
    await row.getByText(/2 apps · Folder not found/).waitFor();

    // First pick: wrong folder with none of the apps → clear error, nothing changed.
    await row.getByRole("button", { name: "Locate moved folder…" }).click();
    await page.getByText(/None of those 2 apps were found in \/mnt\/wrong/).waitFor();

    // Second pick: parent folder containing Apps/ → confirms all 2 apps found in NEW.
    await row.getByRole("button", { name: "Locate moved folder…" }).click();
    const confirm = page.locator(".move-confirm");
    await confirm.getByText(`Found all 2 apps in ${NEW}.`).waitFor();
    await confirm.getByRole("button", { name: "Use this folder" }).click();

    await page.getByText(`Updated 2 apps to ${NEW}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 1);
    assert.match(await page.locator(".apps-folder-row").first().innerText(), /2 apps/);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_test-port"].dir, undefined);
    assert.equal(installs["entry_tampered-port"].dir, `${NEW}/TamperedV3`);
    assert.equal(installs["entry_tampered-port"].inApps, true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Change default… on a missing default folder detects existing apps in the picked folder instead of keeping dead paths", async () => {
  const s = await openApp({
    config: { appsDir: OLD },
    state: {
      appsFolderStates: {
        [OLD]: { exists: false, free: null },
        [NEW]: { exists: true, free: 500e9 },
      },
      pickFolder: NEW,
      foundAppsInFolder: {
        [NEW]: {
          folder: NEW,
          apps: [{ id: "entry_test-port", dir: `${NEW}/test-port` }],
        },
      },
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 }],
      installs: { "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] } },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    await page.locator(".apps-folder-row").first().getByRole("button", { name: "Change default…" }).click();
    const confirm = page.locator(".move-confirm");
    await confirm.getByText(`Found your app in ${NEW}.`).waitFor();
    await confirm.getByRole("button", { name: "Use this folder" }).click();

    await page.getByText(`Updated 1 app to ${NEW}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 1);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_test-port"].dir, undefined);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Locate moved folder… on a missing kept row remaps its apps to a newly picked folder", async () => {
  const MOVED = "/mnt/external/MovedApps";
  const s = await openApp({
    config: { appsDir: NEW },
    state: {
      appsFolderStates: {
        [NEW]: { exists: true, free: 500e9 },
        [OLD]: { exists: false, free: null },
        [MOVED]: { exists: true, free: 500e9 },
      },
      pickFolder: MOVED,
      foundAppsInFolder: {
        [MOVED]: {
          folder: MOVED,
          apps: [
            { id: "entry_test-port", dir: `${MOVED}/test-port` },
            { id: "entry_tampered-port", dir: `${MOVED}/TamperedV3` },
          ],
        },
      },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", dir: `${OLD}/test-port`, inApps: true, executables: [] },
        "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", dir: `${OLD}/TamperedV3`, inApps: true, executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    assert.equal(await page.locator(".apps-folder-row").count(), 2);
    const deadRow = page.locator(".apps-folder-row").nth(1);
    await deadRow.getByText(/Kept here from before\. 2 apps · Folder not found/).waitFor();

    await deadRow.getByRole("button", { name: "Locate moved folder…" }).click();
    const confirm = page.locator(".move-confirm");
    await confirm.getByText(`Found all 2 apps in ${MOVED}.`).waitFor();
    await confirm.getByRole("button", { name: "Use this folder" }).click();

    await page.getByText(`Updated 2 apps to ${MOVED}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 2);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_test-port"].dir, `${MOVED}/test-port`);
    assert.equal(installs["entry_tampered-port"].dir, `${MOVED}/TamperedV3`);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Find in another folder… surfaces missing placed (!inApps) apps moved to an unknown folder even when the old folder still exists", async () => {
  const MOVED = "/mnt/external/Apps";
  const s = await openApp({
    config: { appsDir: NEW },
    state: {
      appsFolderStates: {
        [NEW]: { exists: true, free: 500e9 },
        // Old folder still exists on disk (empty after moving its subfolders by hand).
        [OLD]: { exists: true, free: 500e9 },
        [MOVED]: { exists: true, free: 500e9 },
      },
      missingDirs: [OLD],
      pickFolder: "/mnt/external",
      foundAppsInFolder: {
        "/mnt/external": {
          folder: MOVED,
          apps: [
            { id: "entry_tampered-port", dir: `${MOVED}/TamperedV3` },
            { id: "entry_third-port", dir: `${MOVED}/third-port` },
          ],
        },
      },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_third-port", slug: "third-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
        "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", dir: `${OLD}/TamperedV3`, executables: [] },
        "entry_third-port": { version: "1.0.0", folder: "third-port", dir: `${OLD}/third-port`, executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    assert.equal(await page.locator(".apps-folder-row").count(), 2);
    const missingRow = page.locator(".apps-folder-row").nth(1);
    await missingRow.getByText(/2 apps not found in this folder/).waitFor();
    assert.equal(await missingRow.getByRole("button", { name: "Move into default" }).count(), 0);

    await missingRow.getByRole("button", { name: "Find in another folder…" }).click();
    const confirm = page.locator(".move-confirm");
    await confirm.getByText(`Found all 2 apps in ${MOVED}.`).waitFor();
    await confirm.getByText("Update their locations to this folder? No files will be moved.").waitFor();
    await confirm.getByRole("button", { name: "Use this folder" }).click();

    await page.getByText(`Updated 2 apps to ${MOVED}.`).waitFor();
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_third-port"].dir, `${MOVED}/third-port`);
    assert.equal(installs["entry_tampered-port"].dir, `${MOVED}/TamperedV3`);
    assert.equal(installs["entry_tampered-port"].inApps, true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Missing apps inside a folder with live apps open via the missing-apps drawer and can be found in another folder", async () => {
  const OTHER = "/mnt/other/Apps";
  const s = await openApp({
    config: { appsDir: NEW },
    state: {
      appsFolderStates: {
        [NEW]: { exists: true, free: 500e9 },
        [OTHER]: { exists: true, free: 500e9 },
      },
      missingDirs: [`${NEW}/TamperedV3`],
      pickFolder: OTHER,
      foundAppsInFolder: {
        [OTHER]: {
          folder: OTHER,
          apps: [{ id: "entry_tampered-port", dir: `${OTHER}/TamperedV3` }],
        },
      },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
        "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", dir: `${NEW}/TamperedV3`, inApps: true, executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    const defaultRow = page.locator(".apps-folder-row").first();
    // Folder exists with live apps, so no confusing "Locate folder…" button sits beside Open / Change default….
    assert.equal(await defaultRow.getByRole("button", { name: "Locate moved folder…" }).count(), 0);
    await defaultRow.locator(".apps-folder-missing-toggle").click();
    await defaultRow.locator(".apps-folder-missing-list").waitFor();

    await defaultRow.getByRole("button", { name: "Find in another folder…" }).click();
    const confirm = page.locator(".move-confirm");
    await confirm.getByText(`Found your app in ${OTHER}.`).waitFor();
    await confirm.getByText("Update their locations to this folder? No files will be moved.").waitFor();
    await confirm.getByRole("button", { name: "Use this folder" }).click();

    await page.getByText(`Updated 1 app to ${OTHER}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 2);
    assert.match(await page.locator(".apps-folder-row").first().innerText(), /1 app/);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_test-port"].dir, undefined);
    assert.equal(installs["entry_tampered-port"].dir, `${OTHER}/TamperedV3`);
    assert.equal(installs["entry_tampered-port"].inApps, true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Locate existing install… into the default apps folder counts the app in Settings › Apps", async () => {
  const s = await openApp({
    config: { appsDir: NEW },
    state: {
      appsFolderStates: { [NEW]: { exists: true, free: 500e9 } },
      pickFolder: `${NEW}/TamperedV3`,
      existingInstalls: {
        [`${NEW}/TamperedV3`]: { version: "1.0.0", program: null },
      },
      library: [{ id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 }],
      installs: {},
    },
  });
  const { page } = s;
  try {
    await page.locator('article[data-slug="tampered-port"]').first().click({ button: "right" });
    await page.locator('[role="menu"] [role="menuitem"]', { hasText: "Manage" }).first().click();
    await page.locator('.game-submenu [role="menuitem"]', { hasText: "Locate existing install…" }).click();

    await openAppsSettings(page);
    assert.equal(await page.locator(".apps-folder-row").count(), 1);
    assert.match(await page.locator(".apps-folder-row").first().innerText(), /1 app/);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_tampered-port"].dir, `${NEW}/TamperedV3`);
    assert.equal(installs["entry_tampered-port"].inApps, true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Missing apps sitting in the default folder are automatically reconnected across multiple old folders with zero clicks", async () => {
  const OLD_A = "/mnt/old-a/Apps";
  const OLD_B = "/mnt/old-b/Apps";
  const s = await openApp({
    config: { appsDir: NEW },
    state: {
      appsFolderStates: {
        [NEW]: { exists: true, free: 500e9 },
        [OLD_A]: { exists: true, free: 500e9 },
        [OLD_B]: { exists: false, free: null },
      },
      missingDirs: [OLD_A, OLD_B],
      foundAppsInFolder: {
        [NEW]: {
          folder: NEW,
          apps: [
            { id: "entry_tampered-port", dir: `${NEW}/TamperedV3` },
            { id: "entry_third-port", dir: `${NEW}/third-port` },
          ],
        },
      },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_third-port", slug: "third-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
        "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", dir: `${OLD_A}/TamperedV3`, executables: [] },
        "entry_third-port": { version: "1.0.0", folder: "third-port", dir: `${OLD_B}/third-port`, executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    await page.getByText(`Found 2 moved apps in ${NEW}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 1);
    assert.match(await page.locator(".apps-folder-row").first().innerText(), /3 apps/);
    assert.equal(await page.locator(".apps-folder-missing").count(), 0);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_third-port"].dir, undefined);
    assert.equal(installs["entry_tampered-port"].dir, `${NEW}/TamperedV3`);
    assert.equal(installs["entry_tampered-port"].inApps, true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Cross-folder auto-reconnect moves missing default apps into another listed folder, excludes them from missing, and Dismiss missing clears deleted records", async () => {
  const OTHER = "/mnt/portable-v3/Apps";
  const s = await openApp({
    config: { appsDir: NEW },
    state: {
      appsFolderStates: {
        [NEW]: { exists: true, free: 500e9 },
        [OTHER]: { exists: true, free: 500e9 },
      },
      // entry_tampered-port is missing from NEW (actually lives in OTHER); entry_third-port is deleted from OTHER.
      missingDirs: [`${NEW}/TamperedV3`, `${OTHER}/third-port`],
      foundAppsInFolder: {
        [OTHER]: {
          folder: OTHER,
          apps: [{ id: "entry_tampered-port", dir: `${OTHER}/TamperedV3` }],
        },
      },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_third-port", slug: "third-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
        "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", dir: `${NEW}/TamperedV3`, inApps: true, executables: [] },
        "entry_third-port": { version: "1.0.0", folder: "third-port", dir: `${OTHER}/third-port`, inApps: true, executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    await page.getByText(`Found 1 moved app in ${OTHER}.`).waitFor();

    // Default row is now completely clean (0 missing); OTHER row shows only the truly deleted app (excluding the reconnected one).
    const defaultRow = page.locator(".apps-folder-row").first();
    assert.equal(await defaultRow.locator(".apps-folder-missing").count(), 0);
    const otherRow = page.locator(".apps-folder-row").nth(1);
    await otherRow.getByText("1 app not found in this folder").waitFor();

    // Expand missing list, verify only the deleted app appears, and dismiss it with confirmation.
    await otherRow.locator(".apps-folder-missing-toggle").click();
    const listText = await otherRow.locator(".apps-folder-missing-list").innerText();
    assert.doesNotMatch(listText, /Tampered/i);
    assert.match(listText, /third-port|Third/i);

    await otherRow.getByRole("button", { name: "Dismiss missing (1)" }).click();
    await otherRow.getByText(/Dismiss 1 missing app\?/).waitFor();
    await otherRow.getByRole("button", { name: "Dismiss missing", exact: true }).click();

    await page.getByText("Dismissed 1 missing app. Your library entry and saves were kept.").waitFor();
    assert.equal(await page.locator(".apps-folder-missing").count(), 0);

    // Verify Scan folders reports everything clean and library entry was preserved.
    await page.getByRole("button", { name: "Scan folders" }).click();
    await page.getByText("All 2 apps found.").waitFor();
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_third-port"], undefined);
    assert.equal(installs["entry_tampered-port"].dir, `${OTHER}/TamperedV3`);
    const library = await page.evaluate(() => window.__files.library);
    assert.ok(library.some((i) => i.id === "entry_third-port"), "library entry must stay after Dismiss missing");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Large missing-apps list (40 apps) stays legible, scrolls without squishing rows, spaces toggle bar cleanly, and keeps disambiguated paths readable", async () => {
  const DEFAULT_COPY = "C:\\Users\\Player\\Downloads\\QuiverLauncher-win-Portable - Copy\\Apps";
  const OLD_V3 = "C:\\Users\\Player\\Downloads\\QuiverLauncher-win-Portable\\Apps";
  const extraInstalls = {};
  const extraLibrary = [];
  for (let i = 1; i <= 40; i++) {
    const id = `github:recomp/missing-game-${String(i).padStart(2, "0")}`;
    const folder = `MissingGame${String(i).padStart(2, "0")}-Recompiled`;
    extraLibrary.push({ id, addedAt: Date.now() - 86400_000, custom: { provider: "github", repository: `recomp/missing-game-${String(i).padStart(2, "0")}`, name: `Missing Game ${String(i).padStart(2, "0")} Recompiled` } });
    extraInstalls[id] = { version: "1.0.0", folder, dir: `${OLD_V3}\\${folder}`, inApps: true, executables: [] };
  }
  const s = await openApp({
    config: { appsDir: DEFAULT_COPY },
    state: {
      settings: { theme: "dark" },
      appsFolderStates: {
        [DEFAULT_COPY]: { exists: true, free: 500e9 },
        [OLD_V3]: { exists: true, free: 500e9 },
      },
      missingDirs: Object.values(extraInstalls).map((i) => i.dir),
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
        ...extraLibrary,
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
        "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", dir: `${OLD_V3}\\TamperedV3`, inApps: true, executables: [] },
        ...extraInstalls,
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    const defaultRow = page.locator(".apps-folder-row").first();
    const oldRow = page.locator(".apps-folder-row").nth(1);
    await oldRow.getByText("40 apps not found in this folder").waitFor();

    // Disambiguated tail (`- Copy\Apps`) on Card 1 must remain intact and unclipped.
    const defaultPathTail = await defaultRow.locator(".apps-folder-path > span:last-child").evaluate((el) => ({
      text: el.textContent,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    assert.match(defaultPathTail.text, /Portable - Copy\\Apps$/);
    assert.ok(defaultPathTail.scrollWidth <= defaultPathTail.clientWidth + 1, `default path tail clipped: ${JSON.stringify(defaultPathTail)}`);

    // Expand the 40-app missing drawer and check rendered geometry & legibility.
    await oldRow.locator(".apps-folder-missing-toggle").click();
    await oldRow.locator(".apps-folder-missing-list li").first().waitFor();

    const layout = await oldRow.evaluate((row) => {
      const toggle = row.querySelector(".apps-folder-missing-toggle");
      const label = row.querySelector(".apps-folder-missing-label");
      const hint = row.querySelector(".apps-folder-missing-hint");
      const scroll = row.querySelector(".apps-folder-missing-scroll");
      const items = [...row.querySelectorAll(".apps-folder-missing-list li")];
      const itemMetrics = items.map((li) => {
        const r = li.getBoundingClientRect();
        return {
          text: li.textContent,
          top: r.top,
          bottom: r.bottom,
          left: Math.round(r.left),
          height: r.height,
          clientHeight: li.clientHeight,
          scrollHeight: li.scrollHeight,
        };
      });
      return {
        toggleBg: getComputedStyle(toggle).backgroundColor,
        toggleRect: toggle.getBoundingClientRect().toJSON(),
        labelRect: label.getBoundingClientRect().toJSON(),
        hintRect: hint.getBoundingClientRect().toJSON(),
        scrollClientHeight: scroll.clientHeight,
        scrollScrollHeight: scroll.scrollHeight,
        itemCount: items.length,
        itemMetrics,
      };
    });

    assert.equal(layout.itemCount, 40);
    // Toggle bar must be flush left-and-right (not centered like a regular button).
    assert.ok(layout.hintRect.left > layout.labelRect.right + 40, `toggle label and hint cramped together: label=${JSON.stringify(layout.labelRect)} hint=${JSON.stringify(layout.hintRect)}`);
    // Scroll container must actually scroll cleanly for 40 items instead of squashing rows.
    assert.ok(layout.scrollScrollHeight > layout.scrollClientHeight + 40, `expected scrollable list, got scrollHeight=${layout.scrollScrollHeight} clientHeight=${layout.scrollClientHeight}`);
    for (const m of layout.itemMetrics) {
      assert.ok(m.height >= 17, `list item "${m.text}" squashed vertically: height=${m.height}`);
      assert.ok(m.scrollHeight <= m.clientHeight + 2, `list item "${m.text}" vertically clipped: scrollHeight=${m.scrollHeight} clientHeight=${m.clientHeight}`);
    }
    // Rows in the same column must never overlap vertically.
    const byCol = new Map();
    for (const m of layout.itemMetrics) {
      if (!byCol.has(m.left)) byCol.set(m.left, []);
      byCol.get(m.left).push(m);
    }
    for (const col of byCol.values()) {
      for (let i = 1; i < col.length; i++) {
        assert.ok(col[i].top >= col[i - 1].bottom - 0.5, `items overlap vertically: ${JSON.stringify(col[i - 1])} vs ${JSON.stringify(col[i])}`);
      }
    }

    // Dismissing clears the installed state of all 40 missing apps while keeping them in the library.
    await oldRow.getByRole("button", { name: "Dismiss missing (40)" }).click();
    await oldRow.getByRole("button", { name: "Dismiss missing", exact: true }).click();
    await page.getByText("Dismissed 40 missing apps. Your library entries and saves were kept.").waitFor();
    assert.equal(await oldRow.locator(".apps-folder-missing").count(), 0);
    const { installs, library } = await page.evaluate(() => ({ installs: window.__files.installs, library: window.__files.library }));
    assert.equal(Object.keys(installs).length, 2, "only the 2 live installs remain installed");
    assert.equal(library.length, 42, "all 40 dismissed apps remain in the library");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
