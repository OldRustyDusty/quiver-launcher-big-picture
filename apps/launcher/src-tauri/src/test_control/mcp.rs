//! JSON-RPC 2.0 / MCP tool router for Quiver Launcher's opt-in local test control server.

use super::http::HttpResponse;
use super::page::{self, Bridge};
use crate::{AppRuntime, Data};
use base64::Engine;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, LogicalSize, Manager};

const PROTOCOL_VERSION: &str = "2024-11-05";

pub struct McpContext {
    pub app: AppHandle<AppRuntime>,
    pub bridge: Arc<Bridge>,
    pub data_dir: PathBuf,
    pub log_path: PathBuf,
}

#[derive(serde::Serialize, Clone)]
struct PadEvent<'a> {
    key: &'a str,
    down: bool,
}

pub async fn handle_rpc(ctx: Arc<McpContext>, body: Vec<u8>) -> HttpResponse {
    let Ok(req) = serde_json::from_slice::<Value>(&body) else {
        return HttpResponse::json(200, "OK", &rpc_error(Value::Null, -32700, "Parse error: invalid JSON"));
    };

    let id = req.get("id").cloned();
    let Some(method) = req.get("method").and_then(Value::as_str) else {
        return HttpResponse::json(200, "OK", &rpc_error(id.unwrap_or(Value::Null), -32600, "Invalid Request: missing method"));
    };
    let params = req.get("params").cloned().unwrap_or_else(|| json!({}));

    // Notifications carry no `id` and expect HTTP 202 Accepted with no body.
    if id.is_none() || method.starts_with("notifications/") {
        return HttpResponse::empty(202, "Accepted");
    }
    let id = id.unwrap_or(Value::Null);

    let result = match method {
        "initialize" => Ok(json!({
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": { "tools": {} },
            "serverInfo": {
                "name": "quiver-launcher",
                "version": ctx.app.package_info().version.to_string(),
            }
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tool_definitions() })),
        "tools/call" => call_tool(&ctx, &params).await,
        other => Err((-32601, format!("Method not found: {other}"))),
    };

    match result {
        Ok(res) => HttpResponse::json(200, "OK", &json!({ "jsonrpc": "2.0", "id": id, "result": res })),
        Err((code, msg)) => HttpResponse::json(200, "OK", &rpc_error(id, code, &msg)),
    }
}

fn rpc_error(id: Value, code: i32, message: &str) -> Value {
    json!({
        "jsonrpc": "2.0",
        "id": id,
        "error": { "code": code, "message": message }
    })
}

fn tool_ok(value: Value) -> Result<Value, (i32, String)> {
    let text = serde_json::to_string_pretty(&value).unwrap_or_else(|_| value.to_string());
    Ok(json!({
        "content": [{ "type": "text", "text": text }],
        "isError": false
    }))
}

fn tool_err(msg: impl Into<String>) -> Result<Value, (i32, String)> {
    Ok(json!({
        "content": [{ "type": "text", "text": msg.into() }],
        "isError": true
    }))
}

async fn call_tool(ctx: &McpContext, params: &Value) -> Result<Value, (i32, String)> {
    let Some(name) = params.get("name").and_then(Value::as_str) else {
        return Err((-32602, "Missing tool name".to_string()));
    };
    let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));

    match name {
        "launcher_status" => tool_launcher_status(ctx).await,
        "ui_snapshot" => match ctx.bridge.call(&ctx.app, "snapshot", args).await {
            Ok(v) => tool_ok(v),
            Err(e) => tool_err(e),
        },
        "ui_click" => match ctx.bridge.call(&ctx.app, "click", args).await {
            Ok(v) => tool_ok(v),
            Err(e) => tool_err(e),
        },
        "ui_type" => match ctx.bridge.call(&ctx.app, "type", args).await {
            Ok(v) => tool_ok(v),
            Err(e) => tool_err(e),
        },
        "ui_key" => match ctx.bridge.call(&ctx.app, "key", args).await {
            Ok(v) => tool_ok(v),
            Err(e) => tool_err(e),
        },
        "ui_navigate" => match ctx.bridge.call(&ctx.app, "navigate", args).await {
            Ok(v) => tool_ok(v),
            Err(e) => tool_err(e),
        },
        "ui_wait_for" => match ctx.bridge.call(&ctx.app, "wait_for", args).await {
            Ok(v) => tool_ok(v),
            Err(e) => tool_err(e),
        },
        "controller_press" => tool_controller_press(ctx, &args).await,
        "ui_eval" => match ctx.bridge.call(&ctx.app, "eval", args).await {
            Ok(v) => tool_ok(v),
            Err(e) => tool_err(e),
        },
        "read_logs" => tool_read_logs(ctx, &args).await,
        "screenshot" => tool_screenshot(ctx, &args).await,
        "launcher_window" => tool_launcher_window(ctx, &args),
        other => Err((-32602, format!("Unknown tool: {other}"))),
    }
}

async fn tool_launcher_status(ctx: &McpContext) -> Result<Value, (i32, String)> {
    let win_info = match page::main_window(&ctx.app) {
        Ok(w) => {
            let size = w.inner_size().ok().map(|s| json!({ "width": s.width, "height": s.height }));
            let scale = w.scale_factor().ok();
            let pos = w.outer_position().ok().map(|p| json!({ "x": p.x, "y": p.y }));
            json!({
                "open": true,
                "visible": w.is_visible().unwrap_or(false),
                "focused": w.is_focused().unwrap_or(false),
                "maximized": w.is_maximized().unwrap_or(false),
                "fullscreen": w.is_fullscreen().unwrap_or(false),
                "innerSize": size,
                "scaleFactor": scale,
                "position": pos,
            })
        }
        Err(_) => json!({ "open": false }),
    };

    let (library_count, installed_count) = read_library_counts(&ctx.data_dir);
    let apps_dir = ctx.app.try_state::<Data>().and_then(|d| d.1.lock().ok().map(|p| p.display().to_string()));

    let page_summary = ctx.bridge.call(&ctx.app, "snapshot", json!({ "includeTopbar": false })).await.ok().map(|s| {
        json!({
            "scope": s["scope"],
            "theme": s["theme"],
            "tv": s["tv"],
            "activeTab": s["activeTab"],
            "viewport": s["viewport"],
            "scroll": s["scroll"],
            "alerts": s["alerts"],
        })
    });

    tool_ok(json!({
        "version": ctx.app.package_info().version.to_string(),
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "dataDir": ctx.data_dir.display().to_string(),
        "appsDir": apps_dir,
        "libraryCount": library_count,
        "installedCount": installed_count,
        "window": win_info,
        "ui": page_summary,
    }))
}

fn read_library_counts(dir: &Path) -> (usize, usize) {
    let lib = std::fs::read(dir.join("library.json"))
        .ok()
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .and_then(|v| v.as_array().map(Vec::len))
        .unwrap_or(0);
    let inst = std::fs::read(dir.join("installs.json"))
        .ok()
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .and_then(|v| v.as_object().map(serde_json::Map::len))
        .unwrap_or(0);
    (lib, inst)
}

async fn tool_controller_press(ctx: &McpContext, args: &Value) -> Result<Value, (i32, String)> {
    let Some(key) = args.get("key").and_then(Value::as_str) else {
        return tool_err("Missing required string parameter `key` (e.g. DPadDown, South, East, LeftTrigger, RightTrigger).");
    };
    let hold_ms = args.get("holdMs").and_then(Value::as_u64).unwrap_or(40).min(2000);
    ctx.app.emit("pad", PadEvent { key, down: true }).map_err(|e| (-32603, e.to_string()))?;
    tokio::time::sleep(std::time::Duration::from_millis(hold_ms)).await;
    ctx.app.emit("pad", PadEvent { key, down: false }).map_err(|e| (-32603, e.to_string()))?;
    tool_ok(json!({ "pressed": key, "holdMs": hold_ms }))
}

async fn tool_read_logs(ctx: &McpContext, args: &Value) -> Result<Value, (i32, String)> {
    let limit = args.get("limit").and_then(Value::as_u64).unwrap_or(80).min(200) as usize;
    let console = ctx.bridge.call(&ctx.app, "logs", json!({ "limit": limit })).await.unwrap_or_else(|e| json!({ "error": e }));
    let file_lines: Vec<String> = std::fs::read_to_string(&ctx.log_path)
        .map(|s| {
            let lines: Vec<&str> = s.lines().collect();
            let start = lines.len().saturating_sub(limit);
            lines[start..].iter().map(|l| (*l).to_string()).collect()
        })
        .unwrap_or_default();
    tool_ok(json!({
        "console": console,
        "quiverLogTail": file_lines,
    }))
}

async fn tool_screenshot(ctx: &McpContext, args: &Value) -> Result<Value, (i32, String)> {
    let full_page = args.get("fullPage").and_then(Value::as_bool).unwrap_or(false);
    let inline = args.get("inline").and_then(Value::as_bool).unwrap_or(false);
    let out_path = args.get("path").and_then(Value::as_str).map(PathBuf::from).unwrap_or_else(|| page::default_screenshot_path(&ctx.data_dir));

    let shot = match page::take_screenshot(&ctx.app, &ctx.bridge, out_path, full_page).await {
        Ok(s) => s,
        Err(e) => return tool_err(e),
    };

    let meta = json!({
        "path": shot.path.display().to_string(),
        "width": shot.width,
        "height": shot.height,
        "fullPage": full_page,
        "bytes": shot.png.len(),
    });
    let mut content = vec![json!({
        "type": "text",
        "text": serde_json::to_string_pretty(&meta).unwrap_or_else(|_| meta.to_string()),
    })];
    if inline {
        content.push(json!({
            "type": "image",
            "data": base64::engine::general_purpose::STANDARD.encode(&shot.png),
            "mimeType": "image/png",
        }));
    }
    Ok(json!({ "content": content, "isError": false }))
}

fn tool_launcher_window(ctx: &McpContext, args: &Value) -> Result<Value, (i32, String)> {
    let win = match page::main_window(&ctx.app) {
        Ok(w) => w,
        Err(e) => return tool_err(e),
    };
    let mut applied = Vec::new();
    if args.get("unmaximize").and_then(Value::as_bool) == Some(true) {
        let _ = win.unmaximize();
        applied.push("unmaximize");
    }
    if let (Some(w), Some(h)) = (args.get("width").and_then(Value::as_f64), args.get("height").and_then(Value::as_f64)) {
        if (320.0..=3840.0).contains(&w) && (320.0..=2400.0).contains(&h) {
            let _ = win.unmaximize();
            if let Err(e) = win.set_size(LogicalSize::new(w, h)) {
                return tool_err(format!("Failed to resize window: {e}"));
            }
            applied.push("resize");
        } else {
            return tool_err("width must be 320..3840 and height must be 320..2400");
        }
    }
    if args.get("maximize").and_then(Value::as_bool) == Some(true) {
        let _ = win.maximize();
        applied.push("maximize");
    }
    if args.get("minimize").and_then(Value::as_bool) == Some(true) {
        let _ = win.minimize();
        applied.push("minimize");
    }
    if args.get("show").and_then(Value::as_bool) == Some(true) {
        let _ = win.unminimize();
        let _ = win.show();
        applied.push("show");
    }
    if args.get("focus").and_then(Value::as_bool) == Some(true) {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        applied.push("focus");
    }
    tool_ok(json!({ "applied": applied }))
}

pub fn tool_definitions() -> Value {
    json!([
        {
            "name": "launcher_status",
            "description": "Report Quiver Launcher version, OS, window geometry/state, library/install counts, active view, theme, and viewport scroll metrics.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false }
        },
        {
            "name": "ui_snapshot",
            "description": "Inspect what is currently visible on screen (topmost dialog or active page): headings, alerts, active tab, viewport/overflow metrics, and interactive controls with short `ref` IDs (e1, e2, ...) usable by ui_click/ui_type.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "includeTopbar": { "type": "boolean", "description": "Include topbar buttons (default true)." }
                },
                "additionalProperties": false
            }
        },
        {
            "name": "ui_click",
            "description": "Click an interactive control by `ref` (from ui_snapshot), CSS `selector`, or visible `text`.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "ref": { "type": "string" },
                    "selector": { "type": "string" },
                    "text": { "type": "string" },
                    "exact": { "type": "boolean" },
                    "rightClick": { "type": "boolean" },
                    "doubleClick": { "type": "boolean" }
                },
                "additionalProperties": false
            }
        },
        {
            "name": "ui_type",
            "description": "Focus an input or textarea by `ref`, `selector`, or `text`, set its value (triggering React input/change events), and optionally press Enter.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "ref": { "type": "string" },
                    "selector": { "type": "string" },
                    "text": { "type": "string" },
                    "append": { "type": "boolean" },
                    "enter": { "type": "boolean" }
                },
                "required": ["text"],
                "additionalProperties": false
            }
        },
        {
            "name": "ui_key",
            "description": "Dispatch a keyboard key press (e.g. Escape, Enter, ArrowDown, Tab) to the focused element.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "key": { "type": "string" },
                    "ctrl": { "type": "boolean" },
                    "alt": { "type": "boolean" },
                    "shift": { "type": "boolean" },
                    "meta": { "type": "boolean" }
                },
                "required": ["key"],
                "additionalProperties": false
            }
        },
        {
            "name": "ui_navigate",
            "description": "Navigate directly to a top-level view (library, discover, community, downloads, settings, back), open a visible app card by `slug`, click a `tab` by name, and/or switch preview `theme` (dark/light).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "view": { "type": "string" },
                    "slug": { "type": "string" },
                    "tab": { "type": "string" },
                    "theme": { "type": "string", "enum": ["dark", "light"] }
                },
                "additionalProperties": false
            }
        },
        {
            "name": "ui_wait_for",
            "description": "Wait for a CSS `selector` or visible `text` to reach `state` (visible, hidden, attached).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "selector": { "type": "string" },
                    "text": { "type": "string" },
                    "state": { "type": "string", "enum": ["visible", "hidden", "attached"] },
                    "timeoutMs": { "type": "integer", "minimum": 100, "maximum": 15000 }
                },
                "additionalProperties": false
            }
        },
        {
            "name": "controller_press",
            "description": "Emit a real gamepad button press/release event (`pad`) using Quiver's gilrs names (DPadUp, DPadDown, DPadLeft, DPadRight, South, East, West, North, LeftTrigger/RightTrigger for LB/RB, LeftTrigger2/RightTrigger2 for LT/RT). Call `launcher_window({ focus: true })` first if the window is unfocused.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "key": { "type": "string" },
                    "holdMs": { "type": "integer", "minimum": 10, "maximum": 2000 }
                },
                "required": ["key"],
                "additionalProperties": false
            }
        },
        {
            "name": "ui_eval",
            "description": "Evaluate a JavaScript expression or async function body inside the live webview and return its JSON result (useful for layout, contrast, overflow, or bounding-box audits).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "expression": { "type": "string" }
                },
                "required": ["expression"],
                "additionalProperties": false
            }
        },
        {
            "name": "read_logs",
            "description": "Read captured frontend console errors/warnings/unhandled rejections and the tail of quiver.log.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "limit": { "type": "integer", "minimum": 1, "maximum": 200 }
                },
                "additionalProperties": false
            }
        },
        {
            "name": "screenshot",
            "description": "Capture a PNG screenshot of the live native Quiver Launcher window (viewport or stitched full-page scroll) and save it to disk.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "Optional output PNG path; defaults to <dataDir>/test-control-shots/shot-<ts>.png." },
                    "fullPage": { "type": "boolean", "description": "Scroll `.shell > main` and stitch the full scrollable page (default false)." },
                    "inline": { "type": "boolean", "description": "Also return the PNG base64 as an MCP image content block (default false)." }
                },
                "additionalProperties": false
            }
        },
        {
            "name": "launcher_window",
            "description": "Resize (in logical pixels, e.g. 1920x1080, 1280x800, 390x844), focus, show, maximize, unmaximize, or minimize the native launcher window.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "width": { "type": "number" },
                    "height": { "type": "number" },
                    "show": { "type": "boolean" },
                    "focus": { "type": "boolean" },
                    "maximize": { "type": "boolean" },
                    "unmaximize": { "type": "boolean" },
                    "minimize": { "type": "boolean" }
                },
                "additionalProperties": false
            }
        }
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tool_definitions_expose_all_expected_tools() {
        let defs = tool_definitions();
        let names: Vec<&str> = defs.as_array().unwrap().iter().filter_map(|t| t.get("name").and_then(Value::as_str)).collect();
        for expected in [
            "launcher_status",
            "ui_snapshot",
            "ui_click",
            "ui_type",
            "ui_key",
            "ui_navigate",
            "ui_wait_for",
            "controller_press",
            "ui_eval",
            "read_logs",
            "screenshot",
            "launcher_window",
        ] {
            assert!(names.contains(&expected), "missing MCP tool `{expected}`");
        }
    }
}
