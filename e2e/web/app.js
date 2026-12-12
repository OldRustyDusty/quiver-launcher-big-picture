/**
 * The launcher's web side (apps/launcher) on its own, in Playwright's WebKit (the engine of Linux's and a Steam Deck's
 * WebKitGTK) at the window's size, against the mock catalog, with the Rust side stood in for in the page
 * (stand-in.js). For what happens on the screen: how a controller, the keys and the mouse get around it. Installs,
 * files, updates and the window itself are tauri-driver's (the tests one folder up, against the real app).
 *
 * A controller's presses go straight to the page, as gamepad.rs's events reach it, without a round trip through a
 * WebDriver session and the Rust side, which on a CI runner could take longer than spatial.ts's 300 ms before a held
 * direction repeats. The page's clock is Playwright's, so a test can move it on.
 */
import { webkit } from "playwright";
import { startMockApi } from "../mock-api.js";
import { serveLauncher } from "../serve.js";
import { standInForRust } from "../stand-in.js";

// One server for the launcher's files and one browser, for every app a test file opens.
let shared;
async function start() {
  const server = await serveLauncher();
  const browser = await webkit.launch();
  return { server, browser, url: server.url };
}

/** An app with `state` as its saved files (settings, library, installs…), opened at the window's size. `prepare` sets up the mock catalog first. `ready` is what shows when it has opened. */
export async function openApp({ state = {}, width = 1280, height = 800, maximized = false, config = {}, prepare, ready = ".topbar" } = {}) {
  shared ??= start();
  const { browser, url } = await shared;
  const api = await startMockApi();
  prepare?.(api);
  const context = await browser.newContext({ viewport: { width, height } });
  // A wrong selector fails in good time, rather than after Playwright's usual 30 seconds.
  context.setDefaultTimeout(10000);
  // But a first load can take far longer, each test file's server preparing the launcher's files at once.
  context.setDefaultNavigationTimeout(90000);
  const page = await context.newPage();
  const errors = [];
  // Not the browser's note that it put off a resize to the next frame: harmless, and the launcher's telemetry drops it
  // too (telemetry.ts's NOISE). Discover's shelves draw only once in sight (content-visibility), which can bring it on
  // as the screen is hidden under a page.
  const NOISE = /^ResizeObserver loop (completed with undelivered notifications|limit exceeded)/;
  page.on("pageerror", (e) => NOISE.test(e.message) || errors.push(e.message));
  await page.addInitScript(standInForRust, { api: api.api, state, maximized, config: { convex: api.convex, accountApi: api.account, githubApi: api.github, gitlabApi: api.gitlab, ...config } });
  await page.goto(url);
  await page.locator(ready).first().waitFor();
  /** WebdriverIO's execute, for reach.js: a function and its arguments, run in the page. */
  const execute = (fn, ...args) => page.evaluate(({ fn, args }) => (0, eval)(`(${fn})`)(...args), { fn: fn.toString(), args });
  const emit = (event, payload) => page.evaluate(([event, payload]) => window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event, payload }), [event, payload]);
  return {
    page,
    api,
    errors,
    app: { execute },
    /** Sends an event as the Rust side would (gamepad.rs's "pads", "pad-labels"…). */
    emit,
    /** A controller's button going down or up. */
    pad: (key, down) => emit("pad", { key, down }),
    until: (check, timeout = 10000) => waitUntil(check, timeout),
    async close() {
      await context.close();
      api.close();
    },
  };
}

/** Closes the server and browser, once a test file is done with its apps. */
export async function stop() {
  if (!shared) return;
  const promise = shared;
  shared = undefined;
  const { server, browser } = await promise;
  await browser.close();
  await server.close();
}

async function waitUntil(check, timeout) {
  for (const end = Date.now() + timeout; ; await new Promise((r) => setTimeout(r, 50))) {
    if (await check()) return;
    if (Date.now() > end) throw new Error(`still not so after ${timeout} ms: ${check}`);
  }
}
