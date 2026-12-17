//! Relative path support for portable copies (and hand-edited relative paths in config files).
//!
//! When Quiver Launcher runs in portable mode (`portable.txt` beside the executable, with its state in `<root>/data`),
//! paths saved to `apps-folder.json`, `installs.json`, `library.json`, and `settings.json` that live inside `<root>`
//! are written as portable relative paths (`"."` or `"./..."`) using `/` separators, and resolved back to full
//! absolute paths on read. Paths outside `<root>` (even on the same drive, such as `C:\Users\...\Music` or OneDrive)
//! stay absolute so moving the Quiver folder itself (for example out of `Downloads`) never breaks external files.
//! Hand-edited `".."`, `"../..."`, and Windows drive-root `"/..."` paths are still resolved on read.
//!
//! Fields that already use plain relative names for another base (`settings.consoleFolders` relative to `appsDir`,
//! `install.launch.*` relative to the app's own folder) only resolve paths with an explicit portable prefix (`"."`,
//! `".."`, `"./"`, `"../"`, or a Windows drive-root path like `"/Apps"`), leaving plain names untouched.

use serde_json::Value;
use std::path::{Component, Path, PathBuf};

/// The portable pack's root folder (the folder holding `portable.txt` and `data/`), if `data` is a portable copy's
/// `data` folder.
pub fn portable_root(data: &Path) -> Option<PathBuf> {
    if data.file_name().is_some_and(|n| n.eq_ignore_ascii_case("data")) {
        if let Some(parent) = data.parent().filter(|p| p.join("portable.txt").exists()) {
            return Some(parent.to_path_buf());
        }
    }
    None
}

/// The base directory relative paths in `apps-folder.json` and `settings.json` resolve against: the portable root in
/// portable mode, else `data` itself.
pub fn base_for(data: &Path) -> PathBuf {
    portable_root(data).unwrap_or_else(|| data.to_path_buf())
}

/// Drops Windows' `\\?\` extended-path prefix (converting `\\?\UNC\server\share` to `\\server\share`) so canonical
/// and user-facing paths compare and format identically.
pub fn strip_verbatim(path: &Path) -> PathBuf {
    let text = path.to_string_lossy();
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        PathBuf::from(format!(r"\\{rest}"))
    } else if let Some(rest) = text.strip_prefix(r"\\?\") {
        PathBuf::from(rest)
    } else {
        path.to_path_buf()
    }
}

/// Whether `raw` is a full absolute path (including drive letter or UNC on Windows, or leading `/` on Unix).
pub fn is_full_absolute(raw: &str) -> bool {
    let b = raw.as_bytes();
    let win_drive = b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/');
    let unc = raw.starts_with(r"\\") || raw.starts_with("//");
    if cfg!(windows) {
        win_drive || unc
    } else {
        raw.starts_with('/') || win_drive || unc
    }
}

/// On Windows, a path starting with a single `/` or `\` (e.g. `"/Apps"` or `"\Games\Apps"`) names a folder from the
/// current drive's root without hardcoding a drive letter.
fn is_windows_drive_root_relative(raw: &str) -> bool {
    cfg!(windows) && ((raw.starts_with('/') && !raw.starts_with("//")) || (raw.starts_with('\\') && !raw.starts_with(r"\\")))
}

/// Whether `raw` uses an explicit portable-relative prefix (`"."`, `".."`, `"./"`, `"../"`, or Windows drive-root
/// `"/..."`), distinguishing it from plain names relative to an app folder (`"sm64.exe"`) or `appsDir` (`"Ports/N64"`).
fn is_explicit_portable_relative(raw: &str) -> bool {
    raw == "."
        || raw == ".."
        || raw.starts_with("./")
        || raw.starts_with(".\\")
        || raw.starts_with("../")
        || raw.starts_with("..\\")
        || is_windows_drive_root_relative(raw)
}

/// Lexically cleans `.` and `..` components without touching the filesystem, never popping past the root/prefix.
fn normalize(path: &Path) -> PathBuf {
    let clean = strip_verbatim(path);
    let mut prefix: Option<std::ffi::OsString> = None;
    let mut rooted = false;
    let mut parts: Vec<std::ffi::OsString> = Vec::new();
    for comp in clean.components() {
        match comp {
            Component::Prefix(p) => prefix = Some(p.as_os_str().to_os_string()),
            Component::RootDir => rooted = true,
            Component::CurDir => {}
            Component::ParentDir => {
                if let Some(last) = parts.last() {
                    if last != ".." {
                        parts.pop();
                        continue;
                    }
                }
                if !rooted && prefix.is_none() {
                    parts.push("..".into());
                }
            }
            Component::Normal(seg) => parts.push(seg.to_os_string()),
        }
    }
    let mut out = PathBuf::new();
    if let Some(p) = prefix {
        out.push(p);
    }
    if rooted {
        out.push(std::path::MAIN_SEPARATOR_STR);
    }
    for seg in parts {
        out.push(seg);
    }
    if out.as_os_str().is_empty() {
        PathBuf::from(".")
    } else {
        out
    }
}

/// Appends a relative string whose segments may use either `/` or `\`, normalizing `.` and `..`.
fn join_relative(base: &Path, rel: &str) -> PathBuf {
    let mut joined = strip_verbatim(base);
    for seg in rel.split(['/', '\\']) {
        if seg.is_empty() || seg == "." {
            continue;
        }
        joined.push(seg);
    }
    normalize(&joined)
}

/// Resolves `raw` against `base`: full absolute paths stay as they are; Windows drive-root paths (`"/Apps"`) resolve
/// against `base`'s drive root; relative paths (`"Apps"`, `"./Apps"`, `"../Apps"`) resolve against `base`.
pub fn resolve(raw: &str, base: &Path) -> PathBuf {
    let trimmed = raw.trim();
    if trimmed.is_empty() || is_full_absolute(trimmed) {
        return PathBuf::from(trimmed);
    }
    if is_windows_drive_root_relative(trimmed) {
        let clean_base = strip_verbatim(base);
        if let Some(Component::Prefix(p)) = clean_base.components().next() {
            let mut root = PathBuf::from(p.as_os_str());
            root.push(std::path::MAIN_SEPARATOR_STR);
            return join_relative(&root, trimmed.trim_start_matches(['/', '\\']));
        }
        return PathBuf::from(trimmed);
    }
    join_relative(base, trimmed)
}

/// Resolves a path from `apps-folder.json` or `settings.json` against the portable root (or `data` when installed).
pub fn resolve_for_data(raw: &str, data: &Path) -> Option<PathBuf> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let resolved = resolve(trimmed, &base_for(data));
    resolved.is_absolute().then_some(resolved)
}

/// Whether `a` and `b` live on the same volume/filesystem so a relative path between them stays valid when the volume
/// moves.
fn same_volume(a: &Path, b: &Path) -> bool {
    #[cfg(windows)]
    {
        let root = |p: &Path| match p.components().next() {
            Some(Component::Prefix(pre)) => Some(pre.as_os_str().to_string_lossy().to_ascii_lowercase()),
            _ => None,
        };
        matches!((root(a), root(b)), (Some(x), Some(y)) if x == y)
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        let dev = |p: &Path| p.ancestors().find(|anc| anc.exists()).and_then(|anc| std::fs::metadata(anc).ok()).map(|m| m.dev());
        matches!((dev(a), dev(b)), (Some(x), Some(y)) if x == y)
    }
    #[cfg(not(any(windows, unix)))]
    {
        let _ = (a, b);
        false
    }
}

/// Expresses `path` relative to `base` using `/` separators (`"."` or `"./..."`) only when `path` is `base` itself or
/// inside `base` on the same volume/filesystem; returns `None` for paths outside `base` (including sibling or parent
/// folders on the same drive) so callers keep the absolute path and moving the portable folder cannot break external
/// files.
pub fn relativize(path: &Path, base: &Path) -> Option<String> {
    let path = normalize(path);
    let base = normalize(base);
    if !path.is_absolute() || !base.is_absolute() || !same_volume(&path, &base) {
        return None;
    }
    let normals = |p: &Path| -> Option<Vec<String>> {
        p.components()
            .filter_map(|c| match c {
                Component::Normal(s) => Some(s.to_str().map(str::to_string)),
                _ => None,
            })
            .collect()
    };
    let a = normals(&base)?;
    let b = normals(&path)?;
    if b.len() < a.len() {
        return None;
    }
    let eq = |x: &str, y: &str| if cfg!(windows) { x.eq_ignore_ascii_case(y) } else { x == y };
    if !a.iter().zip(b.iter()).all(|(x, y)| eq(x, y)) {
        return None;
    }
    if b.len() == a.len() {
        Some(".".into())
    } else {
        Some(format!("./{}", b[a.len()..].join("/")))
    }
}

/// Formats `path` for writing to `apps-folder.json`: relative to the portable root in portable mode when inside the
/// portable root on the same volume, otherwise absolute.
pub fn format_apps_folder(path: &Path, data: &Path) -> String {
    if let Some(root) = portable_root(data) {
        if let Some(rel) = relativize(path, &root) {
            return rel;
        }
    }
    path.to_string_lossy().into_owned()
}

fn resolve_str(slot: &mut Value, base: &Path, explicit_only: bool) {
    let Some(raw) = slot.as_str() else { return };
    let trimmed = raw.trim();
    if trimmed.is_empty() || is_full_absolute(trimmed) {
        return;
    }
    if explicit_only && !is_explicit_portable_relative(trimmed) {
        return;
    }
    let resolved = resolve(trimmed, base);
    if resolved.is_absolute() {
        *slot = Value::String(resolved.to_string_lossy().into_owned());
    }
}

/// The music setting: a sound file's path, or the built-in music's name (`"quiver:ethos"`, music.ts), which is not a
/// path and stays as it is.
fn resolve_music(slot: &mut Value, base: &Path) {
    if slot.as_str().is_some_and(|raw| raw.starts_with("quiver:")) {
        return;
    }
    resolve_str(slot, base, false);
}

fn relativize_str(slot: &mut Value, root: &Path) {
    let Some(raw) = slot.as_str() else { return };
    if !is_full_absolute(raw) {
        return;
    }
    if let Some(rel) = relativize(Path::new(raw), root) {
        *slot = Value::String(rel);
    }
}

/// Resolves relative paths in `installs.json` into full absolute paths for in-memory use.
pub fn resolve_installs(value: &mut Value, data: &Path, apps_dir: &Path) {
    let Some(map) = value.as_object_mut() else { return };
    let portable = portable_root(data);
    let base = portable.as_deref().unwrap_or(apps_dir);
    for install in map.values_mut() {
        let Some(obj) = install.as_object_mut() else { continue };
        for key in ["dir", "program"] {
            if let Some(slot) = obj.get_mut(key) {
                resolve_str(slot, base, false);
            }
        }
        if let Some(copies) = obj.get_mut("copies").and_then(Value::as_object_mut) {
            for copy in copies.values_mut() {
                if let Some(copy_obj) = copy.as_object_mut() {
                    for key in ["path", "placed"] {
                        if let Some(slot) = copy_obj.get_mut(key) {
                            resolve_str(slot, base, false);
                        }
                    }
                }
            }
        }
        if let Some(launch) = obj.get_mut("launch").and_then(Value::as_object_mut) {
            if let Some(root) = portable.as_deref() {
                for key in ["executable", "prefix"] {
                    if let Some(slot) = launch.get_mut(key) {
                        resolve_str(slot, root, true);
                    }
                }
                if let Some(programs) = launch.get_mut("programs").and_then(Value::as_array_mut) {
                    for slot in programs.iter_mut() {
                        resolve_str(slot, root, true);
                    }
                }
            }
            if let Some(slot) = launch.get_mut("runner").and_then(Value::as_object_mut).and_then(|r| r.get_mut("path")) {
                resolve_str(slot, &base_for(data), false);
            }
        }
    }
}

/// In portable mode, rewrites absolute paths inside the portable root in `installs.json` to portable-relative paths
/// before saving, leaving external paths absolute.
pub fn relativize_installs(value: &mut Value, data: &Path) {
    let Some(root) = portable_root(data) else { return };
    let Some(map) = value.as_object_mut() else { return };
    for install in map.values_mut() {
        let Some(obj) = install.as_object_mut() else { continue };
        for key in ["dir", "program"] {
            if let Some(slot) = obj.get_mut(key) {
                relativize_str(slot, &root);
            }
        }
        if let Some(copies) = obj.get_mut("copies").and_then(Value::as_object_mut) {
            for copy in copies.values_mut() {
                if let Some(copy_obj) = copy.as_object_mut() {
                    for key in ["path", "placed"] {
                        if let Some(slot) = copy_obj.get_mut(key) {
                            relativize_str(slot, &root);
                        }
                    }
                }
            }
        }
        if let Some(launch) = obj.get_mut("launch").and_then(Value::as_object_mut) {
            for key in ["executable", "prefix"] {
                if let Some(slot) = launch.get_mut(key) {
                    relativize_str(slot, &root);
                }
            }
            if let Some(programs) = launch.get_mut("programs").and_then(Value::as_array_mut) {
                for slot in programs.iter_mut() {
                    relativize_str(slot, &root);
                }
            }
            if let Some(slot) = launch.get_mut("runner").and_then(Value::as_object_mut).and_then(|r| r.get_mut("path")) {
                relativize_str(slot, &root);
            }
        }
    }
}

/// Resolves relative paths in `settings.json` into full absolute paths for in-memory use, leaving plain
/// `appsDir`-relative `consoleFolders` names (`"Ports/N64"`) untouched.
pub fn resolve_settings(value: &mut Value, data: &Path) {
    let Some(obj) = value.as_object_mut() else { return };
    let base = base_for(data);
    for key in ["syncFolder", "libraryBackground"] {
        if let Some(slot) = obj.get_mut(key) {
            resolve_str(slot, &base, false);
        }
    }
    if let Some(slot) = obj.get_mut("music") {
        resolve_music(slot, &base);
    }
    if let Some(cache) = obj.get_mut("cache").and_then(Value::as_object_mut) {
        if let Some(slot) = cache.get_mut("dir") {
            resolve_str(slot, &base, false);
        }
    }
    if let Some(slot) = obj.get_mut("windowsRunner").and_then(Value::as_object_mut).and_then(|r| r.get_mut("path")) {
        resolve_str(slot, &base, false);
    }
    if let Some(folders) = obj.get_mut("copyFolders").and_then(Value::as_object_mut) {
        for list in folders.values_mut() {
            if let Some(arr) = list.as_array_mut() {
                for slot in arr.iter_mut() {
                    resolve_str(slot, &base, false);
                }
            }
        }
    }
    if let Some(consoles) = obj.get_mut("consoleFolders").and_then(Value::as_object_mut) {
        for slot in consoles.values_mut() {
            resolve_str(slot, &base, true);
        }
    }
}

/// In portable mode, rewrites absolute paths inside the portable root in `settings.json` to portable-relative paths
/// before saving, leaving external paths absolute and plain `appsDir`-relative `consoleFolders` names untouched.
pub fn relativize_settings(value: &mut Value, data: &Path) {
    let Some(root) = portable_root(data) else { return };
    let Some(obj) = value.as_object_mut() else { return };
    for key in ["syncFolder", "libraryBackground", "music"] {
        if let Some(slot) = obj.get_mut(key) {
            relativize_str(slot, &root);
        }
    }
    if let Some(cache) = obj.get_mut("cache").and_then(Value::as_object_mut) {
        if let Some(slot) = cache.get_mut("dir") {
            relativize_str(slot, &root);
        }
    }
    if let Some(slot) = obj.get_mut("windowsRunner").and_then(Value::as_object_mut).and_then(|r| r.get_mut("path")) {
        relativize_str(slot, &root);
    }
    if let Some(folders) = obj.get_mut("copyFolders").and_then(Value::as_object_mut) {
        for list in folders.values_mut() {
            if let Some(arr) = list.as_array_mut() {
                for slot in arr.iter_mut() {
                    relativize_str(slot, &root);
                }
            }
        }
    }
    if let Some(consoles) = obj.get_mut("consoleFolders").and_then(Value::as_object_mut) {
        for slot in consoles.values_mut() {
            relativize_str(slot, &root);
        }
    }
}

/// Resolves relative paths in `library.json` (`local.path` for local program entries) into full absolute paths.
pub fn resolve_library(value: &mut Value, data: &Path) {
    let Some(items) = value.as_array_mut() else { return };
    let base = base_for(data);
    for item in items.iter_mut() {
        let Some(local) = item.get_mut("local").and_then(Value::as_object_mut) else { continue };
        if local.get("kind").and_then(Value::as_str) != Some("program") {
            continue;
        }
        if let Some(slot) = local.get_mut("path") {
            resolve_str(slot, &base, false);
        }
    }
}

/// In portable mode, rewrites absolute `local.path` entries inside the portable root in `library.json` to
/// portable-relative paths, leaving external paths absolute.
pub fn relativize_library(value: &mut Value, data: &Path) {
    let Some(root) = portable_root(data) else { return };
    let Some(items) = value.as_array_mut() else { return };
    for item in items.iter_mut() {
        let Some(local) = item.get_mut("local").and_then(Value::as_object_mut) else { continue };
        if local.get("kind").and_then(Value::as_str) != Some("program") {
            continue;
        }
        if let Some(slot) = local.get_mut("path") {
            relativize_str(slot, &root);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::fs;

    fn make_portable(root: &Path) -> PathBuf {
        let data = root.join("data");
        fs::create_dir_all(&data).unwrap();
        fs::write(root.join("portable.txt"), "").unwrap();
        data
    }

    #[test]
    fn resolves_relative_and_parent_paths_and_only_relativizes_inside_portable_root() {
        let tmp = tempfile::tempdir().unwrap();
        let pack = tmp.path().join("QuiverPack");
        let data = make_portable(&pack);
        assert_eq!(portable_root(&data).as_deref(), Some(pack.as_path()));

        // Inside portable root -> "./..."
        let apps = pack.join("Apps");
        assert_eq!(relativize(&apps, &pack).as_deref(), Some("./Apps"));
        assert_eq!(resolve("./Apps", &pack), apps);
        assert_eq!(resolve("Apps", &pack), apps);

        // Paths outside portable root (siblings, prefix-similar siblings, parent) stay absolute on save,
        // while hand-edited "../..." and ".." still resolve on read.
        let sibling = tmp.path().join("SharedGames").join("Apps");
        let similar_prefix = tmp.path().join("QuiverPack2").join("Apps");
        let escaped = pack.join("..").join("SharedGames").join("Apps");
        assert_eq!(relativize(&sibling, &pack), None);
        assert_eq!(relativize(&similar_prefix, &pack), None);
        assert_eq!(relativize(&escaped, &pack), None);
        assert_eq!(relativize(tmp.path(), &pack), None);
        assert_eq!(resolve("../SharedGames/Apps", &pack), sibling);
        assert_eq!(resolve("..", &pack), normalize(tmp.path()));

        // Portable root itself -> "."
        assert_eq!(relativize(&pack, &pack).as_deref(), Some("."));
        assert_eq!(resolve(".", &pack), normalize(&pack));
    }

    #[cfg(windows)]
    #[test]
    fn windows_handles_drive_root_paths_and_only_relativizes_inside_base() {
        let base = Path::new(r"G:\Packs\Quiver Launcher");
        assert_eq!(resolve("/Apps", base), PathBuf::from(r"G:\Apps"));
        assert_eq!(resolve(r"\Games\Apps", base), PathBuf::from(r"G:\Games\Apps"));
        assert_eq!(resolve("./Apps", base), PathBuf::from(r"G:\Packs\Quiver Launcher\Apps"));
        assert_eq!(resolve("../Apps", base), PathBuf::from(r"G:\Packs\Apps"));
        // Inside base on same drive (case-insensitive) relativizes; sibling/parent on same drive or other drives stay absolute.
        assert_eq!(relativize(Path::new(r"g:\packs\quiver launcher\Apps"), base).as_deref(), Some("./Apps"));
        assert_eq!(relativize(Path::new(r"g:\Packs\Apps"), base), None);
        assert_eq!(relativize(Path::new(r"G:\Packs\Quiver Launcher Extra\Apps"), base), None);
        assert_eq!(relativize(Path::new(r"C:\Games\Apps"), base), None);
        // Extended \\?\ prefix is stripped cleanly.
        assert_eq!(relativize(Path::new(r"\\?\G:\Packs\Quiver Launcher\Apps"), base).as_deref(), Some("./Apps"));
    }

    #[test]
    fn portable_pack_survives_moving_to_a_different_folder_without_touching_plain_relative_fields() {
        let tmp = tempfile::tempdir().unwrap();
        let pack_a = tmp.path().join("DriveE").join("Quiver");
        let data_a = make_portable(&pack_a);
        let apps_a = pack_a.join("Apps");

        // Save installs & settings while located in DriveE/Quiver.
        let mut installs = json!({
            "sm64": {
                "folder": "sm64",
                "dir": apps_a.join("Ports").join("N64").join("sm64").to_string_lossy(),
                "inApps": true,
                "group": "Ports/N64",
                "copies": {
                    "rom": {
                        "path": pack_a.join("ROMs").join("sm64.z64").to_string_lossy(),
                        "placed": apps_a.join("Ports").join("N64").join("sm64").join("baserom.z64").to_string_lossy()
                    }
                },
                "launch": {
                    "executable": "sm64.exe",
                    "prefix": ".steam-compat-data",
                    "programs": ["bin/sm64.exe", pack_a.join("Tools").join("helper.exe").to_string_lossy()]
                }
            }
        });
        relativize_installs(&mut installs, &data_a);
        assert_eq!(installs["sm64"]["dir"], "./Apps/Ports/N64/sm64");
        assert_eq!(installs["sm64"]["copies"]["rom"]["path"], "./ROMs/sm64.z64");
        assert_eq!(installs["sm64"]["copies"]["rom"]["placed"], "./Apps/Ports/N64/sm64/baserom.z64");
        // App-relative launch paths stay untouched; absolute same-drive path becomes portable-relative.
        assert_eq!(installs["sm64"]["launch"]["executable"], "sm64.exe");
        assert_eq!(installs["sm64"]["launch"]["prefix"], ".steam-compat-data");
        assert_eq!(installs["sm64"]["launch"]["programs"][0], "bin/sm64.exe");
        assert_eq!(installs["sm64"]["launch"]["programs"][1], "./Tools/helper.exe");

        let mut settings = json!({
            "syncFolder": pack_a.join("Saves").to_string_lossy(),
            "cache": { "dir": pack_a.join("Cache").to_string_lossy() },
            "copyFolders": { "n64": [pack_a.join("ROMs").to_string_lossy()] },
            "consoleFolders": {
                "port:n64": "Ports/N64",
                "port:ps1": pack_a.join("PS1Games").to_string_lossy()
            }
        });
        relativize_settings(&mut settings, &data_a);
        assert_eq!(settings["syncFolder"], "./Saves");
        assert_eq!(settings["cache"]["dir"], "./Cache");
        assert_eq!(settings["copyFolders"]["n64"][0], "./ROMs");
        assert_eq!(settings["consoleFolders"]["port:n64"], "Ports/N64");
        assert_eq!(settings["consoleFolders"]["port:ps1"], "./PS1Games");

        // Now move the entire pack to DriveG/Packs/Quiver and reload!
        let pack_b = tmp.path().join("DriveG").join("Packs").join("Quiver");
        let data_b = make_portable(&pack_b);
        let apps_b = pack_b.join("Apps");

        resolve_installs(&mut installs, &data_b, &apps_b);
        assert_eq!(installs["sm64"]["dir"], apps_b.join("Ports").join("N64").join("sm64").to_string_lossy().as_ref());
        assert_eq!(installs["sm64"]["copies"]["rom"]["path"], pack_b.join("ROMs").join("sm64.z64").to_string_lossy().as_ref());
        assert_eq!(installs["sm64"]["copies"]["rom"]["placed"], apps_b.join("Ports").join("N64").join("sm64").join("baserom.z64").to_string_lossy().as_ref());
        assert_eq!(installs["sm64"]["launch"]["executable"], "sm64.exe");
        assert_eq!(installs["sm64"]["launch"]["prefix"], ".steam-compat-data");
        assert_eq!(installs["sm64"]["launch"]["programs"][0], "bin/sm64.exe");
        assert_eq!(installs["sm64"]["launch"]["programs"][1], pack_b.join("Tools").join("helper.exe").to_string_lossy().as_ref());

        resolve_settings(&mut settings, &data_b);
        assert_eq!(settings["syncFolder"], pack_b.join("Saves").to_string_lossy().as_ref());
        assert_eq!(settings["cache"]["dir"], pack_b.join("Cache").to_string_lossy().as_ref());
        assert_eq!(settings["copyFolders"]["n64"][0], pack_b.join("ROMs").to_string_lossy().as_ref());
        assert_eq!(settings["consoleFolders"]["port:n64"], "Ports/N64");
        assert_eq!(settings["consoleFolders"]["port:ps1"], pack_b.join("PS1Games").to_string_lossy().as_ref());
    }

    #[test]
    fn resolves_hand_edited_parent_dotdot_and_covers_background_music_runners_and_local_library_entries() {
        let tmp = tempfile::tempdir().unwrap();
        let parent_a = tmp.path().join("DriveE").join("Games");
        let pack_a = parent_a.join("Quiver");
        let data_a = make_portable(&pack_a);
        let apps_a = pack_a.join("Apps");

        // Parent directory outside portable root does NOT auto-relativize on save.
        assert_eq!(relativize(&parent_a, &pack_a), None);

        let mut installs = json!({
            "sm64": {
                "folder": "sm64",
                "dir": apps_a.join("sm64").to_string_lossy(),
                "launch": {
                    "prefix": "..",
                    "runner": { "kind": "proton", "path": pack_a.join("Runners").join("GE-Proton").to_string_lossy() }
                }
            },
            "other": {
                "folder": "other",
                "launch": { "runner": { "kind": "wine" } }
            }
        });
        relativize_installs(&mut installs, &data_a);
        assert_eq!(installs["sm64"]["launch"]["prefix"], "..");
        assert_eq!(installs["sm64"]["launch"]["runner"]["path"], "./Runners/GE-Proton");
        assert_eq!(installs["other"]["launch"]["runner"], json!({ "kind": "wine" }));

        let mut settings = json!({
            "libraryBackground": pack_a.join("Art").join("wall.png").to_string_lossy(),
            "music": pack_a.join("Music").join("theme.ogg").to_string_lossy(),
            "windowsRunner": { "kind": "proton", "path": pack_a.join("Runners").join("Proton-Exp").to_string_lossy() },
            "consoleFolders": {
                "port:n64": "..",
                "port:snes": "Ports/SNES"
            }
        });
        relativize_settings(&mut settings, &data_a);
        assert_eq!(settings["libraryBackground"], "./Art/wall.png");
        assert_eq!(settings["music"], "./Music/theme.ogg");
        assert_eq!(settings["windowsRunner"]["path"], "./Runners/Proton-Exp");
        assert_eq!(settings["consoleFolders"]["port:n64"], "..");
        assert_eq!(settings["consoleFolders"]["port:snes"], "Ports/SNES");

        let mut library = json!([
            {
                "id": "local:1",
                "slug": "",
                "local": { "kind": "program", "name": "My Tool", "path": pack_a.join("Tools").join("tool.exe").to_string_lossy() },
                "addedAt": 1
            },
            {
                "id": "local:2",
                "slug": "",
                "local": { "kind": "folder", "name": "My Folder", "folder": "MyFolder" },
                "addedAt": 2
            },
            { "id": "entry_sm64", "slug": "sm64", "addedAt": 3 }
        ]);
        relativize_library(&mut library, &data_a);
        assert_eq!(library[0]["local"]["path"], "./Tools/tool.exe");
        assert_eq!(library[1]["local"]["folder"], "MyFolder");

        // Move the entire DriveE/Games tree to DriveG/Moved/Games and verify every field (including hand-edited "..") resolves cleanly.
        let parent_b = tmp.path().join("DriveG").join("Moved").join("Games");
        let pack_b = parent_b.join("Quiver");
        let data_b = make_portable(&pack_b);
        let apps_b = pack_b.join("Apps");

        resolve_installs(&mut installs, &data_b, &apps_b);
        assert_eq!(installs["sm64"]["launch"]["prefix"], parent_b.to_string_lossy().as_ref());
        assert_eq!(installs["sm64"]["launch"]["runner"]["path"], pack_b.join("Runners").join("GE-Proton").to_string_lossy().as_ref());
        assert_eq!(installs["other"]["launch"]["runner"], json!({ "kind": "wine" }));

        resolve_settings(&mut settings, &data_b);
        assert_eq!(settings["libraryBackground"], pack_b.join("Art").join("wall.png").to_string_lossy().as_ref());
        assert_eq!(settings["music"], pack_b.join("Music").join("theme.ogg").to_string_lossy().as_ref());
        assert_eq!(settings["windowsRunner"]["path"], pack_b.join("Runners").join("Proton-Exp").to_string_lossy().as_ref());
        assert_eq!(settings["consoleFolders"]["port:n64"], parent_b.to_string_lossy().as_ref());
        assert_eq!(settings["consoleFolders"]["port:snes"], "Ports/SNES");

        resolve_library(&mut library, &data_b);
        assert_eq!(library[0]["local"]["path"], pack_b.join("Tools").join("tool.exe").to_string_lossy().as_ref());
        assert_eq!(library[1]["local"]["folder"], "MyFolder");
    }

    #[test]
    fn moving_portable_folder_out_of_downloads_preserves_external_same_drive_paths() {
        let tmp = tempfile::tempdir().unwrap();
        let user_dir = tmp.path().join("DriveC").join("Users").join("Alex");
        let pack_in_downloads = user_dir.join("Downloads").join("Quiver");
        let data_a = make_portable(&pack_in_downloads);

        // External files/folders on the same drive that stay put when the user moves Quiver.
        let ext_music = user_dir.join("Music").join("theme.mp3");
        let ext_saves = user_dir.join("OneDrive").join("Saves");
        let ext_roms = user_dir.join("ROMs").join("sm64.z64");
        let ext_tool = tmp.path().join("DriveC").join("Tools").join("helper.exe");

        // Internal files/folders inside the Quiver folder that move with Quiver.
        let int_apps = pack_in_downloads.join("Apps");
        let int_wall = pack_in_downloads.join("Art").join("wall.png");
        let int_tool = pack_in_downloads.join("Tools").join("portable.exe");

        let mut settings = json!({
            "music": ext_music.to_string_lossy(),
            "syncFolder": ext_saves.to_string_lossy(),
            "libraryBackground": int_wall.to_string_lossy(),
            "copyFolders": { "n64": [user_dir.join("ROMs").to_string_lossy()] }
        });
        relativize_settings(&mut settings, &data_a);
        assert_eq!(settings["music"], ext_music.to_string_lossy().as_ref());
        assert_eq!(settings["syncFolder"], ext_saves.to_string_lossy().as_ref());
        assert_eq!(settings["copyFolders"]["n64"][0], user_dir.join("ROMs").to_string_lossy().as_ref());
        assert_eq!(settings["libraryBackground"], "./Art/wall.png");

        let mut installs = json!({
            "sm64": {
                "folder": "sm64",
                "dir": int_apps.join("sm64").to_string_lossy(),
                "copies": { "rom": { "path": ext_roms.to_string_lossy() } },
                "launch": { "programs": [ext_tool.to_string_lossy()] }
            }
        });
        relativize_installs(&mut installs, &data_a);
        assert_eq!(installs["sm64"]["dir"], "./Apps/sm64");
        assert_eq!(installs["sm64"]["copies"]["rom"]["path"], ext_roms.to_string_lossy().as_ref());
        assert_eq!(installs["sm64"]["launch"]["programs"][0], ext_tool.to_string_lossy().as_ref());

        let mut library = json!([
            { "id": "local:ext", "local": { "kind": "program", "name": "External", "path": ext_tool.to_string_lossy() } },
            { "id": "local:int", "local": { "kind": "program", "name": "Portable", "path": int_tool.to_string_lossy() } }
        ]);
        relativize_library(&mut library, &data_a);
        assert_eq!(library[0]["local"]["path"], ext_tool.to_string_lossy().as_ref());
        assert_eq!(library[1]["local"]["path"], "./Tools/portable.exe");

        // User moves ONLY the Quiver folder to DriveC/Quiver (shallower depth on same drive).
        let pack_moved = tmp.path().join("DriveC").join("Quiver");
        let data_b = make_portable(&pack_moved);
        let apps_b = pack_moved.join("Apps");

        resolve_settings(&mut settings, &data_b);
        assert_eq!(settings["music"], ext_music.to_string_lossy().as_ref());
        assert_eq!(settings["syncFolder"], ext_saves.to_string_lossy().as_ref());
        assert_eq!(settings["copyFolders"]["n64"][0], user_dir.join("ROMs").to_string_lossy().as_ref());
        assert_eq!(settings["libraryBackground"], pack_moved.join("Art").join("wall.png").to_string_lossy().as_ref());

        resolve_installs(&mut installs, &data_b, &apps_b);
        assert_eq!(installs["sm64"]["dir"], apps_b.join("sm64").to_string_lossy().as_ref());
        assert_eq!(installs["sm64"]["copies"]["rom"]["path"], ext_roms.to_string_lossy().as_ref());
        assert_eq!(installs["sm64"]["launch"]["programs"][0], ext_tool.to_string_lossy().as_ref());

        resolve_library(&mut library, &data_b);
        assert_eq!(library[0]["local"]["path"], ext_tool.to_string_lossy().as_ref());
        assert_eq!(library[1]["local"]["path"], pack_moved.join("Tools").join("portable.exe").to_string_lossy().as_ref());
    }

    #[test]
    fn non_portable_installs_keep_saving_absolute_paths() {
        let tmp = tempfile::tempdir().unwrap();
        let data = tmp.path().join("appdata");
        fs::create_dir_all(&data).unwrap();
        assert_eq!(portable_root(&data), None);

        let dir = tmp.path().join("Games").join("sm64").to_string_lossy().into_owned();
        let mut installs = json!({ "sm64": { "folder": "sm64", "dir": dir } });
        relativize_installs(&mut installs, &data);
        assert_eq!(installs["sm64"]["dir"], dir);

        let tool = tmp.path().join("Tools").join("tool.exe").to_string_lossy().into_owned();
        let mut library = json!([{ "id": "local:1", "local": { "kind": "program", "name": "Tool", "path": tool } }]);
        relativize_library(&mut library, &data);
        assert_eq!(library[0]["local"]["path"], tool);

        let wall = tmp.path().join("Art").join("wall.png").to_string_lossy().into_owned();
        let mut settings = json!({ "libraryBackground": wall });
        relativize_settings(&mut settings, &data);
        assert_eq!(settings["libraryBackground"], wall);
    }

    #[test]
    fn built_in_music_stays_a_name() {
        let tmp = tempfile::tempdir().unwrap();
        let installed = tmp.path().join("appdata");
        fs::create_dir_all(&installed).unwrap();
        let portable = make_portable(&tmp.path().join("Pack"));
        for data in [&installed, &portable] {
            let mut settings = json!({ "music": "quiver:ethos" });
            resolve_settings(&mut settings, data);
            assert_eq!(settings["music"], "quiver:ethos");
            relativize_settings(&mut settings, data);
            assert_eq!(settings["music"], "quiver:ethos");

            // A sound file whose name starts so is still a path.
            let file = tmp.path().join("Music").join("quiver:mix.mp3").to_string_lossy().into_owned();
            let mut settings = json!({ "music": file });
            resolve_settings(&mut settings, data);
            assert_eq!(settings["music"], file);
        }
    }
}
