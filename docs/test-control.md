# Test Control (Local MCP Server)

Quiver Launcher includes an opt-in, localhost-only **Model Context Protocol (MCP)** server (`apps/launcher/src-tauri/src/test_control/`) so AI agents and automated checks can drive the **live native desktop app**, inspect layout and console logs, test controller navigation, and capture crisp screenshots (including stitched full-page screenshots) across Dark mode, Light mode, TV mode, and arbitrary window sizes.

It is **completely disabled by default** (zero listening ports, zero injected scripts).

## Starting Quiver with test control enabled

Set `QUIVER_TEST_CONTROL_TOKEN` (at least 16 characters) before starting Quiver:

```pwsh
# Windows (PowerShell)
$env:QUIVER_TEST_CONTROL_TOKEN = "quiver-dev-token-change-me"
pnpm dev
```

```sh
# Linux / macOS
QUIVER_TEST_CONTROL_TOKEN="quiver-dev-token-change-me" pnpm dev
```

Optional: set `QUIVER_TEST_CONTROL_PORT` (`1024`–`65535`; defaults to `47812`).

When enabled, `quiver.log` in the data folder records:

```text
Test control: on, MCP at http://127.0.0.1:47812/mcp
```

Both environment variables are stripped from Quiver's process environment immediately at startup so launched games, installers, and helper processes never inherit them.

## Connecting an AI agent

Point any HTTP MCP client at `http://127.0.0.1:47812/mcp` with header `Authorization: Bearer <token>`.

Example (Claude Code):

```sh
claude mcp add --transport http quiver-launcher http://127.0.0.1:47812/mcp \
  --header "Authorization: Bearer quiver-dev-token-change-me"
```

Or test directly with `curl`:

```sh
curl -sS -X POST http://127.0.0.1:47812/mcp \
  -H "Authorization: Bearer quiver-dev-token-change-me" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Available MCP tools

| Tool | Purpose |
| --- | --- |
| `launcher_status` | Version, OS, arch, window geometry/state, library/install counts, active page, active tab, theme, and viewport scroll/overflow metrics. |
| `ui_snapshot` | Structured summary of the topmost dialog or active screen: headings, alerts, active tab, and every visible interactive control with short `ref` IDs (`e1`, `e2`, …) and bounding boxes. |
| `ui_click` | Click a control by `ref`, CSS `selector`, or visible `text` (supports `exact`, `rightClick`, `doubleClick`). |
| `ui_type` | Focus an input/textarea and set its value with React-compatible `input`/`change` events (optional `append`, `enter`). |
| `ui_key` | Dispatch keyboard events (`Escape`, `Enter`, `ArrowDown`, `Tab`, etc., with optional modifiers). |
| `ui_navigate` | Switch top-level views (`library`, `discover`, `community`, `downloads`, `settings`, `back`), open an app card by `slug`, click a `tab` by name, or preview `theme` (`dark` / `light`). |
| `ui_wait_for` | Wait for a CSS `selector` or visible `text` to become `visible`, `hidden`, or `attached`. |
| `controller_press` | Emit real Tauri `"pad"` events using Quiver's gilrs button names (`DPadUp`, `DPadDown`, `DPadLeft`, `DPadRight`, `South`, `East`, `West`, `North`, `LeftTrigger`/`RightTrigger` for LB/RB, `LeftTrigger2`/`RightTrigger2` for LT/RT). Call `launcher_window({ focus: true })` first when the window is unfocused. |
| `ui_eval` | Evaluate JavaScript in the live webview and return JSON (ideal for computed-style contrast, overflow, or bounding-box overlap assertions). |
| `read_logs` | Read captured browser `console.error`, `console.warn`, `window.error`, and `unhandledrejection` entries since boot, plus the tail of `quiver.log`. |
| `screenshot` | Capture a PNG of the live native window (using WebView2 `CapturePreview` on Windows, even when behind other windows). Supports `fullPage: true` to scroll `.shell > main` and stitch the entire page, `path`, and `inline: true`. |
| `launcher_window` | Resize the native window in logical pixels (e.g. `1920×1080`, `1440×900`, `1280×800`, `390×844`), show, focus, maximize, unmaximize, or minimize. |

## Recommended visual review loop for UI work

1. Start Quiver with `QUIVER_TEST_CONTROL_TOKEN` (and `QUIVER_DATA` pointing at a test folder if you don't want to touch your personal library).
2. Navigate to the changed screen (`ui_navigate`), inspect `ui_snapshot`, and check `scroll.overflowX === 0`.
3. Capture screenshots in **Dark mode**, **Light mode**, **narrow width**, and **TV mode** (`screenshot` with `fullPage: true`).
4. Visually inspect every captured PNG and check `read_logs` for zero console errors.

## Security invariants

- **Off by default**: requires an explicit `QUIVER_TEST_CONTROL_TOKEN` of at least 16 characters.
- **Localhost only**: binds strictly to `127.0.0.1`.
- **No browser access**: rejects any HTTP request carrying an `Origin` header (`403 Forbidden`), even with a valid token.
- **Constant-time bearer auth**: every request requires `Authorization: Bearer <token>` (`401 Unauthorized` otherwise).
- **Never inherited by games**: both env vars are stripped at startup before any child process can be spawned.
- **Never log the token**: `quiver.log` only prints the bind URL.
