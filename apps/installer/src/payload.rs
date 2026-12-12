//! Compressed embedded payload handling (zstd) for `quiver-setup`.
//!
//! When built with `--features embed-payload`, the Authenticode-signed
//! `quiver-launcher.exe` and `uninstall.exe` are compressed by `pack-payload`
//! and embedded directly in the installer binary. Without that feature (e.g.
//! during `cargo test` or UI preview), placeholder metadata is returned.

use serde::{Deserialize, Serialize};
use std::io::Read;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PayloadMeta {
    pub app_size: u64,
    pub uninstall_size: u64,
}

#[cfg(feature = "embed-payload")]
pub const HAS_PAYLOAD: bool = true;
#[cfg(not(feature = "embed-payload"))]
pub const HAS_PAYLOAD: bool = false;

#[cfg(feature = "embed-payload")]
const APP_ZST: &[u8] = include_bytes!(env!("QUIVER_APP_PAYLOAD"));
#[cfg(feature = "embed-payload")]
const UNINSTALL_ZST: &[u8] = include_bytes!(env!("QUIVER_UNINSTALL_PAYLOAD"));
#[cfg(feature = "embed-payload")]
const META_JSON: &str = include_str!(env!("QUIVER_PAYLOAD_META"));

pub fn total_installed_bytes() -> u64 {
    #[cfg(feature = "embed-payload")]
    {
        serde_json::from_str::<PayloadMeta>(META_JSON).map(|m| m.app_size + m.uninstall_size).unwrap_or(0)
    }
    #[cfg(not(feature = "embed-payload"))]
    {
        0
    }
}

pub fn decompress_app(on_progress: impl FnMut(u64, u64)) -> Result<Vec<u8>, String> {
    #[cfg(feature = "embed-payload")]
    {
        let meta: PayloadMeta = serde_json::from_str(META_JSON).map_err(|e| e.to_string())?;
        decompress_zst(APP_ZST, meta.app_size, on_progress)
    }
    #[cfg(not(feature = "embed-payload"))]
    {
        let _ = on_progress;
        Err("This preview build has no embedded Quiver Launcher binary. Build with the Windows installer script to package a real installer.".into())
    }
}

pub fn decompress_uninstaller() -> Result<Vec<u8>, String> {
    #[cfg(feature = "embed-payload")]
    {
        let meta: PayloadMeta = serde_json::from_str(META_JSON).map_err(|e| e.to_string())?;
        decompress_zst(UNINSTALL_ZST, meta.uninstall_size, |_, _| {})
    }
    #[cfg(not(feature = "embed-payload"))]
    {
        Err("This preview build has no embedded uninstaller binary.".into())
    }
}

pub fn decompress_zst(compressed: &[u8], expected_size: u64, mut on_progress: impl FnMut(u64, u64)) -> Result<Vec<u8>, String> {
    let mut decoder = zstd::stream::read::Decoder::new(compressed).map_err(|e| format!("Couldn't open installer payload: {e}"))?;
    let mut out = Vec::with_capacity(expected_size as usize);
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = decoder.read(&mut buf).map_err(|e| format!("Couldn't unpack installer payload: {e}"))?;
        if n == 0 {
            break;
        }
        out.extend_from_slice(&buf[..n]);
        on_progress(out.len() as u64, expected_size.max(out.len() as u64));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_zstd_payload_with_progress() {
        let raw = b"Quiver Launcher payload test bytes ".repeat(4000);
        let compressed = zstd::stream::encode_all(raw.as_slice(), 3).unwrap();
        let mut last = 0u64;
        let out = decompress_zst(&compressed, raw.len() as u64, |done, total| {
            assert!(done >= last);
            assert!(done <= total);
            last = done;
        })
        .unwrap();
        assert_eq!(out, raw);
        assert_eq!(last, raw.len() as u64);
    }
}
