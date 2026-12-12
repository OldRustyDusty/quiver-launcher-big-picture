/**
 * On Linux, an app installed as Windows' build through Wine: its page says when a release that came since has a Linux
 * build, with Switch to the Linux version and Not now, and so does a strip over the library, which an update taken by
 * itself doesn't pass by. Never to a player who chose Windows' build over a Linux one.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const ID = "entry_test-port";
const when = (y, m) => Date.UTC(y, m, 1);
const release = (version, releasedAt, ...files) => ({
  id: `release_${version}`,
  version,
  releasedAt,
  prerelease: false,
  assets: files.map(([filename, os]) => ({ id: filename, url: `https://example.com/${filename}`, filename, os, architecture: "x64", format: "zip", checksum: `sha256:${"a".repeat(64)}` })),
});
// The mock's verified release is 1.0.0, of January 2026.
const BOTH = release("1.0.0", when(2026, 0), ["Port-1.0.0-Linux.zip", "linux"], ["Port-1.0.0-Windows.zip", "windows"]);
const WINDOWS = release("0.5.0", when(2025, 11), ["Port-0.5.0-Windows.zip", "windows"]);
const BOTH_THEN = release("0.5.0", when(2025, 11), ["Port-0.5.0-Linux.zip", "linux"], ["Port-0.5.0-Windows.zip", "windows"]);
const NOTICE = ".linux-build-prompt";

const open = (releases, install, settings = {}) =>
  openApp({
    state: { settings: { setupDone: true, ...settings }, library: [{ id: ID, slug: "test-port", addedAt: 1 }], installs: { [ID]: { version: "0.5.0", releasedAt: WINDOWS.releasedAt, folder: "test-port", executables: [], wine: true, ...install } } },
    config: { os: "linux", arch: "x64" },
    prepare: (api) => api.setReleases("test-port", releases),
  });
const page = async (s) => {
  await s.page.locator("article[data-slug]").first().hover();
  await s.page.locator("article[data-slug] .card-open").first().click(); // A click on the card opens its page (its info button only shows when a click plays it).
  await s.page.locator(".detail, .app-page").first().waitFor();
};
const looked = (s) => s.until(() => s.api.catalogQueries().some((q) => q.path === "catalog:releases"));

after(stop);

test("a Linux build that came since is offered, and Switch installs it", async () => {
  const s = await open([BOTH, WINDOWS], {});
  try {
    await page(s);
    const notice = s.page.locator(NOTICE);
    await notice.getByText("has a Linux version now. Yours is the Windows version.").waitFor();
    await notice.getByRole("button", { name: "Switch to the Linux version" }).click();
    await s.page.waitForFunction(() => window.__calls.some((c) => c.cmd === "install"));
    assert.equal(await s.page.evaluate(() => window.__calls.find((c) => c.cmd === "install").args.request.filename), "Port-1.0.0-Linux.zip");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Not now stops telling of it", async () => {
  const s = await open([BOTH, WINDOWS], { linuxBuild: false });
  try {
    await page(s);
    await s.page.locator(NOTICE).getByRole("button", { name: "Not now" }).click();
    await s.page.locator(NOTICE).waitFor({ state: "detached" });
    const saved = () => s.page.evaluate(() => window.__calls.findLast((c) => c.cmd === "write_state" && c.args.name === "settings")?.args.value.linuxBuildHidden ?? null);
    await s.until(async () => (await saved())?.includes("entry_test-port"));
    assert.deepEqual(await saved(), [ID]);
  } finally {
    await s.close();
  }
});

test("a player who chose Windows' build over a Linux one is told nothing", async () => {
  // Kept at install: the releases aren't even asked for.
  const chose = await open([BOTH, BOTH_THEN], { linuxBuild: true });
  try {
    await page(chose);
    await chose.page.waitForTimeout(500);
    assert.equal(await chose.page.locator(NOTICE).count(), 0);
  } finally {
    await chose.close();
  }
  // An install from before it was kept: the release installed says.
  const old = await open([BOTH, BOTH_THEN], {});
  try {
    await page(old);
    await looked(old);
    await old.page.waitForTimeout(500);
    assert.equal(await old.page.locator(NOTICE).count(), 0);
  } finally {
    await old.close();
  }
});

// Updated already, by itself or with Update all: on the release with the Linux build, as Windows' build.
const updated = { version: "1.0.0", releasedAt: BOTH.releasedAt, linuxBuild: false };
const STRIP = ".linux-build-strip";

test("the library's strip tells of it after an update took Windows' build, and switches from there", async () => {
  const s = await open([BOTH, WINDOWS], updated);
  try {
    const strip = s.page.locator(STRIP);
    await strip.getByText("Test Port has a Linux version now. Yours is the Windows version.").waitFor();
    await strip.getByRole("button", { name: "Switch to the Linux version" }).click();
    await s.page.waitForFunction(() => window.__calls.some((c) => c.cmd === "install"));
    assert.equal(await s.page.evaluate(() => window.__calls.find((c) => c.cmd === "install").args.request.filename), "Port-1.0.0-Linux.zip");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("several apps are listed to choose from, and Not now puts them all away", async () => {
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }, { id: "entry_app-1", slug: "app-1", addedAt: 2 }],
      installs: {
        [ID]: { folder: "test-port", executables: [], wine: true, ...updated },
        "entry_app-1": { folder: "app-1", executables: [], wine: true, ...updated },
      },
    },
    config: { os: "linux", arch: "x64" },
    prepare: (api) => (api.addApps(1), api.setReleases("test-port", [BOTH, WINDOWS]), api.setReleases("app-1", [BOTH, WINDOWS])),
  });
  try {
    const strip = s.page.locator(STRIP);
    await strip.getByText("2 apps in your library have a Linux version now.").waitFor();
    await strip.getByRole("button", { name: "Review" }).click();
    const dialog = s.page.getByRole("dialog", { name: "Linux versions" });
    // One kept on Windows' build from the list: it goes, and the other is still told of.
    const row = (name) => dialog.locator("li", { hasText: name });
    await row("App 1").getByRole("button", { name: "Keep the Windows version" }).click();
    await row("App 1").waitFor({ state: "detached" });
    await row("Test Port").getByRole("button", { name: "Switch to the Linux version" }).waitFor();
    await dialog.getByRole("button", { name: "Close" }).click();
    await strip.getByText("Test Port has a Linux version now. Yours is the Windows version.").waitFor();
    await strip.getByRole("button", { name: "Not now" }).click();
    await strip.waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
