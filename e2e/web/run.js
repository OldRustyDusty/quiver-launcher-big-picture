/**
 * Runs `e2e/web/*.test.js`, optionally sharded (`--shard=1/8` or `SHARD=1/8`) so CI can split the suite across
 * parallel runners. Uses Longest-Processing-Time-first (LPT) bin-packing so heavy controller-exploration files are
 * spread evenly across shards instead of stacking on one runner. When `QUIVER_E2E_DIST=1` isn't set, warms Vite's
 * dependency cache first as before.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";

// Approximate relative runtimes (seconds under CI load) for the heaviest controller-walk suites,
// whose duration depends on `reach.explore()` page walks rather than file size alone.
// Unlisted files fall back to a weight derived from file size so new tests still balance automatically.
const KNOWN_WEIGHTS = {
  "catalog-page.test.js": 187,
  "settings.test.js": 176,
  "browse.test.js": 174,
  "app-page.test.js": 147,
  "dialogs.test.js": 143,
  "library.test.js": 130,
  "library-menus.test.js": 108,
  "input.test.js": 68,
  "discussions.test.js": 67,
  "which-download.test.js": 46,
  "browse-hide.test.js": 41,
  "custom-art.test.js": 39,
  "tv-mode.test.js": 36,
  "console-folders.test.js": 32,
  "browse-scroll.test.js": 26,
  "card-click.test.js": 25,
  "tv-size.test.js": 25,
  "add-files.test.js": 24,
  "library-select.test.js": 24,
  "own-launcher.test.js": 20,
};

function fileWeight(file) {
  const name = basename(file);
  if (Object.hasOwn(KNOWN_WEIGHTS, name)) return KNOWN_WEIGHTS[name];
  // Rough fallback: ~2.5s per KB, minimum 4s for browser context setup.
  return Math.max(4, Math.round((statSync(file).size / 1024) * 2.5));
}

/** Deterministic LPT bin-packing across `total` shards; every file lands in exactly one shard, heaviest first. */
function selectShard(allFiles, index, total) {
  const ranked = allFiles
    .map((file) => ({ file, weight: fileWeight(file) }))
    .sort((a, b) => b.weight - a.weight || a.file.localeCompare(b.file));
  const buckets = Array.from({ length: total }, () => ({ load: 0, files: [] }));
  for (const item of ranked) {
    let lightest = buckets[0];
    for (let i = 1; i < buckets.length; i++) {
      if (buckets[i].load < lightest.load) lightest = buckets[i];
    }
    lightest.files.push(item.file);
    lightest.load += item.weight;
  }
  return buckets[index - 1];
}

const dir = import.meta.dirname;
const all = readdirSync(dir)
  .filter((name) => name.endsWith(".test.js"))
  .sort()
  .map((name) => join(dir, name));

const arg = process.argv.find((a) => a.startsWith("--shard="))?.slice("--shard=".length) ?? process.env.SHARD;
let files;
if (arg) {
  const [index, total] = arg.split("/").map(Number);
  if (!Number.isInteger(index) || !Number.isInteger(total) || index < 1 || index > total) {
    console.error(`Invalid shard "${arg}" (expected i/n with 1 <= i <= n)`);
    process.exit(2);
  }
  const bucket = selectShard(all, index, total);
  files = bucket.files;
  console.log(`Running web E2E shard ${index}/${total} (${files.length} of ${all.length} files, est. weight ${bucket.load})`);
} else {
  // Start the heaviest files first so the 4 workers don't stall on a single straggler at the end.
  files = [...all].sort((a, b) => fileWeight(b) - fileWeight(a) || a.localeCompare(b));
}

if (process.env.QUIVER_E2E_DIST !== "1") {
  const warm = spawnSync(process.execPath, [join(dir, "warm.js")], { stdio: "inherit" });
  if (warm.status !== 0) process.exit(warm.status ?? 1);
}

const run = spawnSync(process.execPath, ["--test", "--test-force-exit", "--test-concurrency=4", ...files], { stdio: "inherit" });
process.exit(run.status ?? 1);
