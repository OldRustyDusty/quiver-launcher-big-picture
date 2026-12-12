/**
 * Serves the launcher's web app for E2E tests: from the pre-built `apps/launcher/dist` folder when `QUIVER_E2E_DIST=1`
 * (fast, zero Vite startup/transform overhead across dozens of test processes), or via Vite's dev server locally so
 * single-file runs pick up edits without rebuilding.
 */
import { createServer as createHttpServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const launcher = resolve(import.meta.dirname, "../apps/launcher");
const dist = join(launcher, "dist");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".wasm": "application/wasm",
};

/** Starts a static server for `dist/` (when `QUIVER_E2E_DIST=1`) or a Vite dev server, returning `{ url, close }`. */
export async function serveLauncher() {
  if (process.env.QUIVER_E2E_DIST === "1") {
    const index = join(dist, "index.html");
    if (!existsSync(index)) {
      throw new Error(`QUIVER_E2E_DIST=1 requires a built launcher at ${dist}. Run \`pnpm --filter @quiver/launcher exec vite build\` first.`);
    }
    const server = createHttpServer((req, res) => {
      const clean = decodeURIComponent((req.url ?? "/").split("?")[0]);
      const candidate = resolve(dist, `.${clean}`);
      const inside = candidate === dist || candidate.startsWith(`${dist}/`) || candidate.startsWith(`${dist}\\`);
      const file = inside && existsSync(candidate) && statSync(candidate).isFile() ? candidate : index;
      res.writeHead(200, { "Content-Type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream" });
      res.end(readFileSync(file));
    });
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address();
    return {
      url: `http://127.0.0.1:${port}/`,
      close: () =>
        new Promise((done) => {
          server.closeAllConnections?.();
          server.close(() => done());
        }),
    };
  }
  const { createServer } = await import(pathToFileURL(createRequire(`${launcher}/`).resolve("vite")).href);
  const vite = await createServer({ root: launcher, configFile: `${launcher}/vite.config.ts`, logLevel: "error", server: { port: 0, strictPort: false } });
  await vite.listen();
  return {
    url: vite.resolvedUrls.local[0],
    close: () => vite.close(),
  };
}
