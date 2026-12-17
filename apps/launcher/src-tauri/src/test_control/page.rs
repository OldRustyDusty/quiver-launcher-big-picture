//! Bridge between the localhost MCP server and the live Tauri WebviewWindow,
//! plus native PNG screenshot capture (including full-page scroll stitching).

use crate::AppRuntime;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Listener, Manager, WebviewWindow};
use tokio::sync::oneshot;

const BRIDGE_TIMEOUT: Duration = Duration::from_secs(20);
#[cfg(target_os = "windows")]
const SCREENSHOT_TIMEOUT: Duration = Duration::from_secs(15);

pub struct Bridge {
    next_id: AtomicU64,
    pending: Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>,
}

impl Bridge {
    pub fn new() -> Arc<Self> {
        Arc::new(Self { next_id: AtomicU64::new(1), pending: Mutex::new(HashMap::new()) })
    }

    /// Listens for `quiver-tc-reply` events emitted by `bridge.js` and resolves the matching oneshot.
    pub fn attach(self: &Arc<Self>, app: &AppHandle<AppRuntime>) {
        let this = Arc::clone(self);
        app.listen("quiver-tc-reply", move |event| {
            let Ok(reply) = serde_json::from_str::<BridgeReply>(event.payload()) else {
                return;
            };
            let tx = this.pending.lock().ok().and_then(|mut map| map.remove(&reply.id));
            if let Some(tx) = tx {
                let res = if reply.ok { Ok(reply.value.unwrap_or(Value::Null)) } else { Err(reply.error.unwrap_or_else(|| "Bridge error".to_string())) };
                let _ = tx.send(res);
            }
        });
    }

    pub async fn call(&self, app: &AppHandle<AppRuntime>, action: &str, args: Value) -> Result<Value, String> {
        let window = main_window(app)?;
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = oneshot::channel();
        {
            let mut map = self.pending.lock().map_err(|_| "Bridge mutex poisoned".to_string())?;
            map.insert(id, tx);
        }
        let action_json = serde_json::to_string(action).map_err(|e| e.to_string())?;
        let args_json = serde_json::to_string(&args).map_err(|e| e.to_string())?;
        let script = format!(
            "if (window.__quiverTestControl) {{ window.__quiverTestControl.call({id}, {action_json}, {args_json}); }} else {{ window.__TAURI_INTERNALS__?.invoke('plugin:event|emit', {{ event: 'quiver-tc-reply', payload: {{ id: {id}, ok: false, error: 'Test control bridge not initialized yet' }} }}); }}"
        );
        if let Err(e) = window.eval(&script) {
            if let Ok(mut map) = self.pending.lock() {
                map.remove(&id);
            }
            return Err(format!("Failed to evaluate in webview: {e}"));
        }
        match tokio::time::timeout(BRIDGE_TIMEOUT, rx).await {
            Ok(Ok(res)) => res,
            Ok(Err(_)) => Err("Bridge reply channel closed".to_string()),
            Err(_) => {
                if let Ok(mut map) = self.pending.lock() {
                    map.remove(&id);
                }
                Err(format!("Timed out waiting for webview action `{action}`"))
            }
        }
    }
}

#[derive(Deserialize)]
struct BridgeReply {
    id: u64,
    ok: bool,
    value: Option<Value>,
    error: Option<String>,
}

pub fn main_window(app: &AppHandle<AppRuntime>) -> Result<WebviewWindow<AppRuntime>, String> {
    app.get_webview_window("main").ok_or_else(|| "Main window is not open".to_string())
}

pub struct ScreenshotResult {
    pub path: PathBuf,
    pub png: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

/// Captures a PNG of the live native launcher window (viewport or full-page stitched scroll).
pub async fn take_screenshot(app: &AppHandle<AppRuntime>, bridge: &Bridge, out_path: PathBuf, full_page: bool) -> Result<ScreenshotResult, String> {
    if let Some(parent) = out_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Failed to create screenshot directory: {e}"))?;
    }
    let window = main_window(app)?;
    let png = if full_page { capture_full_page(app, bridge, &window).await? } else { capture_viewport(&window).await? };
    let (width, height) = image::load_from_memory_with_format(&png, image::ImageFormat::Png).map(|img| (img.width(), img.height())).unwrap_or((0, 0));
    std::fs::write(&out_path, &png).map_err(|e| format!("Failed to write screenshot: {e}"))?;
    Ok(ScreenshotResult { path: out_path, png, width, height })
}

async fn capture_full_page(app: &AppHandle<AppRuntime>, bridge: &Bridge, window: &WebviewWindow<AppRuntime>) -> Result<Vec<u8>, String> {
    let info = bridge.call(app, "scroll_info", json!({})).await?;
    let has_main = info["hasMain"].as_bool().unwrap_or(false);
    let orig_top = info["scrollTop"].as_f64().unwrap_or(0.0);
    let scroll_h = info["scrollHeight"].as_f64().unwrap_or(0.0);
    let client_h = info["clientHeight"].as_f64().unwrap_or(0.0);
    let top_offset = info["topOffset"].as_f64().unwrap_or(0.0);

    if !has_main || scroll_h <= client_h + 2.0 || client_h <= 1.0 {
        return capture_viewport(window).await;
    }

    // Cap stitched height at 8000 CSS px so huge lists stay fast and bounded.
    let capped_scroll_h = scroll_h.min(8000.0);
    let mut frames: Vec<(f64, image::RgbaImage)> = Vec::new();
    let mut y = 0.0;
    let max_y = (capped_scroll_h - client_h).max(0.0);

    loop {
        let actual = bridge.call(app, "scroll_to", json!({ "y": y })).await?;
        let actual_y = actual["scrollTop"].as_f64().unwrap_or(y);
        tokio::time::sleep(Duration::from_millis(120)).await;
        let bytes = capture_viewport(window).await?;
        let img = image::load_from_memory_with_format(&bytes, image::ImageFormat::Png).map_err(|e| format!("Failed to decode captured frame: {e}"))?.to_rgba8();
        frames.push((actual_y, img));
        if y >= max_y - 1.0 || frames.len() >= 12 {
            break;
        }
        y = (y + client_h).min(max_y);
    }

    let _ = bridge.call(app, "scroll_to", json!({ "y": orig_top })).await;

    let Some((_, first)) = frames.first() else {
        return Err("No frames captured".to_string());
    };
    let vw_css = info["viewportHeight"].as_f64().unwrap_or(client_h + top_offset).max(1.0);
    let scale = first.height() as f64 / vw_css;
    let header_px = ((top_offset * scale).round() as u32).min(first.height());
    let total_h = ((top_offset + capped_scroll_h) * scale).round().max(first.height() as f64) as u32;
    let mut canvas = image::RgbaImage::new(first.width(), total_h);

    // Copy frame 0 in full (includes the topbar + first viewport).
    image::imageops::overlay(&mut canvas, first, 0, 0);

    // Overlay each subsequent frame's scrollable body region at its scrolled offset.
    for (scroll_y, frame) in frames.iter().skip(1) {
        let dest_y = ((top_offset + *scroll_y) * scale).round() as u32;
        let body_h = frame.height().saturating_sub(header_px);
        if body_h == 0 || dest_y >= total_h {
            continue;
        }
        let copy_h = body_h.min(total_h - dest_y);
        let sub = image::imageops::crop_imm(frame, 0, header_px, frame.width(), copy_h).to_image();
        image::imageops::overlay(&mut canvas, &sub, 0, i64::from(dest_y));
    }

    let mut out = std::io::Cursor::new(Vec::new());
    image::DynamicImage::ImageRgba8(canvas).write_to(&mut out, image::ImageFormat::Png).map_err(|e| format!("Failed to encode stitched PNG: {e}"))?;
    Ok(out.into_inner())
}

#[cfg(windows)]
async fn capture_viewport(window: &WebviewWindow<AppRuntime>) -> Result<Vec<u8>, String> {
    use webview2_com::CapturePreviewCompletedHandler;
    use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG;
    use windows::core::HSTRING;
    use windows::Win32::System::Com::{STGM_CREATE, STGM_SHARE_DENY_NONE, STGM_WRITE};
    use windows::Win32::UI::Shell::SHCreateStreamOnFileEx;

    let temp_path = std::env::temp_dir().join(format!(
        "quiver-tc-{}-{}.png",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)
    ));
    let (tx, rx) = oneshot::channel::<Result<(), String>>();
    let tx_slot = Arc::new(Mutex::new(Some(tx)));
    let path_for_wv = temp_path.clone();

    window
        .with_webview(move |webview| {
            let result: Result<(), String> = (|| unsafe {
                let core = webview.controller().CoreWebView2().map_err(|e| format!("CoreWebView2 unavailable: {e}"))?;
                let hpath = HSTRING::from(path_for_wv.as_os_str());
                let stream = SHCreateStreamOnFileEx(&hpath, STGM_CREATE.0 | STGM_WRITE.0 | STGM_SHARE_DENY_NONE.0, 0, true, None)
                    .map_err(|e| format!("SHCreateStreamOnFileEx failed: {e}"))?;
                let tx_done = Arc::clone(&tx_slot);
                // Hold the stream inside the completion closure so it flushes and closes right before signaling.
                let stream_hold = Mutex::new(Some(stream.clone()));
                let handler = CapturePreviewCompletedHandler::create(Box::new(move |hr| {
                    if let Ok(mut guard) = stream_hold.lock() {
                        drop(guard.take());
                    }
                    if let Ok(mut slot) = tx_done.lock() {
                        if let Some(tx) = slot.take() {
                            let res = hr.map_err(|e| format!("CapturePreview failed: {e}"));
                            let _ = tx.send(res);
                        }
                    }
                    Ok(())
                }));
                core.CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, &stream, &handler).map_err(|e| format!("CapturePreview call failed: {e}"))
            })();
            if let Err(err) = result {
                if let Ok(mut slot) = tx_slot.lock() {
                    if let Some(tx) = slot.take() {
                        let _ = tx.send(Err(err));
                    }
                }
            }
        })
        .map_err(|e| format!("with_webview failed: {e}"))?;

    let captured = tokio::time::timeout(SCREENSHOT_TIMEOUT, rx)
        .await
        .map_err(|_| "Timed out waiting for WebView2 CapturePreview".to_string())?
        .map_err(|_| "CapturePreview channel closed".to_string())?;
    captured?;

    let bytes = std::fs::read(&temp_path).map_err(|e| format!("Failed to read captured PNG: {e}"))?;
    let _ = std::fs::remove_file(&temp_path);
    Ok(bytes)
}

#[cfg(target_os = "macos")]
async fn capture_viewport(_window: &WebviewWindow<AppRuntime>) -> Result<Vec<u8>, String> {
    let temp_path = std::env::temp_dir().join(format!("quiver-tc-{}.png", std::process::id()));
    let arg = temp_path.to_string_lossy().into_owned();
    let status = tokio::task::spawn_blocking(move || std::process::Command::new("screencapture").args(["-x", &arg]).status())
        .await
        .map_err(|e| format!("screencapture join failed: {e}"))?
        .map_err(|e| format!("screencapture failed: {e}"))?;
    if !status.success() {
        return Err("screencapture exited non-zero (check Screen Recording permission)".to_string());
    }
    let bytes = std::fs::read(&temp_path).map_err(|e| format!("Failed to read screenshot: {e}"))?;
    let _ = std::fs::remove_file(&temp_path);
    Ok(bytes)
}

#[cfg(target_os = "linux")]
async fn capture_viewport(_window: &WebviewWindow<AppRuntime>) -> Result<Vec<u8>, String> {
    Err("Native viewport screenshot is currently implemented for Windows (WebView2 CapturePreview) and macOS; on Linux use e2e visual capture or grim/import."
        .to_string())
}

pub fn default_screenshot_path(data_dir: &Path) -> PathBuf {
    let ts = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    data_dir.join("test-control-shots").join(format!("shot-{ts}.png"))
}
