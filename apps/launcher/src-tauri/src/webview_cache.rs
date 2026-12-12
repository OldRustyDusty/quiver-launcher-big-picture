//! Keeps WebView2's User Data Folder (`EBWebView`) bounded on Windows, keeps
//! portable / `QUIVER_DATA` installs from writing to `%LOCALAPPDATA%`, and lets
//! Settings show and clear WebView2's disk cache without signing the player out.
#![cfg_attr(not(windows), allow(dead_code))]

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

/// Default Chromium HTTP disk cache cap (100 MiB): keeps the library's covers
/// warm via LRU while dropping old browsing artwork, README pictures and video
/// segments.
pub const DEFAULT_DISK_CACHE_MB: u64 = 100;
/// Lowest allowed cache cap (25 MiB): avoids Chromium's `--disk-cache-size=0`
/// uncapped fallback and keeps active library covers from thrashing.
pub const MIN_DISK_CACHE_MB: u64 = 25;
/// Highest allowed cache cap (1000 MiB).
pub const MAX_DISK_CACHE_MB: u64 = 1000;
/// Bounds for Chromium's media cache cap (5–20 MiB), scaled from the HTTP cap.
const MIN_MEDIA_CACHE_BYTES: u64 = 5 * 1024 * 1024;
const MAX_MEDIA_CACHE_BYTES: u64 = 20 * 1024 * 1024;
/// Startup safety-net ceiling on `Default/Code Cache` (50 MiB).
pub const CODE_CACHE_CEILING: u64 = 50 * 1024 * 1024;
/// Stale crash dumps older than a week are removed before WebView2 starts.
const CRASH_MAX_AGE: Duration = Duration::from_secs(7 * 24 * 60 * 60);

const MIB: u64 = 1024 * 1024;
const VERSION_MARKER: &str = ".quiver-version";

/// Clamps a configured cache limit (in MiB) to `[MIN_DISK_CACHE_MB, MAX_DISK_CACHE_MB]`,
/// defaulting to `DEFAULT_DISK_CACHE_MB`.
pub fn clamped_limit_mb(configured: Option<u64>) -> u64 {
    configured.unwrap_or(DEFAULT_DISK_CACHE_MB).clamp(MIN_DISK_CACHE_MB, MAX_DISK_CACHE_MB)
}

/// HTTP disk cache cap in bytes for `limit_mb`.
pub fn disk_cache_bytes(limit_mb: u64) -> u64 {
    clamped_limit_mb(Some(limit_mb)) * MIB
}

/// Media cache cap in bytes, scaled down for smaller HTTP caps (5–20 MiB).
pub fn media_cache_bytes(limit_mb: u64) -> u64 {
    (disk_cache_bytes(limit_mb) / 4).clamp(MIN_MEDIA_CACHE_BYTES, MAX_MEDIA_CACHE_BYTES)
}

/// Startup safety-net ceiling on `Default/Cache` (1.5× the configured cap):
/// rescues profiles that grew before a cap was set or after the user lowers it.
pub fn startup_cache_ceiling(limit_mb: u64) -> u64 {
    let bytes = disk_cache_bytes(limit_mb);
    bytes + bytes / 2
}

/// Managed state holding the resolved `EBWebView` folder path (Windows only)
/// and whether the folder is pinned to an isolated portable / `QUIVER_DATA` copy.
pub struct WebviewDir {
    pub path: Option<PathBuf>,
    pub isolated: bool,
}

/// Size readout for Settings.
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub dir: String,
    pub total_bytes: u64,
    pub cache_bytes: u64,
    pub files: usize,
    pub isolated: bool,
}

/// Reads extra WebView2 browser flags from the user's environment, if set.
/// Checks Microsoft's `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` first, then the
/// common alias `WEBVIEW2_ADDITIONAL_BROWSER_ARGS`.
pub fn env_browser_args() -> Option<String> {
    env_browser_args_from(|name| std::env::var(name).ok())
}

fn env_browser_args_from(get: impl Fn(&str) -> Option<String>) -> Option<String> {
    ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "WEBVIEW2_ADDITIONAL_BROWSER_ARGS"]
        .into_iter()
        .find_map(|name| get(name).map(|v| v.trim().to_string()).filter(|v| !v.is_empty()))
}

/// Command-line flags passed to WebView2 on Windows.
///
/// Preserves wry's default flags (`--disable-features=...` and
/// `--autoplay-policy=no-user-gesture-required` so background music works),
/// adds disk/media cache limits and `--disable-component-update` to stop Edge
/// from downloading background CRX components into `EBWebView`, appends
/// `--disable-gpu` when hardware acceleration is disabled, and merges any
/// extra flags from `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` /
/// `WEBVIEW2_ADDITIONAL_BROWSER_ARGS` (which WebView2 would otherwise ignore
/// once `additional_browser_args` is set programmatically).
pub fn browser_args(debug_port: Option<&str>, limit_mb: u64, disable_gpu: bool, extra_args: Option<&str>) -> String {
    let disk = disk_cache_bytes(limit_mb);
    let media = media_cache_bytes(limit_mb);
    let mut args = format!(
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
         --autoplay-policy=no-user-gesture-required \
         --disk-cache-size={disk} \
         --media-cache-size={media} \
         --disable-component-update"
    );
    let extra = extra_args.map(str::trim).filter(|s| !s.is_empty());
    let extra_disables_gpu = extra.is_some_and(|e| e.split_whitespace().any(|tok| tok == "--disable-gpu"));
    if disable_gpu && !extra_disables_gpu {
        args.push_str(" --disable-gpu");
    }
    if let Some(port) = debug_port.map(str::trim).filter(|p| !p.is_empty()) {
        args.push_str(&format!(" --remote-debugging-port={port}"));
    }
    if let Some(extra) = extra {
        args.push(' ');
        args.push_str(extra);
    }
    args
}

/// The explicit `data_directory` passed to `WebviewWindowBuilder` on Windows.
///
/// - Debug with `QUIVER_DEBUG_PORT`, portable installs (`portable.txt`), and
///   `QUIVER_DATA` installs keep WebView2 inside `<data>/webview` so they never
///   write to `%LOCALAPPDATA%`.
/// - Otherwise, an absolute `webviewDir` from `settings.json` is honoured.
/// - Standard installs return `None` so Tauri keeps `%LOCALAPPDATA%\<id>` and
///   existing players stay signed in.
pub fn custom_data_dir(data_dir: &Path, isolated: bool, debug_port: bool, configured: Option<&str>) -> Option<PathBuf> {
    if debug_port || isolated {
        return Some(data_dir.join("webview"));
    }
    configured.map(str::trim).filter(|p| !p.is_empty()).map(PathBuf::from).filter(|p| p.is_absolute())
}

/// The `EBWebView` folder WebView2 creates inside `data_directory` (or inside
/// Tauri's default `app_local_data_dir` when `custom` is `None`).
pub fn ebwebview_dir(custom: Option<&Path>, local_data_dir: Option<&Path>) -> Option<PathBuf> {
    custom.or(local_data_dir).map(|base| base.join("EBWebView"))
}

/// Best-effort pre-launch housekeeping on `ebwebview`, run **before** WebView2
/// starts so cache files aren't locked. Never touches `Local Storage`,
/// `IndexedDB`, `Network` (cookies), `Preferences`, `WebStorage`, or GPU
/// shader caches.
pub fn maintain(ebwebview: &Path, version: &str, limit_mb: u64) {
    maintain_with(ebwebview, version, startup_cache_ceiling(limit_mb), CODE_CACHE_CEILING, SystemTime::now());
}

fn maintain_with(ebwebview: &Path, version: &str, cache_ceiling: u64, code_cache_ceiling: u64, now: SystemTime) {
    if !ebwebview.is_dir() {
        return;
    }

    let default_profile = ebwebview.join("Default");

    // 1. Safety-net cap on Default/Cache.
    let http_cache = default_profile.join("Cache");
    if http_cache.is_dir() && dir_bytes(&http_cache) > cache_ceiling {
        let _ = fs::remove_dir_all(&http_cache);
    }

    // 2. Prune stale V8 bytecode in Default/Code Cache on launcher version
    //    changes (each Vite build changes bundle hashes) or if it grew too big.
    let marker = ebwebview.join(VERSION_MARKER);
    let previous = fs::read_to_string(&marker).ok();
    let version_changed = previous.as_deref().map(str::trim) != Some(version);
    let code_cache = default_profile.join("Code Cache");
    if code_cache.is_dir() && (version_changed || dir_bytes(&code_cache) > code_cache_ceiling) {
        let _ = fs::remove_dir_all(&code_cache);
    }
    if version_changed {
        let _ = fs::write(&marker, version);
    }

    // 3. Remove old Crashpad reports (> 7 days).
    let reports = ebwebview.join("Crashpad").join("reports");
    if let Ok(entries) = fs::read_dir(&reports) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let stale = entry.metadata().ok().and_then(|m| m.modified().ok()).and_then(|t| now.duration_since(t).ok()).is_some_and(|age| age > CRASH_MAX_AGE);
            if stale {
                let _ = fs::remove_file(&path);
            }
        }
    }

    // 4. Remove stale Chromium BrowserMetrics `.pma` files (recreated fresh on start).
    let metrics_dir = ebwebview.join("BrowserMetrics");
    if let Ok(entries) = fs::read_dir(&metrics_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() && path.extension().is_some_and(|e| e.eq_ignore_ascii_case("pma")) {
                let _ = fs::remove_file(&path);
            }
        }
    }
    if let Ok(entries) = fs::read_dir(ebwebview) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() && path.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with("BrowserMetrics") && n.ends_with(".pma")) {
                let _ = fs::remove_file(&path);
            }
        }
    }
}

/// Measures `ebwebview` for Settings: total size, file count, and clearable
/// cache size (`Default/Cache` + `Default/Code Cache`).
pub fn stats(ebwebview: &Path, isolated: bool) -> Status {
    let default_profile = ebwebview.join("Default");
    let http_cache = default_profile.join("Cache");
    let code_cache = default_profile.join("Code Cache");
    let (total_bytes, files) = dir_usage(ebwebview);
    let cache_bytes = dir_bytes(&http_cache) + dir_bytes(&code_cache);
    Status { dir: ebwebview.to_string_lossy().into_owned(), total_bytes, cache_bytes, files, isolated }
}

fn dir_bytes(path: &Path) -> u64 {
    dir_usage(path).0
}

fn dir_usage(root: &Path) -> (u64, usize) {
    let mut bytes = 0u64;
    let mut files = 0usize;
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let Ok(kind) = entry.file_type() else { continue };
            if kind.is_symlink() {
                continue;
            }
            if kind.is_dir() {
                stack.push(entry.path());
            } else if kind.is_file() {
                files += 1;
                if let Ok(meta) = entry.metadata() {
                    bytes += meta.len();
                }
            }
        }
    }
    (bytes, files)
}

/// Clears WebView2's HTTP disk cache at runtime without touching cookies,
/// `Local Storage`, or `IndexedDB` (so the player stays signed in).
#[cfg(windows)]
pub async fn clear_disk_cache(window: &tauri::WebviewWindow<crate::AppRuntime>) -> Result<(), String> {
    use webview2_com::ClearBrowsingDataCompletedHandler;
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2Profile2, ICoreWebView2_13, COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE};
    use windows_core::Interface;

    let (tx, rx) = tokio::sync::oneshot::channel::<Result<(), String>>();
    let dispatched = window.with_webview(move |webview| unsafe {
        let result: Result<(), String> = (|| {
            let core = webview.controller().CoreWebView2().map_err(|e| e.to_string())?.cast::<ICoreWebView2_13>().map_err(|e| e.to_string())?;
            let profile = core.Profile().map_err(|e| e.to_string())?.cast::<ICoreWebView2Profile2>().map_err(|e| e.to_string())?;
            let mut sender = Some(tx);
            let handler = ClearBrowsingDataCompletedHandler::create(Box::new(move |res| {
                if let Some(tx) = sender.take() {
                    let _ = tx.send(res.map_err(|e| e.to_string()));
                }
                Ok(())
            }));
            profile.ClearBrowsingData(COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE, &handler).map_err(|e| e.to_string())?;
            Ok(())
        })();
        if let Err(err) = result {
            // If setup failed before passing `tx` to the handler, the channel
            // drops cleanly and `rx.await` reports an error below; logging isn't
            // needed since the caller surfaces the error.
            let _ = err;
        }
    });
    if let Err(e) = dispatched {
        return Err(e.to_string());
    }
    match tokio::time::timeout(Duration::from_secs(15), rx).await {
        Ok(Ok(result)) => result,
        Ok(Err(_)) => Err("Couldn't clear WebView2's disk cache.".into()),
        Err(_) => Err("Timed out while clearing WebView2's disk cache.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_bytes(path: &Path, len: usize) {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(path, vec![0u8; len]).unwrap();
    }

    #[test]
    fn browser_args_include_cache_caps_autoplay_and_optional_debug_port() {
        let release = browser_args(None, DEFAULT_DISK_CACHE_MB, false, None);
        assert!(release.contains("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection"));
        assert!(release.contains("--autoplay-policy=no-user-gesture-required"));
        assert!(release.contains("--disk-cache-size=104857600"));
        assert!(release.contains("--media-cache-size=20971520"));
        assert!(release.contains("--disable-component-update"));
        assert!(!release.contains("--disable-gpu"));
        assert!(!release.contains("--remote-debugging-port"));

        // Values below min or above max are clamped (0 never slips through as uncapped).
        let clamped_low = browser_args(None, 0, false, None);
        assert!(clamped_low.contains(&format!("--disk-cache-size={}", 25 * MIB)));
        assert!(clamped_low.contains(&format!("--media-cache-size={}", (25 * MIB) / 4)));
        let clamped_high = browser_args(None, 99_999, false, None);
        assert!(clamped_high.contains(&format!("--disk-cache-size={}", 1000 * MIB)));

        let debug = browser_args(Some("9222"), 50, false, None);
        assert!(debug.contains(&format!("--disk-cache-size={}", 50 * MIB)));
        assert!(debug.contains("--remote-debugging-port=9222"));
    }

    #[test]
    fn browser_args_handle_disable_gpu_and_env_args() {
        let no_gpu = browser_args(None, DEFAULT_DISK_CACHE_MB, true, None);
        assert!(no_gpu.split_whitespace().any(|t| t == "--disable-gpu"));

        let with_extra = browser_args(None, DEFAULT_DISK_CACHE_MB, false, Some("  --disable-direct-composition  "));
        assert!(with_extra.ends_with(" --disable-direct-composition"));

        // Avoid duplicating --disable-gpu when both the setting/CLI and the env var ask for it.
        let deduped = browser_args(None, DEFAULT_DISK_CACHE_MB, true, Some("--disable-gpu --use-angle=d3d9"));
        assert_eq!(deduped.split_whitespace().filter(|&t| t == "--disable-gpu").count(), 1);
        assert!(deduped.contains("--use-angle=d3d9"));

        // Official Microsoft env var wins over the shorter alias; blank values fall through.
        assert_eq!(
            env_browser_args_from(|k| match k {
                "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS" => Some(" --disable-gpu ".into()),
                "WEBVIEW2_ADDITIONAL_BROWSER_ARGS" => Some("--other".into()),
                _ => None,
            })
            .as_deref(),
            Some("--disable-gpu")
        );
        assert_eq!(
            env_browser_args_from(|k| match k {
                "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS" => Some("   ".into()),
                "WEBVIEW2_ADDITIONAL_BROWSER_ARGS" => Some(" --disable-gpu ".into()),
                _ => None,
            })
            .as_deref(),
            Some("--disable-gpu")
        );
        assert_eq!(env_browser_args_from(|_| None), None);
    }

    #[test]
    fn clamped_limit_and_startup_ceiling_scale_with_configured_mb() {
        assert_eq!(clamped_limit_mb(None), 100);
        assert_eq!(clamped_limit_mb(Some(0)), 25);
        assert_eq!(clamped_limit_mb(Some(10)), 25);
        assert_eq!(clamped_limit_mb(Some(250)), 250);
        assert_eq!(clamped_limit_mb(Some(5000)), 1000);
        assert_eq!(startup_cache_ceiling(100), 150 * MIB);
        assert_eq!(startup_cache_ceiling(25), 25 * MIB + (25 * MIB) / 2);
    }

    #[test]
    fn custom_data_dir_respects_isolation_and_settings() {
        let data = Path::new("/data/quiver");
        // Isolated (portable or QUIVER_DATA) always keeps webview under data dir.
        assert_eq!(custom_data_dir(data, true, false, None), Some(data.join("webview")));
        // Debug port always isolates under data dir.
        assert_eq!(custom_data_dir(data, false, true, None), Some(data.join("webview")));
        // Standard install with no override returns None (uses Tauri default).
        assert_eq!(custom_data_dir(data, false, false, None), None);
        // Relative paths in settings are ignored.
        assert_eq!(custom_data_dir(data, false, false, Some("relative/path")), None);
        // Absolute path in settings is honoured.
        let abs = if cfg!(windows) { "D:\\QuiverWebView" } else { "/mnt/ssd/webview" };
        assert_eq!(custom_data_dir(data, false, false, Some(abs)), Some(PathBuf::from(abs)));
    }

    #[test]
    fn ebwebview_dir_appends_ebwebview_to_custom_or_local_data() {
        let local = Path::new("/local/com.quiverlauncher.app");
        let custom = Path::new("/portable/data/webview");
        assert_eq!(ebwebview_dir(None, Some(local)), Some(local.join("EBWebView")));
        assert_eq!(ebwebview_dir(Some(custom), Some(local)), Some(custom.join("EBWebView")));
        assert_eq!(ebwebview_dir(None, None), None);
    }

    #[test]
    fn maintain_prunes_oversized_cache_and_version_stale_code_cache_without_touching_state() {
        let tmp = tempfile::tempdir().unwrap();
        let udf = tmp.path().join("EBWebView");
        let def = udf.join("Default");

        // Protected user data & GPU shader caches that must never be touched.
        let local_storage = def.join("Local Storage/leveldb/000001.ldb");
        let cookies = def.join("Network/Cookies");
        let indexed_db = def.join("IndexedDB/app.db");
        let gpu_cache = def.join("GPUCache/data_0");
        for p in [&local_storage, &cookies, &indexed_db, &gpu_cache] {
            write_bytes(p, 32);
        }

        // Oversized HTTP cache (200 bytes > 100 ceiling) and Code Cache.
        write_bytes(&def.join("Cache/Cache_Data/f_000001"), 200);
        write_bytes(&def.join("Code Cache/js/abc_0"), 40);
        // Stale BrowserMetrics files.
        write_bytes(&udf.join("BrowserMetrics/BrowserMetrics-1.pma"), 16);
        write_bytes(&udf.join("BrowserMetrics-spare.pma"), 16);

        maintain_with(&udf, "4.2.1", 100, 100, SystemTime::now());

        // Oversized HTTP cache, first-run/version-changed Code Cache, and BrowserMetrics were pruned.
        assert!(!def.join("Cache").exists());
        assert!(!def.join("Code Cache").exists());
        assert!(!udf.join("BrowserMetrics/BrowserMetrics-1.pma").exists());
        assert!(!udf.join("BrowserMetrics-spare.pma").exists());
        assert_eq!(fs::read_to_string(udf.join(VERSION_MARKER)).unwrap(), "4.2.1");

        // Protected state and GPU cache stayed intact.
        for p in [&local_storage, &cookies, &indexed_db, &gpu_cache] {
            assert!(p.is_file(), "expected {} to remain", p.display());
        }

        // Subsequent launch on same version with small Cache + Code Cache leaves both untouched.
        write_bytes(&def.join("Cache/Cache_Data/f_000002"), 50);
        write_bytes(&def.join("Code Cache/js/def_0"), 40);
        maintain_with(&udf, "4.2.1", 100, 100, SystemTime::now());
        assert!(def.join("Cache/Cache_Data/f_000002").is_file());
        assert!(def.join("Code Cache/js/def_0").is_file());

        // Version upgrade prunes Code Cache even when small, while keeping small HTTP Cache.
        maintain_with(&udf, "4.2.2", 100, 100, SystemTime::now());
        assert!(def.join("Cache/Cache_Data/f_000002").is_file());
        assert!(!def.join("Code Cache").exists());
    }

    #[test]
    fn stats_reports_total_cache_and_file_counts() {
        let tmp = tempfile::tempdir().unwrap();
        let udf = tmp.path().join("EBWebView");
        write_bytes(&udf.join("Default/Cache/Cache_Data/f_01"), 120);
        write_bytes(&udf.join("Default/Code Cache/js/a_0"), 80);
        write_bytes(&udf.join("Default/Local Storage/leveldb/1.ldb"), 50);

        let s = stats(&udf, false);
        assert_eq!(s.files, 3);
        assert_eq!(s.cache_bytes, 200);
        assert_eq!(s.total_bytes, 250);
        assert!(!s.isolated);
    }
}
