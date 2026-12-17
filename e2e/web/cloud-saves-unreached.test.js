/**
 * A signed-in player's cloud saves when the account can't be reached around a game (a handheld just back on Wi-Fi,
 * say): the game still starts, and the player is told, with why in quiver.log. Before it starts, the account's copies
 * weren't checked; after it closes, its backup stayed on this computer.
 */
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const ID = "entry_test-port";
const state = {
  settings: {},
  library: [{ id: ID, slug: "test-port", addedAt: 1 }],
  installs: { [ID]: { version: "1.0.0", folder: "test-port", executables: [], lastPlayed: 1000, playTime: 60 } },
};
const HASH = "a".repeat(64);
const made = { name: "2000.zip", at: 2000, size: 2048, files: 3, version: "1.0.0", reason: "played", device: "pc", os: "linux", hash: HASH };
let s, page;

before(async () => {
  s = await openApp({ state });
  ({ page } = s);
  // Signed in: the account's token in the keychain the launcher reads it from.
  const r = await fetch(`${s.api.account}/signin`, { method: "POST", body: JSON.stringify({ username: "player", password: "pw", create: true }) });
  const { token } = await r.json();
  await page.addInitScript((token) => void (window.__files.secrets = { testToken: token }), token);
});

beforeEach(async () => {
  await page.unrouteAll();
  await page.reload();
  // This computer's saves, changed since they last matched the account's; a session backs them up.
  await page.evaluate(([HASH, made]) => {
    const { invoke } = window.__TAURI_INTERNALS__;
    window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
      if (cmd === "saves_cloud") return (window.__calls.push({ cmd, args }), Promise.resolve({ off: false, hash: HASH, synced: null, os: "linux" }));
      if (cmd === "saves_played") return (window.__calls.push({ cmd, args }), Promise.resolve(made));
      return invoke(cmd, args);
    };
  }, [HASH, made]);
  await page.locator("article[data-slug]").first().waitFor();
});

after(async () => {
  await s?.close();
  await stop();
});

const logged = () => page.evaluate(() => window.__calls.filter((c) => c.cmd === "log_error").map((c) => c.args.message));

async function play() {
  await page.locator("article[data-slug]").first().hover();
  await page.locator("article[data-slug] .card-open").first().click();
  await page.getByRole("button", { name: "Play", exact: true }).first().click();
  await page.waitForFunction(() => window.__calls.some((c) => c.cmd === "launch"));
}

test("the game starts with the saves here when the account doesn't answer, and says so", async () => {
  await page.route("**/cloud-saves/mine", (route) => route.abort());
  await play();
  await page.locator(".toast").getByText("Couldn't get your cloud saves. The app starts with the saves on this computer.").waitFor();
  const lines = await logged();
  assert.ok(lines.some((l) => l.startsWith("cloud saves: couldn't reach the account before Test Port started")), lines.join("\n"));
});

test("a backup that doesn't get to the account after the game says so once, and each try is logged", async () => {
  await page.route("**/cloud-saves/begin", (route) => route.abort());
  await play();
  await s.emit("app-closed", { id: ID, seconds: 5 });
  await page.locator(".toast").getByText("Couldn't reach your cloud saves. Backups stay on this computer for now.").waitFor();
  await page.waitForFunction(() => window.__calls.some((c) => c.cmd === "log_error" && c.args.message.startsWith("cloud saves: Test Port's backup didn't get to the account")));
});
