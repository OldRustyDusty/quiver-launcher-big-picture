/**
 * Tauri IPC contract parity test.
 *
 * Keeps the three sides of the Tauri command seam locked in sync deterministically:
 *   1. `apps/launcher/src-tauri/src/*.rs` (`#[tauri::command]` + `tauri::generate_handler![...]`)
 *   2. `apps/launcher/src/native.ts` (`invoke(...)` command names AND parameter keys)
 *   3. `e2e/stand-in.js` (mocked command handlers for WebKit E2E)
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(import.meta.dirname, "..", "..", "..");
const rustSrcDir = resolve(repoRoot, "apps/launcher/src-tauri/src");
const libRs = readFileSync(resolve(rustSrcDir, "lib.rs"), "utf8");
const nativePath = resolve(repoRoot, "apps/launcher/src/native.ts");
const nativeTs = readFileSync(nativePath, "utf8");
const standInJs = readFileSync(resolve(repoRoot, "e2e/stand-in.js"), "utf8");

const toCamel = (name: string) => name.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

function splitTopLevel(input: string, sep = ","): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of input) {
    if (ch === "<" || ch === "(" || ch === "[") depth++;
    else if (ch === ">" || ch === ")" || ch === "]") depth--;
    if (ch === sep && depth === 0) {
      out.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) out.push(current);
  return out;
}

function registeredRustCommands(source: string): string[] {
  const match = source.match(/tauri::generate_handler!\[([\s\S]*?)\]/);
  if (!match) throw new Error("Could not find tauri::generate_handler![...] in lib.rs");
  return match[1]
    .replace(/\/\/[^\n]*/g, "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => entry.split("::").at(-1)!);
}

interface RustCommandSpec {
  required: Set<string>;
  all: Set<string>;
  file: string;
}

function parseRustCommandParams(dir: string): Map<string, RustCommandSpec> {
  const specs = new Map<string, RustCommandSpec>();
  const re = /#\[tauri::command(?:\(([^)]*)\))?\][\s\S]*?(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([a-z0-9_]+)\s*(?:<[^>]*>)?\s*\(/g;
  // Subfolders too: TV mode's commands are in src/tv.
  for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".rs"))) {
    const text = readFileSync(resolve(dir, file), "utf8");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const attrs = m[1] ?? "";
      const keepSnake = /rename_all\s*=\s*"snake_case"/.test(attrs);
      const name = m[2];
      let i = m.index + m[0].length;
      let depth = 1;
      for (; i < text.length && depth > 0; i++) {
        if (text[i] === "(") depth++;
        else if (text[i] === ")") depth--;
      }
      const rawParams = text.slice(m.index + m[0].length, i - 1);
      const required = new Set<string>();
      const all = new Set<string>();
      for (const param of splitTopLevel(rawParams)) {
        const cleaned = param.replace(/\/\/[^\n]*/g, "").trim();
        const colon = cleaned.indexOf(":");
        if (!cleaned || colon < 0) continue;
        const rustName = cleaned
          .slice(0, colon)
          .trim()
          .replace(/^mut\s+/, "")
          .replace(/^_/, "");
        const rustType = cleaned.slice(colon + 1).trim();
        // Skip Tauri-injected parameters (not supplied by JS invoke()).
        if (/\b(State|AppHandle|Window|WebviewWindow|Runtime|Channel)\b/.test(rustType)) continue;
        const jsName = keepSnake ? rustName : toCamel(rustName);
        all.add(jsName);
        if (!/^Option\s*</.test(rustType)) required.add(jsName);
      }
      specs.set(name, { required, all, file });
    }
  }
  return specs;
}

interface NativeInvokeCall {
  cmd: string;
  keys: Set<string>;
  dynamicArgs: boolean;
}

function parseNativeInvokes(filePath: string, source: string): NativeInvokeCall[] {
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true);
  const calls: NativeInvokeCall[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "invoke") {
      const first = node.arguments[0];
      if (first && ts.isStringLiteral(first)) {
        const keys = new Set<string>();
        let dynamicArgs = false;
        const second = node.arguments[1];
        if (second && ts.isObjectLiteralExpression(second)) {
          for (const prop of second.properties) {
            if (ts.isShorthandPropertyAssignment(prop)) {
              keys.add(prop.name.text);
            } else if (ts.isPropertyAssignment(prop) && (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name))) {
              keys.add(prop.name.text);
            } else if (ts.isSpreadAssignment(prop)) {
              dynamicArgs = true;
            }
          }
        } else if (second) {
          dynamicArgs = true;
        }
        calls.push({ cmd: first.text, keys, dynamicArgs });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return calls;
}

function standInMockedCommands(source: string): string[] {
  const match = source.match(/\bconst\s+answers\s*=\s*\{([\s\S]*?)\r?\n {2}\};/);
  if (!match) throw new Error("Could not find `const answers = { ... }` in e2e/stand-in.js");
  const found: string[] = [];
  for (const m of match[1].matchAll(/^\s{4}([a-z][a-z0-9_]*)\s*:/gm)) {
    found.push(m[1]);
  }
  return found;
}

describe("Tauri IPC contract parity", () => {
  const rustList = registeredRustCommands(libRs);
  const rustSet = new Set(rustList);
  const rustSpecs = parseRustCommandParams(rustSrcDir);
  const nativeCalls = parseNativeInvokes(nativePath, nativeTs);
  const nativeSet = new Set(nativeCalls.map((c) => c.cmd));
  const standInList = standInMockedCommands(standInJs);

  it("extracts commands from all three IPC files", () => {
    expect(rustSet.size).toBeGreaterThan(100);
    expect(rustSpecs.size).toBeGreaterThanOrEqual(rustSet.size);
    expect(nativeSet.size).toBeGreaterThan(100);
    expect(standInList.length).toBeGreaterThan(30);
  });

  it("has no duplicate command registrations in lib.rs", () => {
    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const cmd of rustList) {
      if (seen.has(cmd)) duplicates.push(cmd);
      seen.add(cmd);
    }
    expect(duplicates).toEqual([]);
  });

  it("ensures every invoke() in native.ts is registered in lib.rs", () => {
    const unregistered = [...nativeSet].filter((cmd) => !rustSet.has(cmd)).sort();
    expect(unregistered).toEqual([]);
  });

  it("ensures every command registered in lib.rs is wired through native.ts", () => {
    const unwired = [...rustSet].filter((cmd) => !nativeSet.has(cmd)).sort();
    expect(unwired).toEqual([]);
  });

  it("ensures every invoke() in native.ts matches its Rust #[tauri::command] parameter keys", () => {
    const mismatches: { cmd: string; file?: string; unknown?: string[]; missing?: string[]; error?: string }[] = [];
    for (const call of nativeCalls) {
      const spec = rustSpecs.get(call.cmd);
      if (!spec) {
        mismatches.push({ cmd: call.cmd, error: "missing #[tauri::command] definition" });
        continue;
      }
      if (call.dynamicArgs) continue;
      const unknown = [...call.keys].filter((k) => !spec.all.has(k)).sort();
      const missing = [...spec.required].filter((k) => !call.keys.has(k)).sort();
      if (unknown.length || missing.length) {
        mismatches.push({
          cmd: call.cmd,
          file: spec.file,
          ...(unknown.length ? { unknown } : {}),
          ...(missing.length ? { missing } : {}),
        });
      }
    }
    expect(mismatches).toEqual([]);
  });

  it("ensures every command mocked in e2e/stand-in.js exists in lib.rs", () => {
    const staleMocks = standInList.filter((cmd) => !rustSet.has(cmd)).sort();
    expect(staleMocks).toEqual([]);
  });
});
