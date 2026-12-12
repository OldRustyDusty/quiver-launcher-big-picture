use base64::Engine;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());

    let tauri_conf = manifest_dir.join("../launcher/src-tauri/tauri.conf.json");
    println!("cargo:rerun-if-changed={}", tauri_conf.display());
    let conf_text = fs::read_to_string(&tauri_conf).expect("failed to read tauri.conf.json");
    let conf: serde_json::Value = serde_json::from_str(&conf_text).expect("invalid tauri.conf.json");
    let version = conf["version"].as_str().expect("missing version in tauri.conf.json");
    println!("cargo:rustc-env=QUIVER_VERSION={version}");

    // Build self-contained UI HTML with inlined Quiver icon and Inter Variable font.
    let ui_template = manifest_dir.join("ui/index.html");
    let icon_png = manifest_dir.join("../launcher/src-tauri/icons/128x128@2x.png");
    let font_woff2 = manifest_dir.join("../../packages/ui/node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2");

    println!("cargo:rerun-if-changed={}", ui_template.display());
    println!("cargo:rerun-if-changed={}", icon_png.display());
    println!("cargo:rerun-if-changed={}", font_woff2.display());

    let html = fs::read_to_string(&ui_template).expect("failed to read ui/index.html");
    let icon_bytes = fs::read(&icon_png).expect("failed to read Quiver app icon");
    let icon_b64 = base64::engine::general_purpose::STANDARD.encode(&icon_bytes);
    let icon_uri = format!("data:image/png;base64,{icon_b64}");

    let font_css = if font_woff2.is_file() {
        let font_bytes = fs::read(&font_woff2).expect("failed to read Inter Variable font");
        let font_b64 = base64::engine::general_purpose::STANDARD.encode(&font_bytes);
        format!(
            "@font-face {{\n  font-family: 'Inter Variable';\n  font-style: normal;\n  font-weight: 100 900;\n  font-display: block;\n  src: url(data:font/woff2;base64,{font_b64}) format('woff2-variations');\n}}"
        )
    } else {
        String::new()
    };

    let built_html = html.replace("{{ICON_DATA_URI}}", &icon_uri).replace("{{FONT_FACE_CSS}}", &font_css);
    fs::write(out_dir.join("ui.html"), built_html).expect("failed to write OUT_DIR/ui.html");

    // Payload files for `embed-payload` builds (produced by `pack-payload`).
    println!("cargo:rerun-if-env-changed=QUIVER_SETUP_PAYLOAD_DIR");
    if env::var_os("CARGO_FEATURE_EMBED_PAYLOAD").is_some() {
        let payload_dir =
            PathBuf::from(env::var("QUIVER_SETUP_PAYLOAD_DIR").expect("QUIVER_SETUP_PAYLOAD_DIR must be set when building with --features embed-payload"));
        let app_zst = payload_dir.join("quiver-launcher.exe.zst");
        let uninst_zst = payload_dir.join("uninstall.exe.zst");
        let meta_json = payload_dir.join("payload.json");
        for path in [&app_zst, &uninst_zst, &meta_json] {
            assert!(path.is_file(), "missing payload file: {}", path.display());
            println!("cargo:rerun-if-changed={}", path.display());
        }
        println!("cargo:rustc-env=QUIVER_APP_PAYLOAD={}", app_zst.display());
        println!("cargo:rustc-env=QUIVER_UNINSTALL_PAYLOAD={}", uninst_zst.display());
        println!("cargo:rustc-env=QUIVER_PAYLOAD_META={}", meta_json.display());
    }

    #[cfg(windows)]
    embed_windows_resources(&manifest_dir, version);
}

#[cfg(windows)]
fn embed_windows_resources(manifest_dir: &Path, version: &str) {
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    let ico = manifest_dir.join("../launcher/src-tauri/icons/icon.ico");
    println!("cargo:rerun-if-changed={}", ico.display());

    let mut res = winresource::WindowsResource::new();
    res.set_icon(ico.to_str().expect("non-UTF8 icon path"));
    res.set("ProductName", "Quiver Launcher");
    res.set("FileDescription", "Quiver Launcher Setup");
    res.set("CompanyName", "Quiver Launcher");
    res.set("ProductVersion", version);
    res.set("FileVersion", version);

    // Numeric 4-part version for Windows VERSIONINFO (major.minor.patch.0).
    let core = version.split(['-', '+']).next().unwrap_or("0.0.0");
    let mut parts = core.split('.').map(|s| s.parse::<u16>().unwrap_or(0));
    let major = parts.next().unwrap_or(0) as u64;
    let minor = parts.next().unwrap_or(0) as u64;
    let patch = parts.next().unwrap_or(0) as u64;
    let ver_num = (major << 48) | (minor << 32) | (patch << 16);
    res.set_version_info(winresource::VersionInfo::FILEVERSION, ver_num);
    res.set_version_info(winresource::VersionInfo::PRODUCTVERSION, ver_num);

    res.set_manifest(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <assemblyIdentity version="1.0.0.0" processorArchitecture="*" name="QuiverLauncher.Setup" type="win32"/>
  <description>Quiver Launcher Setup</description>
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security>
      <requestedPrivileges>
        <requestedExecutionLevel level="asInvoker" uiAccess="false"/>
      </requestedPrivileges>
    </security>
  </trustInfo>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application>
      <supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/>
    </application>
  </compatibility>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings>
      <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/pm</dpiAware>
      <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness>
    </windowsSettings>
  </application>
</assembly>"#,
    );

    res.compile().expect("failed to compile Windows resources");
}
