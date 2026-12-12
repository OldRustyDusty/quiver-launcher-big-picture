/**
 * Deterministic guardrail self-eval for quiver-launcher.
 * Temporarily injects one realistic agent mistake at a time (restoring the
 * exact original file bytes in a `finally` block) and asserts that ESLint,
 * IPC parity checks, and CSS perf checks catch every single fault.
 *
 * Run on demand: `node scripts/eval-guardrails.mjs`
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");

function runPnpm(args, cwd = ROOT) {
  return spawnSync(process.platform === "win32" ? "pnpm.cmd" : "pnpm", args, {
    cwd,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
}

const SCENARIOS = [
  {
    name: "Direct @tauri-apps/api/core invoke() outside native.ts is blocked by ESLint",
    file: "apps/launcher/src/sort.ts",
    mutate: (orig) =>
      `import { invoke } from "@tauri-apps/api/core";\nexport const _badProbe = () => invoke("log_error", { message: "x" });\n${orig}`,
    check: ["exec", "eslint", "apps/launcher/src/sort.ts"],
    expectMatch: /no-restricted-imports/,
  },
  {
    name: "Unwrapped #[tauri::command] in lib.rs is caught by ipc-contract.test.ts",
    file: "apps/launcher/src-tauri/src/lib.rs",
    cwd: "apps/launcher",
    mutate: (orig) =>
      orig.replace(/log_error,(\r?\n)/, "log_error,$1            eval_unwrapped_command,$1"),
    check: ["exec", "vitest", "run", "src/ipc-contract.test.ts"],
    expectMatch: /eval_unwrapped_command/,
  },
  {
    name: "Broad universal selector under [data-navigating] is caught by css-performance.test.ts",
    file: "apps/launcher/src/app.css",
    cwd: "apps/launcher",
    mutate: (orig) => `${orig}\nhtml[data-navigating] * { opacity: 0.99; }\n`,
    check: ["exec", "vitest", "run", "src/css-performance.test.ts"],
    expectMatch: /data-navigating/,
  },
];

let passed = 0;
for (const scenario of SCENARIOS) {
  const target = path.join(ROOT, scenario.file);
  const original = fs.readFileSync(target, "utf8");
  try {
    const mutated = scenario.mutate(original);
    if (mutated === original) {
      throw new Error(`Scenario mutation produced no change in ${scenario.file}`);
    }
    fs.writeFileSync(target, mutated, "utf8");
    const res = runPnpm(scenario.check, scenario.cwd ? path.join(ROOT, scenario.cwd) : ROOT);
    const combined = `${res.stdout ?? ""}\n${res.stderr ?? ""}`;
    const caught = res.status !== 0 && scenario.expectMatch.test(combined);
    if (caught) {
      passed++;
      console.log(`PASS: ${scenario.name}`);
    } else {
      console.error(`FAIL: ${scenario.name} (exit=${res.status})\n${combined.slice(0, 600)}`);
    }
  } finally {
    fs.writeFileSync(target, original, "utf8");
  }
}

console.log(`\nGuardrail eval summary: ${passed}/${SCENARIOS.length} faults caught.`);
if (passed !== SCENARIOS.length) process.exit(1);
