//! Command-line parsing compatible with both our custom flags and the NSIS
//! flags existing Quiver Launcher 4.x builds pass on self-update:
//! `/P /R /D=C:\Path With Spaces\Quiver Launcher`.
//!
//! Because NSIS requires `/D=` to be last and unquoted (even with spaces),
//! we parse from the raw Windows command line string when available.

use std::path::PathBuf;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Options {
    /// `/P` — passive mode: show progress window, install/update automatically, close when done.
    pub passive: bool,
    /// `/S` — silent mode: no window at all.
    pub silent: bool,
    /// `/R` — relaunch Quiver Launcher after install/update finishes.
    pub relaunch: bool,
    /// `/D=<path>` — override install directory.
    pub dir: Option<PathBuf>,
    /// `--uninstall` — launch in uninstall mode.
    pub uninstall: bool,
    /// Internal flag used when uninstall.exe relocates itself to %TEMP% so it can remove the install folder cleanly.
    pub cleanup_self: bool,
    /// Dev/QA preview mode: `install`, `update`, `reinstall`, `uninstall`, `progress`, `done`, `error`.
    pub preview: Option<String>,
}

/// Parses a raw Windows command line (including the leading executable path).
pub fn parse_raw_cmdline(raw: &str) -> Options {
    let rest = strip_program_name(raw).trim();
    parse_args_str(rest)
}

/// Strips the leading executable token (quoted or unquoted) from a Windows command line.
fn strip_program_name(raw: &str) -> &str {
    let s = raw.trim_start();
    if let Some(after_open) = s.strip_prefix('"') {
        match after_open.find('"') {
            Some(end) => &after_open[end + 1..],
            None => "",
        }
    } else {
        match s.find(|c: char| c.is_whitespace()) {
            Some(end) => &s[end..],
            None => "",
        }
    }
}

/// Parses the arguments portion (after the executable name).
pub fn parse_args_str(input: &str) -> Options {
    let mut opts = Options::default();
    let mut rest = input.trim();

    while !rest.is_empty() {
        // Check for NSIS-style `/D=` (case-insensitive). Everything after `/D=` to end-of-line
        // is the path (stripping optional surrounding quotes), matching NSIS semantics so
        // `update.rs`'s `/P /R /D=D:\Games\Quiver Launcher` works even with spaces.
        if rest.len() >= 3 && rest[..3].eq_ignore_ascii_case("/D=") {
            let value = rest[3..].trim();
            let path = value.strip_prefix('"').and_then(|v| v.strip_suffix('"')).unwrap_or(value).trim();
            if !path.is_empty() {
                opts.dir = Some(PathBuf::from(path));
            }
            break;
        }

        let (token, next) = next_token(rest);
        rest = next.trim_start();

        if token.eq_ignore_ascii_case("/P") || token.eq_ignore_ascii_case("--passive") {
            opts.passive = true;
        } else if token.eq_ignore_ascii_case("/S") || token.eq_ignore_ascii_case("--silent") {
            opts.silent = true;
        } else if token.eq_ignore_ascii_case("/R") || token.eq_ignore_ascii_case("--relaunch") {
            opts.relaunch = true;
        } else if token.eq_ignore_ascii_case("--uninstall") || token.eq_ignore_ascii_case("/U") {
            opts.uninstall = true;
        } else if token.eq_ignore_ascii_case("--cleanup-self") {
            opts.cleanup_self = true;
        } else if token.eq_ignore_ascii_case("--uninstall-from") {
            if !rest.is_empty() {
                let (dir_tok, after) = next_token(rest);
                rest = after.trim_start();
                opts.uninstall = true;
                if !dir_tok.is_empty() {
                    opts.dir = Some(PathBuf::from(dir_tok));
                }
            }
        } else if let Some(mode) = strip_prefix_ignore_ascii_case(&token, "--preview=") {
            if !mode.is_empty() {
                opts.preview = Some(mode.to_ascii_lowercase());
            }
        }
    }

    opts
}

fn strip_prefix_ignore_ascii_case<'a>(s: &'a str, prefix: &str) -> Option<&'a str> {
    if s.len() >= prefix.len() && s[..prefix.len()].eq_ignore_ascii_case(prefix) {
        Some(&s[prefix.len()..])
    } else {
        None
    }
}

fn next_token(s: &str) -> (String, &str) {
    let s = s.trim_start();
    if let Some(after_open) = s.strip_prefix('"') {
        match after_open.find('"') {
            Some(end) => (after_open[..end].to_string(), &after_open[end + 1..]),
            None => (after_open.to_string(), ""),
        }
    } else {
        match s.find(|c: char| c.is_whitespace()) {
            Some(end) => (s[..end].to_string(), &s[end..]),
            None => (s.to_string(), ""),
        }
    }
}

#[cfg(windows)]
pub fn parse_current() -> Options {
    use windows_sys::Win32::System::Environment::GetCommandLineW;
    let raw = unsafe {
        let ptr = GetCommandLineW();
        if ptr.is_null() {
            String::new()
        } else {
            let mut len = 0usize;
            while *ptr.add(len) != 0 {
                len += 1;
            }
            String::from_utf16_lossy(std::slice::from_raw_parts(ptr, len))
        }
    };
    parse_raw_cmdline(&raw)
}

#[cfg(not(windows))]
pub fn parse_current() -> Options {
    let joined = std::env::args().skip(1).collect::<Vec<_>>().join(" ");
    parse_args_str(&joined)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_nsis_self_update_args_with_spaces() {
        let opts = parse_raw_cmdline(r#""C:\Users\Player\AppData\Local\Temp\QuiverLauncher_4.3.0_x64-setup.exe" /P /R /D=D:\Games\Quiver Launcher"#);
        assert!(opts.passive);
        assert!(opts.relaunch);
        assert!(!opts.silent);
        assert_eq!(opts.dir, Some(PathBuf::from(r"D:\Games\Quiver Launcher")));
    }

    #[test]
    fn parses_silent_and_quoted_dir() {
        let opts = parse_raw_cmdline(r#"setup.exe /S /d="C:\Program Files\Quiver Launcher""#);
        assert!(opts.silent);
        assert!(!opts.passive);
        assert_eq!(opts.dir, Some(PathBuf::from(r"C:\Program Files\Quiver Launcher")));
    }

    #[test]
    fn parses_uninstall_relocation_args() {
        let opts = parse_raw_cmdline(r#""C:\Temp\quiver-uninstall-123.exe" --uninstall-from "C:\Users\Me\AppData\Local\Quiver Launcher" --cleanup-self"#);
        assert!(opts.uninstall);
        assert!(opts.cleanup_self);
        assert_eq!(opts.dir, Some(PathBuf::from(r"C:\Users\Me\AppData\Local\Quiver Launcher")));
    }

    #[test]
    fn parses_preview_flag() {
        let opts = parse_raw_cmdline(r#"quiver-setup.exe --preview=Update"#);
        assert_eq!(opts.preview.as_deref(), Some("update"));
    }
}
