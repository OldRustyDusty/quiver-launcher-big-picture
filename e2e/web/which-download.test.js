/**
 * Which download?: files the site put on no platform (a PS5 or Switch build) aren't files for this computer, so
 * several of them ask as files none of which is marked for it; and Show all files offers the release's others, the
 * ones a maintainer didn't tick too, which ask before they install.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const ID = "entry_test-port";
const files = (...list) =>
  list.map(([filename, os]) => ({ id: filename, url: `https://example.com/${filename}`, filename, os, architecture: "unknown", format: "zip", checksum: `sha256:${"a".repeat(64)}` }));
// As BattleShip-Remix v2.0.1-port.12 reached the launcher: the Windows build missing, the PS5 and Switch ones unplaced.
const RELEASE = {
  id: "release_1.0.0",
  version: "1.0.0",
  releasedAt: Date.UTC(2026, 0, 1),
  prerelease: false,
  assets: files(["Port-ps5.zip", "unknown"], ["Port-switch.zip", "unknown"], ["Port-macos.zip", "macos"], ["Port-android.apk", "android"]),
  // The Windows build, which no maintainer ticked: the site sends it apart, with the checksum it saw unverified.
  otherAssets: files(["Port-windows-x64.zip", "windows"]).map(({ checksum, ...a }) => ({ ...a, unverifiedChecksum: checksum })),
};
// Only the Windows build that wasn't ticked is one Windows can install: Show all files is open from the start.
const ONLY_UNTICKED = { ...RELEASE, assets: files(["Port-android.apk", "android"]) };
// As Darkwatch: Darker Edition v0.8.1 reached the launcher: the Linux build ticked, the Windows one not, its virus
// scan not finished.
const SCAN_PENDING = {
  ...RELEASE,
  assets: files(["Port-linux-x64.tar.gz", "linux"]),
  otherAssets: files(["Port-windows-x64.zip", "windows"]).map(({ checksum, ...a }) => ({
    ...a,
    unverifiedChecksum: checksum,
    scan: { verdict: "pending", url: "https://www.virustotal.com/gui/file/aaaa" },
  })),
};

const open = (path, release = RELEASE, signIn = false) =>
  openApp({
    state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }], installs: {} },
    config: { os: "windows", arch: "x64" },
    prepare: (api) => api.setReleases("test-port", [release]),
  }).then(async (s) => {
    if (signIn) {
      await s.page.locator(".account button").click();
      const dialog = s.page.locator('[role="dialog"]');
      await dialog.locator('form > button[type="button"]').last().click();
      await dialog.locator('input[autocomplete="username"]').fill("files");
      await dialog.locator('input[autocomplete="new-password"]').fill("a password for the test");
      await dialog.locator("button.primary").click();
      await s.page.locator(".account-button").waitFor();
    }
    await s.page.locator("article[data-slug]").first().click({ button: "right" });
    // Its other items are under More (card-menu.tsx).
    await s.page.locator('.game-menu-more[aria-expanded="false"]').first().click();
    await s.page.locator('[role="menu"] [role="menuitem"]').filter({ hasText: "Install" }).first().click();
    await s.page.locator(".choose").waitFor();
    if (path) await s.page.locator(".choose").screenshot({ path });
    return s;
  });
const installedFile = async (s) => {
  await s.page.waitForFunction(() => window.__calls.some((c) => c.cmd === "install"));
  return s.page.evaluate(() => window.__calls.find((c) => c.cmd === "install").args.request.filename);
};

after(stop);

test("files on no platform ask as none marked for this computer, and Show all files offers the others", async () => {
  const s = await open(process.env.SHOT_DIR && `${process.env.SHOT_DIR}/which-download.png`);
  try {
    const dialog = s.page.locator(".choose");
    assert.match(await dialog.innerText(), /None of .* files are marked for your computer/);
    const choices = dialog.locator(".choices button");
    assert.equal(await choices.count(), 2);
    await dialog.getByRole("button", { name: "Show all files" }).click();
    // The Android app isn't one Windows can install; the Windows build no maintainer ticked is there, said so.
    assert.equal(await choices.count(), 4);
    assert.match(await choices.filter({ hasText: "Port-windows-x64.zip" }).innerText(), /Not approved/);
    assert.equal(await dialog.getByText("Port-android.apk").count(), 0);
    if (process.env.SHOT_DIR) await dialog.screenshot({ path: `${process.env.SHOT_DIR}/which-download-all.png` });
    await choices.filter({ hasText: "Port-macos.zip" }).click();
    assert.equal(await installedFile(s), "Port-macos.zip");
  } finally {
    await s.close();
  }
});

test("a file no maintainer ticked asks before it installs, and is offered at once when it's all there is", async () => {
  const s = await open(process.env.SHOT_DIR && `${process.env.SHOT_DIR}/which-download-unticked.png`, ONLY_UNTICKED);
  try {
    const dialog = s.page.locator(".choose");
    assert.equal(await dialog.getByRole("button", { name: "Show all files" }).count(), 0);
    await dialog.locator(".choices button").filter({ hasText: "Port-windows-x64.zip" }).click();
    const prompt = s.page.locator(".unverified-prompt");
    await prompt.waitFor();
    assert.match(await prompt.innerText(), /Install a file Quiver doesn't offer\?/);
    if (process.env.SHOT_DIR) await prompt.screenshot({ path: `${process.env.SHOT_DIR}/which-download-ask.png` });
    await prompt.getByRole("button", { name: "Install anyway" }).click();
    assert.equal(await installedFile(s), "Port-windows-x64.zip");
  } finally {
    await s.close();
  }
});

test("a file Quiver doesn't offer whose virus scan isn't finished says so, and so does the question before it installs", async () => {
  const s = await open(process.env.SHOT_DIR && `${process.env.SHOT_DIR}/which-download-scan-pending.png`, SCAN_PENDING);
  try {
    const dialog = s.page.locator(".choose");
    await dialog.getByRole("button", { name: "Show all files" }).click();
    const file = dialog.locator(".choices button").filter({ hasText: "Port-windows-x64.zip" });
    assert.match(await file.innerText(), /Windows · Virus scan not finished/);
    assert.doesNotMatch(await file.innerText(), /Not approved/);
    if (process.env.SHOT_DIR) await dialog.screenshot({ path: `${process.env.SHOT_DIR}/which-download-scan-pending-all.png` });
    await file.click();
    const prompt = s.page.locator(".unverified-prompt");
    await prompt.waitFor();
    assert.match(await prompt.innerText(), /Quiver doesn't offer Port-windows-x64\.zip for .*, and its virus scan hasn't finished\./);
    assert.match(await prompt.innerText(), /VirusTotal: still scanning its files\./);
    if (process.env.SHOT_DIR) await prompt.screenshot({ path: `${process.env.SHOT_DIR}/which-download-scan-pending-ask.png` });
    await prompt.getByRole("button", { name: "Install anyway" }).click();
    assert.equal(await installedFile(s), "Port-windows-x64.zip");
  } finally {
    await s.close();
  }
});

test("the maintainers can be told, in a click, which file is the build for which system", async () => {
  const s = await open(undefined, RELEASE, true);
  try {
    const dialog = s.page.locator(".choose");
    await dialog.getByRole("button", { name: "Show all files" }).click();
    await dialog.getByRole("button", { name: "Tell the maintainers which file is for which system" }).click();
    // The file no maintainer ticked, for this computer's system, to start with.
    const form = dialog.locator(".suggest-platform");
    assert.equal(await form.locator("select").first().inputValue(), "Port-windows-x64.zip");
    assert.equal(await form.locator("select").last().inputValue(), "windows");
    if (process.env.SHOT_DIR) await dialog.screenshot({ path: `${process.env.SHOT_DIR}/which-download-suggest.png` });
    await form.getByRole("button", { name: "Send" }).click();
    await dialog.getByText("Sent. A maintainer will take a look.").waitFor();
    const [sent] = s.api.corrections;
    assert.equal(sent.topic, "downloads");
    assert.equal(sent.entryId, ID);
    assert.match(sent.body, /^Port-windows-x64\.zip in v1\.0\.0 is the Windows build, but it isn't offered\. Please tick it and set its platform to Windows\./);
    // The picker is still open, to pick from.
    assert.equal(await dialog.count(), 1);
  } finally {
    await s.close();
  }
});

// As Birdman 64 v1.5.1: the same Linux build as an archive and as an AppImage.
const BOTH = (version) => ({
  id: `release_${version}`,
  version,
  releasedAt: version === "1.0.0" ? Date.UTC(2026, 0, 1) : Date.UTC(2025, 11, 1),
  prerelease: false,
  assets: files([`port-${version}-linux-x64.tar.gz`, "linux"], [`Port-${version}-x86_64.AppImage`, "linux"], [`Port-${version}-windows-x64.zip`, "windows"]).map((a) => ({ ...a, architecture: "x64" })),
});
const onLinux = (releases, installs = {}) =>
  openApp({
    state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }], installs },
    config: { os: "linux", arch: "x64" },
    prepare: (api) => api.setReleases("test-port", releases),
  });
const clickMenu = async (s, text) => {
  await s.page.locator("article[data-slug]").first().click({ button: "right" });
  // Its other items are under More (card-menu.tsx).
  await s.page.locator('.game-menu-more[aria-expanded="false"]').first().click();
  await s.page.locator('[role="menu"] [role="menuitem"]').filter({ hasText: text }).first().click();
};

test("a Linux build released as an archive and an AppImage asks which, and installs the one picked", async () => {
  const s = await onLinux([BOTH("1.0.0")]);
  try {
    await clickMenu(s, "Install");
    const dialog = s.page.locator(".choose");
    await dialog.waitFor();
    if (process.env.SHOT_DIR) await dialog.screenshot({ path: `${process.env.SHOT_DIR}/which-download-appimage.png` });
    const choices = dialog.locator(".choices button");
    assert.deepEqual(await choices.allInnerTexts(), ["port-1.0.0-linux-x64.tar.gz", "Port-1.0.0-x86_64.AppImage"]);
    await choices.filter({ hasText: "AppImage" }).click();
    assert.equal(await installedFile(s), "Port-1.0.0-x86_64.AppImage");
  } finally {
    await s.close();
  }
});

test("an update keeps the format installed or picked before, without asking", async () => {
  // The mock's verified release is 1.0.0.
  const was = (more) => ({ [ID]: { version: "0.9.0", releasedAt: BOTH("0.9.0").releasedAt, folder: "test-port", executables: ["port"], ...more } });
  for (const [installs, file] of [
    [was({ format: "appimage" }), "Port-1.0.0-x86_64.AppImage"],
    [was({ pick: ".appimage" }), "Port-1.0.0-x86_64.AppImage"],
    // Installed before Quiver asked: as it was, by the program it starts.
    [was({}), "port-1.0.0-linux-x64.tar.gz"],
    [was({ executables: ["Port-x86_64.AppImage"] }), "Port-1.0.0-x86_64.AppImage"],
  ]) {
    const s = await onLinux([BOTH("1.0.0"), BOTH("0.9.0")], installs);
    try {
      await s.page.locator(".tile-update, .tile-icon-update").first().waitFor({ state: "attached" });
      await clickMenu(s, "Update to v1.0.0");
      assert.equal(await installedFile(s), file);
      assert.equal(await s.page.locator(".choose").count(), 0);
    } finally {
      await s.close();
    }
  }
});

test("the Manage tab changes the format an installed app's updates take", async () => {
  const s = await onLinux([BOTH("1.0.0"), BOTH("0.9.0")], { [ID]: { version: "0.9.0", releasedAt: BOTH("0.9.0").releasedAt, folder: "test-port", executables: ["port"], format: "archive" } });
  try {
    await s.page.locator('article[data-slug="test-port"]').first().hover();
    await s.page.locator('article[data-slug="test-port"] .card-open').first().click();
    await s.page.locator('[aria-label="App sections"] button', { hasText: "Manage" }).click();
    const format = s.page.getByLabel("Download format");
    assert.equal(await format.inputValue(), "archive");
    if (process.env.SHOT_DIR) await format.locator("xpath=..").screenshot({ path: `${process.env.SHOT_DIR}/download-format.png` });
    await format.selectOption("appimage");
    assert.equal(await format.inputValue(), "appimage");
    await s.page.getByRole("button", { name: /Update to v1\.0\.0/ }).first().click();
    assert.equal(await installedFile(s), "Port-1.0.0-x86_64.AppImage");
  } finally {
    await s.close();
  }
});

test("Settings' Download format installs that kind without asking, and Ask each time asks again", async () => {
  const s = await onLinux([BOTH("1.0.0")]);
  try {
    await s.page.locator(".topbar button[aria-label='Settings']").click();
    await s.page.locator('.settings-nav [data-section="apps"]').click();
    const format = s.page.getByLabel("Download format");
    assert.equal(await format.inputValue(), "automatic");
    if (process.env.SHOT_DIR) await format.locator("xpath=..").screenshot({ path: `${process.env.SHOT_DIR}/settings-download-format.png` });
    await format.selectOption("appimage");
    assert.equal(await format.inputValue(), "appimage");
  } finally {
    await s.close();
  }
  for (const [settings, asks] of [[{ preferredInstallFormat: "appimage" }, false], [{ preferFlatpak: true }, true], [{}, true]]) {
    const s = await openApp({
      state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }], settings },
      config: { os: "linux", arch: "x64" },
      prepare: (api) => api.setReleases("test-port", [BOTH("1.0.0")]),
    });
    try {
      await clickMenu(s, "Install");
      if (asks) {
        // No Flatpak in this release: the earlier checkbox prefers nothing here, so the player picks.
        await s.page.locator(".choose").waitFor();
        await s.page.locator(".choose .choices button").filter({ hasText: "AppImage" }).click();
      }
      assert.equal(await installedFile(s), "Port-1.0.0-x86_64.AppImage");
      if (!asks) assert.equal(await s.page.locator(".choose").count(), 0);
    } finally {
      await s.close();
    }
  }
});

test("Versions dialog Choose file… aligns across rows, shows installed file, and opens Which download?", async () => {
  // Like 40 Winks: 1 offered Windows build + 1 unoffered Linux build across two releases.
  const latest = {
    id: "release_1.0.0",
    version: "1.0.0",
    releasedAt: Date.UTC(2026, 0, 2),
    prerelease: false,
    assets: files(["Port-1.0.0-windows.zip", "windows"]),
    otherAssets: files(["Port-1.0.0-linux.tar.gz", "linux"]).map(({ checksum, ...a }) => ({ ...a, unverifiedChecksum: checksum })),
  };
  const older = {
    id: "release_0.9.0",
    version: "0.9.0",
    releasedAt: Date.UTC(2026, 0, 1),
    prerelease: true,
    assets: files(["Port-0.9.0-windows.zip", "windows"]),
    otherAssets: files(["Port-0.9.0-linux.tar.gz", "linux"]).map(({ checksum, ...a }) => ({ ...a, unverifiedChecksum: checksum })),
  };
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: { [ID]: { version: "1.0.0", releasedAt: latest.releasedAt, folder: "test-port", executables: ["port.exe"], filename: "Port-1.0.0-windows.zip" } },
    },
    config: { os: "windows", arch: "x64" },
    prepare: (api) => api.setReleases("test-port", [latest, older]),
  });
  const openChangeVersion = async (s) => {
    await s.page.locator("article[data-slug]").first().click({ button: "right" });
    await s.page.locator('[role="menu"] [role="menuitem"]', { hasText: "Manage" }).first().click();
    await s.page.locator('[role="menu"] [role="menuitem"]', { hasText: "Change version" }).first().click();
  };
  try {
    await openChangeVersion(s);
    const installedRow = s.page.locator(".versions li", { hasText: "1.0.0" });
    const otherRow = s.page.locator(".versions li", { hasText: "0.9.0" });
    await installedRow.waitFor();
    await otherRow.waitFor();
    // Shows which download is currently installed on the installed row.
    assert.match(await installedRow.innerText(), /Installed file:\s*Port-1\.0\.0-windows\.zip/);
    // Choose file… aligns vertically across Installed and Install rows.
    const aBox = await installedRow.locator(".version-files").boundingBox();
    const bBox = await otherRow.locator(".version-files").boundingBox();
    assert.ok(aBox && bBox, "Choose file… buttons should be visible");
    assert.ok(Math.abs(aBox.x - bBox.x) <= 1, `Choose file… misaligned: ${aBox.x} vs ${bBox.x}`);
    // Install button tooltip names the recommended file it will download.
    assert.match(await otherRow.locator("button.version-primary").getAttribute("title"), /Port-0\.9\.0-windows\.zip/);
    if (process.env.SHOT_DIR) {
      await s.page.locator(".versions-window").screenshot({ path: `${process.env.SHOT_DIR}/versions-desktop.png` });
      await otherRow.locator(".pin-button").hover();
      await s.page.waitForTimeout(300);
      await s.page.locator(".versions-window").screenshot({ path: `${process.env.SHOT_DIR}/versions-desktop-pin-hover.png` });
    }
    await installedRow.getByRole("button", { name: "Choose file…" }).click();
    const dialog = s.page.locator(".choose");
    await dialog.waitFor();
    if (process.env.SHOT_DIR) await dialog.screenshot({ path: `${process.env.SHOT_DIR}/which-download-installed.png` });
    // Both the offered Windows build (marked Currently installed) and the unoffered Linux build are visible right away.
    const choices = dialog.locator(".choices button");
    const current = choices.filter({ hasText: "Port-1.0.0-windows.zip" });
    await current.waitFor();
    assert.match(await current.innerText(), /Currently installed/);
    const unoffered = choices.filter({ hasText: "Port-1.0.0-linux.tar.gz" });
    assert.match(await unoffered.innerText(), /Not approved/);
    await unoffered.click();
    const prompt = s.page.locator(".unverified-prompt");
    await prompt.waitFor();
    assert.match(await prompt.innerText(), /Install a file Quiver doesn't offer\?/);
    await prompt.getByRole("button", { name: "Install anyway" }).click();
    assert.equal(await installedFile(s), "Port-1.0.0-linux.tar.gz");
  } finally {
    await s.close();
  }
  // Portrait mobile check (390×844): Manage tab Versions and Versions dialog stack cleanly without horizontal overflow.
  const phone = await openApp({
    width: 390,
    height: 844,
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: { [ID]: { version: "1.0.0", releasedAt: latest.releasedAt, folder: "test-port", executables: ["port.exe"], filename: "Port-1.0.0-windows.zip" } },
    },
    config: { os: "windows", arch: "x64" },
    prepare: (api) => api.setReleases("test-port", [latest, older]),
  });
  try {
    await phone.page.locator('article[data-slug="test-port"] .card-open').first().click();
    await phone.page.locator('[aria-label="App sections"] button', { hasText: "Manage" }).click();
    await phone.page.getByRole("button", { name: "Change version" }).click();
    const list = phone.page.locator(".versions");
    await list.locator("li", { hasText: "1.0.0" }).waitFor();
    await list.locator("li", { hasText: "0.9.0" }).waitFor();
    if (process.env.SHOT_DIR) await list.screenshot({ path: `${process.env.SHOT_DIR}/versions-mobile-portrait.png` });
    const overflow = await list.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    assert.equal(overflow, false, "Versions list should not overflow horizontally on portrait mobile");
    const aBox = await list.locator("li", { hasText: "1.0.0" }).locator(".version-files").boundingBox();
    const bBox = await list.locator("li", { hasText: "0.9.0" }).locator(".version-files").boundingBox();
    assert.ok(aBox && bBox && Math.abs(aBox.x - bBox.x) <= 1, `Choose file… misaligned on portrait mobile: ${aBox?.x} vs ${bBox?.x}`);
  } finally {
    await phone.close();
  }
});

test("Releases tab folds unoffered files, lets you switch files on the installed version, and requires consent for VT-flagged files", async () => {
  const flaggedRelease = {
    id: "release_1.0.0",
    version: "1.0.0",
    releasedAt: Date.UTC(2026, 0, 1),
    prerelease: false,
    assets: files(["Port-1.0.0-windows.zip", "windows"]),
    otherAssets: files(["Port-1.0.0-alt.zip", "windows"]).map(({ checksum, ...a }) => ({
      ...a,
      unverifiedChecksum: checksum,
      scan: { verdict: "flagged", engines: "4 of 64 engines", url: "https://www.virustotal.com/gui/file/bbbb" },
    })),
  };
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: { [ID]: { version: "1.0.0", releasedAt: flaggedRelease.releasedAt, folder: "test-port", executables: ["port.exe"] } },
    },
    config: { os: "windows", arch: "x64" },
    prepare: (api) => api.setReleases("test-port", [flaggedRelease]),
  });
  try {
    await s.page.locator('article[data-slug="test-port"]').first().hover();
    await s.page.locator('article[data-slug="test-port"] .card-open').first().click();
    await s.page.locator('[aria-label="App sections"] button', { hasText: "Releases" }).click();
    const card = s.page.locator("article.release").first();
    await card.waitFor();
    // Unoffered file starts collapsed.
    assert.equal(await card.getByText("Port-1.0.0-alt.zip").count(), 0);
    await card.getByRole("button", { name: /Show 1 file Quiver doesn't offer/ }).click();
    const altBtn = card.locator("button.download.unoffered", { hasText: "Port-1.0.0-alt.zip" });
    await altBtn.waitFor();
    assert.match(await altBtn.innerText(), /Flagged by VirusTotal \(4 of 64 engines\)/);
    assert.match(await altBtn.innerText(), /Switch/);
    await altBtn.click();
    const prompt = s.page.locator(".unverified-prompt");
    await prompt.waitFor();
    assert.match(await prompt.innerText(), /Install a flagged file Quiver doesn't offer\?/);
    const go = prompt.getByRole("button", { name: "Install anyway" });
    assert.equal(await go.isDisabled(), true);
    await prompt.locator('input[type="checkbox"]').check();
    assert.equal(await go.isDisabled(), false);
    await go.click();
    assert.equal(await installedFile(s), "Port-1.0.0-alt.zip");
  } finally {
    await s.close();
  }
});

test("Linux update asks instead of silently switching AppImage to tar.gz, and Auto Update waits (#556)", async () => {
  const onlyTarOffered = {
    id: "release_1.0.0",
    version: "1.0.0",
    releasedAt: Date.UTC(2026, 0, 1),
    prerelease: false,
    assets: files(["port-1.0.0-linux-x64.tar.gz", "linux"]).map((a) => ({ ...a, architecture: "x64" })),
    otherAssets: files(["Port-1.0.0-x86_64.AppImage", "linux"]).map(({ checksum, ...a }) => ({ ...a, architecture: "x64", unverifiedChecksum: checksum })),
  };
  const installs = { [ID]: { version: "0.9.0", releasedAt: BOTH("0.9.0").releasedAt, folder: "test-port", executables: ["Port.AppImage"], format: "appimage" } };
  // Manual update: opens Which download? with the unoffered AppImage expanded and highlighted.
  const manual = await onLinux([onlyTarOffered, BOTH("0.9.0")], installs);
  try {
    await manual.page.locator(".tile-update, .tile-icon-update").first().waitFor({ state: "attached" });
    await clickMenu(manual, "Update to v1.0.0");
    const dialog = manual.page.locator(".choose");
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /doesn't offer an AppImage/);
    const appImage = dialog.locator(".choices button.highlighted", { hasText: "Port-1.0.0-x86_64.AppImage" });
    await appImage.waitFor();
    assert.match(await appImage.innerText(), /Matches installed/);
    await appImage.click();
    const prompt = manual.page.locator(".unverified-prompt");
    await prompt.waitFor();
    await prompt.getByRole("button", { name: "Install anyway" }).click();
    assert.equal(await installedFile(manual), "Port-1.0.0-x86_64.AppImage");
  } finally {
    await manual.close();
  }
  // Auto Update: waits instead of switching to tar.gz.
  const auto = await openApp({
    state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }], installs, settings: { autoUpdates: true } },
    config: { os: "linux", arch: "x64" },
    prepare: (api) => api.setReleases("test-port", [onlyTarOffered, BOTH("0.9.0")]),
  });
  try {
    await auto.page.locator(".tile-update, .tile-icon-update").first().waitFor({ state: "attached" });
    await auto.page.waitForTimeout(400);
    const installCalls = await auto.page.evaluate(() => window.__calls.filter((c) => c.cmd === "install").length);
    assert.equal(installCalls, 0);
    assert.equal(await auto.page.locator(".choose").count(), 0);
  } finally {
    await auto.close();
  }
});

test("Not available for OS offers Choose a file anyway… on the app page", async () => {
  const macUnoffered = {
    id: "release_1.0.0",
    version: "1.0.0",
    releasedAt: Date.UTC(2026, 0, 1),
    prerelease: false,
    assets: files(["Port-1.0.0-windows.zip", "windows"]),
    otherAssets: files(["Port-1.0.0-macos.dmg", "macos"]).map(({ checksum, ...a }) => ({ ...a, unverifiedChecksum: checksum })),
  };
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: {},
      settings: { platforms: ["macos", "windows"] },
    },
    config: { os: "macos", arch: "arm64" },
    prepare: (api) => {
      api.setEntry("test-port", { supportedOS: ["windows"] });
      api.setReleases("test-port", [macUnoffered]);
    },
  });
  try {
    await s.page.locator('article[data-slug="test-port"]').first().hover();
    await s.page.locator('article[data-slug="test-port"] .card-open').first().click();
    await s.page.getByText("Not available for macOS").waitFor();
    await s.page.getByRole("button", { name: "Choose a file anyway…" }).click();
    const dialog = s.page.locator(".choose");
    await dialog.waitFor();
    const dmg = dialog.locator(".choices button", { hasText: "Port-1.0.0-macos.dmg" });
    await dmg.waitFor();
    await dmg.click();
    const prompt = s.page.locator(".unverified-prompt");
    await prompt.waitFor();
    await prompt.getByRole("button", { name: "Install anyway" }).click();
    assert.equal(await installedFile(s), "Port-1.0.0-macos.dmg");
  } finally {
    await s.close();
  }
});

test("VirusTotal-flagged blocked releases still offer Choose file… (aligned, gated by consent, with per-file scan badges)", async () => {
  // Like DKB Recomp v0.6.0: one file flagged by VirusTotal (3/69) blocks the release, while other files are clean or warning.
  const verified = {
    id: "release_0.5.7",
    version: "v0.5.7",
    releasedAt: Date.UTC(2026, 11, 3),
    prerelease: false,
    assets: files(["DKB-Setup-0.5.7-windows.zip", "windows"]),
  };
  const blocked = {
    releaseId: "release_0.6.0",
    version: "v0.6.0",
    releasedAt: Date.UTC(2026, 11, 7),
    prerelease: false,
    state: "blocked",
    reasons: ["Several antivirus engines on VirusTotal flag one of its files. A maintainer checks it before it's verified."],
    scan: { verdict: "flagged", engines: "3 of 69 engines", url: "https://www.virustotal.com/gui/file/dddd" },
    assets: [
      { ...files(["DKB-Setup-0.6.0-windows.zip", "windows"])[0], scan: { verdict: "warning", engines: "1 of 45 engines", url: "https://www.virustotal.com/gui/file/1111" } },
      { ...files(["DKB-Launcher.exe", "windows"])[0], format: "exe", scan: { verdict: "flagged", engines: "3 of 69 engines", url: "https://www.virustotal.com/gui/file/dddd" } },
      { ...files(["DKB-Setup-0.6.0-linux.tar.gz", "linux"])[0], architecture: "x64", scan: { verdict: "clean", url: "https://www.virustotal.com/gui/file/2222" } },
    ],
  };
  const s = await openApp({
    state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }], installs: {} },
    config: { os: "windows", arch: "x64" },
    prepare: (api) => {
      api.setReleases("test-port", [verified]);
      api.setUnverified("test-port", [blocked]);
    },
  });
  try {
    await s.page.locator("article[data-slug]").first().hover();
    await s.page.locator(".tile-get-more").first().click();
    const blockedRow = s.page.locator(".versions li", { hasText: "v0.6.0" });
    const verifiedRow = s.page.locator(".versions li", { hasText: "v0.5.7" });
    await blockedRow.waitFor();
    await verifiedRow.waitFor();
    // Choose file… is available on the blocked row and aligns vertically with non-blocked rows.
    const aBox = await blockedRow.locator(".version-files").boundingBox();
    const bBox = await verifiedRow.locator(".version-files").boundingBox();
    assert.ok(aBox && bBox && Math.abs(aBox.x - bBox.x) <= 1, `Blocked Choose file… misaligned: ${aBox?.x} vs ${bBox?.x}`);
    if (process.env.SHOT_DIR) await s.page.locator(".versions-window").screenshot({ path: `${process.env.SHOT_DIR}/versions-blocked-choose-file.png` });
    await blockedRow.getByRole("button", { name: "Choose file…" }).click();
    const consent = s.page.locator(".blocked-prompt");
    await consent.waitFor();
    const go = consent.getByRole("button", { name: /Choose file from v0\.6\.0/ });
    assert.equal(await go.isDisabled(), true);
    await consent.getByRole("checkbox").check();
    assert.equal(await go.isDisabled(), false);
    await go.click();
    const picker = s.page.locator(".choose");
    await picker.waitFor();
    if (process.env.SHOT_DIR) await picker.screenshot({ path: `${process.env.SHOT_DIR}/which-download-blocked-scans.png` });
    const winZip = picker.locator(".choices button", { hasText: "DKB-Setup-0.6.0-windows.zip" });
    const launcherExe = picker.locator(".choices button", { hasText: "DKB-Launcher.exe" });
    const linuxTar = picker.locator(".choices button", { hasText: "DKB-Setup-0.6.0-linux.tar.gz" });
    assert.match(await winZip.innerText(), /VirusTotal warning \(1 of 45 engines\)/);
    assert.match(await launcherExe.innerText(), /Flagged by VirusTotal \(3 of 69 engines\)/);
    await linuxTar.waitFor();
    await winZip.click();
    assert.equal(await installedFile(s), "DKB-Setup-0.6.0-windows.zip");
  } finally {
    await s.close();
  }
});

test("Cancelling Which download? returns to the Versions popup, blocked releases can be pinned, and installed blocked releases don't nag on the app page", async () => {
  const verified = {
    id: "release_0.5.7",
    version: "v0.5.7",
    releasedAt: Date.UTC(2026, 11, 3),
    prerelease: false,
    assets: files(["DKB-Setup-0.5.7-windows.zip", "windows"]),
  };
  const blocked = {
    releaseId: "release_0.6.0",
    version: "v0.6.0",
    releasedAt: Date.UTC(2026, 11, 7),
    prerelease: false,
    state: "blocked",
    reasons: ["Several antivirus engines on VirusTotal flag one of its files. A maintainer checks it before it's verified."],
    scan: { verdict: "flagged", engines: "3 of 69 engines", url: "https://www.virustotal.com/gui/file/dddd" },
    assets: [
      { ...files(["DKB-Setup-0.6.0-windows.zip", "windows"])[0], scan: { verdict: "warning", engines: "1 of 45 engines", url: "https://www.virustotal.com/gui/file/1111" } },
      { ...files(["DKB-Launcher.exe", "windows"])[0], format: "exe", scan: { verdict: "flagged", engines: "3 of 69 engines", url: "https://www.virustotal.com/gui/file/dddd" } },
    ],
  };
  // 1. Open Versions from the app hero's Install arrow, open Which download?, hit Cancel -> returns to Versions; then pin the blocked release.
  const s = await openApp({
    state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }], installs: {} },
    config: { os: "windows", arch: "x64" },
    prepare: (api) => {
      api.setReleases("test-port", [verified]);
      api.setUnverified("test-port", [blocked]);
    },
  });
  try {
    await s.page.locator('article[data-slug="test-port"]').first().hover();
    await s.page.locator('article[data-slug="test-port"] .card-open').first().click();
    await s.page.locator(".app-actions .get-more").click();
    const versionsWin = s.page.locator(".versions-window");
    const v57 = versionsWin.locator(".versions li", { hasText: "v0.5.7" });
    await v57.waitFor();
    await v57.getByRole("button", { name: "Choose file…" }).click();
    const picker = s.page.locator(".choose:not(.versions-window)");
    await picker.waitFor();
    await picker.getByRole("button", { name: "Cancel" }).click();
    // Versions dialog is back immediately after cancelling Which download?.
    await versionsWin.waitFor();
    const v60 = versionsWin.locator(".versions li", { hasText: "v0.6.0" });
    await v60.waitFor();
    // Blocked release has a Pin button; pinning asks consent with the pin notice and installs+pins v0.6.0.
    await v60.locator(".pin-button").click();
    const consent = s.page.locator(".blocked-prompt");
    await consent.waitFor();
    assert.match(await consent.innerText(), /stays on this version until you unpin it/);
    await consent.getByRole("checkbox").check();
    await consent.getByRole("button", { name: /Install v0\.6\.0 anyway/ }).click();
    assert.equal(await installedFile(s), "DKB-Setup-0.6.0-windows.zip");
    // Finish the mocked install so we can verify the post-install app page state.
    await s.page.evaluate((id) => window.__installs.get(id).resolve({ dir: "/home/player/Games/Quiver/test-port", version: "v0.6.0", installer: null, program: null, location: null, restart: false }), ID);
    // Once installed and pinned: Play has no red blocked shield and no blocked banner under Play.
    await s.page.locator(".app-actions button.primary", { hasText: "Play" }).waitFor();
    assert.equal(await s.page.locator(".blocked-mark").count(), 0);
    assert.equal(await s.page.locator(".release-pinned-line.blocked").count(), 0);
    assert.equal(await s.page.locator(".pin-mark").count(), 1);
    assert.equal(await s.page.locator(".versions-window").count(), 0);
  } finally {
    await s.close();
  }
});
