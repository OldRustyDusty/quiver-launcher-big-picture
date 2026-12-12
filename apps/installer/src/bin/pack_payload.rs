//! Compresses signed `quiver-launcher.exe` and `quiver-uninstall.exe` with zstd
//! into a staging directory read by `apps/installer/build.rs` when building `quiver-setup`.
//!
//! Usage:
//!   pack-payload <quiver-launcher.exe> <quiver-uninstall.exe> <out-dir>

use quiver_installer::payload::PayloadMeta;
use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.len() != 3 {
        eprintln!("Usage: pack-payload <quiver-launcher.exe> <quiver-uninstall.exe> <out-dir>");
        std::process::exit(2);
    }

    let app_path = PathBuf::from(&args[0]);
    let uninst_path = PathBuf::from(&args[1]);
    let out_dir = PathBuf::from(&args[2]);

    fs::create_dir_all(&out_dir).expect("failed to create payload output dir");

    let app_bytes = fs::read(&app_path).expect("failed to read quiver-launcher.exe");
    let uninst_bytes = fs::read(&uninst_path).expect("failed to read quiver-uninstall.exe");

    // Level 19 gives near-LZMA compression ratios with fast decompression for releases;
    // CI overrides QUIVER_PACK_ZSTD_LEVEL=1 to skip ~15s of compression on throwaway artifacts.
    let level: i32 = env::var("QUIVER_PACK_ZSTD_LEVEL").ok().and_then(|v| v.parse::<i32>().ok()).map(|v| v.clamp(1, 22)).unwrap_or(19);
    let app_zst = zstd::stream::encode_all(app_bytes.as_slice(), level).expect("failed to compress app");
    let uninst_zst = zstd::stream::encode_all(uninst_bytes.as_slice(), level).expect("failed to compress uninstaller");

    fs::write(out_dir.join("quiver-launcher.exe.zst"), &app_zst).expect("failed to write app payload");
    fs::write(out_dir.join("uninstall.exe.zst"), &uninst_zst).expect("failed to write uninstaller payload");

    let meta = PayloadMeta { app_size: app_bytes.len() as u64, uninstall_size: uninst_bytes.len() as u64 };
    fs::write(out_dir.join("payload.json"), serde_json::to_string_pretty(&meta).unwrap()).expect("failed to write payload.json");

    println!(
        "Packed payload: app {:.2} MB -> {:.2} MB, uninstaller {:.2} MB -> {:.2} MB",
        app_bytes.len() as f64 / 1_048_576.0,
        app_zst.len() as f64 / 1_048_576.0,
        uninst_bytes.len() as f64 / 1_048_576.0,
        uninst_zst.len() as f64 / 1_048_576.0,
    );
}
