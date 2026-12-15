//! Opt-in localhost MCP server for driving and visually inspecting the live Quiver Launcher window.
//!
//! Disabled by default. Enable by setting `QUIVER_TEST_CONTROL_TOKEN` (at least 16 characters)
//! before launching Quiver. Both `QUIVER_TEST_CONTROL_TOKEN` and `QUIVER_TEST_CONTROL_PORT`
//! are removed from the process environment immediately on startup so child game processes never see them.

mod http;
mod mcp;
mod page;

use crate::{append_log, AppRuntime};
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::AppHandle;

pub const DEFAULT_PORT: u16 = 47812;
const MIN_TOKEN_LEN: usize = 16;
const TOKEN_ENV: &str = "QUIVER_TEST_CONTROL_TOKEN";
const PORT_ENV: &str = "QUIVER_TEST_CONTROL_PORT";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Config {
    pub token: String,
    pub port: u16,
}

/// Reads and immediately strips the test-control environment variables so launched games never inherit them.
pub fn take_config(log_path: &Path) -> Option<Config> {
    let raw_token = std::env::var(TOKEN_ENV).ok();
    let raw_port = std::env::var(PORT_ENV).ok();
    std::env::remove_var(TOKEN_ENV);
    std::env::remove_var(PORT_ENV);
    parse_config(raw_token.as_deref(), raw_port.as_deref(), log_path)
}

fn parse_config(raw_token: Option<&str>, raw_port: Option<&str>, log_path: &Path) -> Option<Config> {
    let token = raw_token?.trim();
    if token.is_empty() {
        return None;
    }
    if token.len() < MIN_TOKEN_LEN {
        append_log(log_path, &format!("Test control: disabled ({TOKEN_ENV} must be at least {MIN_TOKEN_LEN} characters)"));
        return None;
    }
    let port = match raw_port.map(str::trim).filter(|s| !s.is_empty()) {
        None => DEFAULT_PORT,
        Some(raw) => match raw.parse::<u16>() {
            Ok(p) if p >= 1024 => p,
            _ => {
                append_log(log_path, &format!("Test control: invalid {PORT_ENV} `{raw}` (expected 1024..=65535); using {DEFAULT_PORT}"));
                DEFAULT_PORT
            }
        },
    };
    Some(Config { token: token.to_string(), port })
}

/// Initialization script injected into the main WebviewWindow ONLY when test control is enabled.
pub fn init_script() -> &'static str {
    include_str!("bridge.js")
}

/// Attaches the webview reply listener and binds the localhost MCP HTTP server on `127.0.0.1:<port>`.
pub fn start(app: AppHandle<AppRuntime>, config: Config, data_dir: PathBuf, log_path: PathBuf) {
    let bridge = page::Bridge::new();
    bridge.attach(&app);
    let ctx = Arc::new(mcp::McpContext { app, bridge, data_dir, log_path: log_path.clone() });
    let addr = SocketAddr::from(([127, 0, 0, 1], config.port));
    tauri::async_runtime::spawn(async move {
        match tokio::net::TcpListener::bind(addr).await {
            Ok(listener) => {
                append_log(&log_path, &format!("Test control: on, MCP at http://127.0.0.1:{}/mcp", config.port));
                http::serve(listener, config.token, move |body| {
                    let ctx = Arc::clone(&ctx);
                    mcp::handle_rpc(ctx, body)
                })
                .await;
            }
            Err(e) => {
                append_log(&log_path, &format!("Test control: failed to bind 127.0.0.1:{}: {e}", config.port));
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_config_rejects_missing_or_short_tokens() {
        let log = std::env::temp_dir().join("quiver-tc-parse-test.log");
        assert_eq!(parse_config(None, None, &log), None);
        assert_eq!(parse_config(Some(""), None, &log), None);
        assert_eq!(parse_config(Some("too-short"), None, &log), None);
        let _ = std::fs::remove_file(&log);
    }

    #[test]
    fn parse_config_accepts_valid_token_and_port_bounds() {
        let log = std::env::temp_dir().join("quiver-tc-parse-valid.log");
        let cfg = parse_config(Some("0123456789abcdef"), None, &log).unwrap();
        assert_eq!(cfg.port, DEFAULT_PORT);

        let custom = parse_config(Some("0123456789abcdef"), Some("49123"), &log).unwrap();
        assert_eq!(custom.port, 49123);

        let fallback = parse_config(Some("0123456789abcdef"), Some("80"), &log).unwrap();
        assert_eq!(fallback.port, DEFAULT_PORT);
        let _ = std::fs::remove_file(&log);
    }
}
