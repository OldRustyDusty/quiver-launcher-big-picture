//! TV mode: a fullscreen, controller-first mode (the page's src/tv). Its own
//! commands live here; lib.rs registers them. Its settings are the launcher's.
#[cfg(windows)]
pub mod front;
#[cfg(target_os = "linux")]
pub mod pointer;
pub mod programs;
pub mod romneed;

/// How the launcher was started: `--tv-mode` opens straight into TV mode.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchArgs {
    tv_mode: bool,
    /// `QUIVER_TV_DEBUG=1`: an overlay of controller events, for testing controllers.
    debug: bool,
}

#[tauri::command]
pub fn tv_launch_args() -> LaunchArgs {
    LaunchArgs { tv_mode: std::env::args().any(|a| a == "--tv-mode"), debug: std::env::var_os("QUIVER_TV_DEBUG").is_some_and(|v| !v.is_empty() && v != "0") }
}

/// Brings the launcher's window in front and gives it the keyboard: controllers
/// and keys only reach the window in front. Windows lets a window that isn't in
/// front take focus only in some cases, so this can still leave it flashing in
/// the taskbar; it says whether it worked.
/// Async so it runs off the main thread: window calls from a synchronous command can deadlock on Windows.
#[cfg(desktop)]
#[tauri::command]
pub async fn tv_focus(window: tauri::WebviewWindow) -> bool {
    let _ = window.unminimize();
    let _ = window.show();
    // tao tries SetForegroundWindow, then again after a simulated Alt press.
    let _ = window.set_focus();
    // Only Windows needs (and can check) more. On Linux the window can't say whether it's in front: on CEF it hands
    // the X focus to Chromium's own window at once (gamepad.rs), so minimizing and restoring would follow every game.
    if cfg!(not(windows)) || window.is_focused().unwrap_or(false) {
        return true;
    }
    // Last resort: minimizing and restoring brings a window in front.
    let _ = window.minimize();
    tokio::time::sleep(std::time::Duration::from_millis(150)).await;
    let _ = window.unminimize();
    let _ = window.set_focus();
    tokio::time::sleep(std::time::Duration::from_millis(150)).await;
    window.is_focused().unwrap_or(false)
}

#[cfg(mobile)]
#[tauri::command]
pub async fn tv_focus(_window: tauri::WebviewWindow) -> bool {
    true
}

/// TV mode's screen: fullscreen on the monitor named, or the one the window is on
/// when there's none (or it's gone). Resolves to the monitor used.
#[cfg(desktop)]
#[tauri::command]
pub async fn tv_use_monitor(window: tauri::WebviewWindow, name: Option<String>) -> Result<Option<String>, String> {
    // Steam's Game Mode (gamescope) owns the display and must stay fullscreen.
    if crate::in_game_mode() {
        return Ok(window.current_monitor().ok().flatten().and_then(|m| m.name().cloned()));
    }
    let monitors = window.available_monitors().map_err(|e| e.to_string())?;
    let target = name.and_then(|n| monitors.into_iter().find(|m| m.name().is_some_and(|mn| *mn == n)));
    let Some(monitor) = target else {
        return Ok(window.current_monitor().ok().flatten().and_then(|m| m.name().cloned()));
    };
    let current = window.current_monitor().ok().flatten().and_then(|m| m.name().cloned());
    if current.as_deref() == monitor.name().map(String::as_str) {
        return Ok(current);
    }
    // Use crate::fullscreen so Windows keeps the custom-titlebar WM_NCCALCSIZE fix, and always restore fullscreen
    // even if moving the window fails.
    let title_bar = window.is_decorated().unwrap_or(true);
    crate::fullscreen(&window, false, title_bar).map_err(|e| e.to_string())?;
    let moved = window.set_position(*monitor.position()).map_err(|e| e.to_string());
    let restored = crate::fullscreen(&window, true, title_bar).map_err(|e| e.to_string());
    moved?;
    restored?;
    Ok(monitor.name().cloned())
}

#[cfg(mobile)]
#[tauri::command]
pub async fn tv_use_monitor(_window: tauri::WebviewWindow, _name: Option<String>) -> Result<Option<String>, String> {
    Ok(None)
}

/// The monitors there are, by name, for the setting (deduplicated, preserving order).
#[cfg(desktop)]
#[tauri::command]
pub async fn tv_monitors(window: tauri::WebviewWindow) -> Vec<String> {
    let mut seen = Vec::new();
    for m in window.available_monitors().unwrap_or_default() {
        if let Some(name) = m.name().cloned() {
            if !seen.contains(&name) {
                seen.push(name);
            }
        }
    }
    seen
}

#[cfg(mobile)]
#[tauri::command]
pub async fn tv_monitors(_window: tauri::WebviewWindow) -> Vec<String> {
    Vec::new()
}
