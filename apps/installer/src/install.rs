//! Core Windows installation, update, detection, and uninstall logic for Quiver Launcher.

use std::cmp::Ordering;
use std::fs;
use std::path::{Path, PathBuf};

pub const APP_NAME: &str = "Quiver Launcher";
pub const APP_EXE: &str = "quiver-launcher.exe";
pub const UNINSTALL_EXE: &str = "uninstall.exe";
pub const SCHEME: &str = "quiverlauncher";
pub const PUBLISHER: &str = "Quiver Launcher";
pub const URL_INFO: &str = "https://quiverlauncher.com";
pub const VERSION: &str = env!("QUIVER_VERSION");

#[cfg(windows)]
const UNINSTALL_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Quiver Launcher";
#[cfg(windows)]
const APP_KEY: &str = r"Software\Quiver Launcher";
#[cfg(windows)]
const LEGACY_NSIS_KEY: &str = r"Software\quiverlauncher\Quiver Launcher";
#[cfg(windows)]
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(windows)]
const RUN_VALUE: &str = "Quiver Launcher";
#[cfg(windows)]
const SCHEME_KEY: &str = r"Software\Classes\quiverlauncher";

#[derive(Debug, Clone)]
pub struct ExistingInstall {
    pub dir: PathBuf,
    pub version: Option<String>,
}

#[derive(Debug, Clone)]
pub struct Progress {
    pub percent: i32,
    pub stage: String,
    pub detail: String,
}

impl Progress {
    pub fn new(percent: i32, stage: impl Into<String>, detail: impl Into<String>) -> Self {
        Self { percent, stage: stage.into(), detail: detail.into() }
    }
}

/// Decides UI mode based on existing installation state.
pub fn initial_mode(existing: Option<&ExistingInstall>) -> &'static str {
    let Some(ex) = existing else {
        return "install";
    };
    match ex.version.as_deref() {
        Some(v) if compare_versions(v, VERSION) == Ordering::Equal => "reinstall",
        _ => "update",
    }
}

/// Semver-aware version comparison matching `apps/launcher/src-tauri/src/update.rs`.
pub fn compare_versions(a: &str, b: &str) -> Ordering {
    let split = |v: &str| {
        let v = v.trim().trim_start_matches('v');
        let v = v.split('+').next().unwrap_or(v);
        let (core, pre) = v.split_once('-').map_or((v, None), |(c, p)| (c, Some(p.to_string())));
        let core: Vec<u64> = core.split('.').map(|n| n.parse().unwrap_or(0)).collect();
        (core, pre)
    };
    let ((ca, pa), (cb, pb)) = (split(a), split(b));
    let len = ca.len().max(cb.len());
    for i in 0..len {
        match ca.get(i).unwrap_or(&0).cmp(cb.get(i).unwrap_or(&0)) {
            Ordering::Equal => {}
            other => return other,
        }
    }
    match (pa, pb) {
        (None, None) => Ordering::Equal,
        (None, Some(_)) => Ordering::Greater,
        (Some(_), None) => Ordering::Less,
        (Some(pa), Some(pb)) => {
            let (ia, ib): (Vec<&str>, Vec<&str>) = (pa.split('.').collect(), pb.split('.').collect());
            for (x, y) in ia.iter().zip(&ib) {
                let order = match (x.parse::<u64>(), y.parse::<u64>()) {
                    (Ok(x), Ok(y)) => x.cmp(&y),
                    (Ok(_), Err(_)) => Ordering::Less,
                    (Err(_), Ok(_)) => Ordering::Greater,
                    _ => x.cmp(y),
                };
                if order != Ordering::Equal {
                    return order;
                }
            }
            ia.len().cmp(&ib.len())
        }
    }
}

/// Normalizes a user-picked install folder so picking `D:\Games` doesn't dump loose executables into it.
pub fn normalize_picked_dir(picked: &Path) -> PathBuf {
    let already_named = picked.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.eq_ignore_ascii_case(APP_NAME));
    if already_named || picked.join(APP_EXE).is_file() {
        return picked.to_path_buf();
    }
    let is_empty = fs::read_dir(picked).map(|mut entries| entries.next().is_none()).unwrap_or(true);
    if is_empty {
        picked.to_path_buf()
    } else {
        picked.join(APP_NAME)
    }
}

/// Default per-user install folder: `%LOCALAPPDATA%\Quiver Launcher`.
pub fn default_install_dir() -> PathBuf {
    #[cfg(windows)]
    if let Some(local) = known_folder_local_appdata() {
        return local.join(APP_NAME);
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        return PathBuf::from(local).join(APP_NAME);
    }
    PathBuf::from(r"C:\Quiver Launcher")
}

/// Detects an existing Quiver Launcher installation (from either this installer or legacy NSIS).
pub fn detect_existing() -> Option<ExistingInstall> {
    #[cfg(windows)]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);

        // 1. Standard Add/Remove Programs entry (used by both our installer and Tauri's NSIS).
        if let Ok(key) = hkcu.open_subkey(UNINSTALL_KEY) {
            let version = key.get_value::<String, _>("DisplayVersion").ok();
            let dir = key.get_value::<String, _>("InstallLocation").ok().map(|s| PathBuf::from(s.trim().trim_matches('"'))).or_else(|| {
                key.get_value::<String, _>("UninstallString").ok().and_then(|s| extract_exe_path(&s)).and_then(|p| p.parent().map(Path::to_path_buf))
            });
            if let Some(dir) = dir.filter(|d| is_existing_install_dir(d)) {
                return Some(ExistingInstall { dir, version });
            }
        }

        // 2. Direct app keys (ours or legacy Tauri NSIS).
        for subkey in [APP_KEY, LEGACY_NSIS_KEY] {
            if let Ok(key) = hkcu.open_subkey(subkey) {
                let version = key.get_value::<String, _>("Version").ok();
                let dir = key
                    .get_value::<String, _>("")
                    .ok()
                    .or_else(|| key.get_value::<String, _>("InstallDir").ok())
                    .map(|s| PathBuf::from(s.trim().trim_matches('"')));
                if let Some(dir) = dir.filter(|d| is_existing_install_dir(d)) {
                    return Some(ExistingInstall { dir, version });
                }
            }
        }
    }

    // 3. Fallback: check default %LOCALAPPDATA%\Quiver Launcher folder.
    let def = default_install_dir();
    if is_existing_install_dir(&def) {
        return Some(ExistingInstall { dir: def, version: None });
    }

    None
}

fn is_existing_install_dir(dir: &Path) -> bool {
    dir.join(APP_EXE).is_file() || dir.join(UNINSTALL_EXE).is_file()
}

/// Extracts the leading executable path from a Windows command string (quoted or unquoted).
pub fn extract_exe_path(command: &str) -> Option<PathBuf> {
    let s = command.trim();
    let exe = match s.strip_prefix('"') {
        Some(rest) => rest.split('"').next()?,
        None => s.split_whitespace().next()?,
    };
    (!exe.is_empty()).then(|| PathBuf::from(exe))
}

/// Atomically writes `bytes` to `target` with retries in case an old process or AV scanner briefly holds a handle.
pub fn write_file_atomic(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target.parent().ok_or_else(|| format!("Invalid target path: {}", target.display()))?;
    fs::create_dir_all(parent).map_err(|e| format!("Couldn't create folder {}: {e}", parent.display()))?;

    let name = target.file_name().ok_or("Missing file name")?.to_string_lossy();
    let incoming = parent.join(format!("{name}.new"));
    let old = parent.join(format!("{name}.old"));

    fs::write(&incoming, bytes).map_err(|e| format!("Couldn't write {}: {e}", incoming.display()))?;

    let mut last_err = None;
    for attempt in 0..12 {
        let _ = fs::remove_file(&old);
        let moved_old = if target.exists() {
            match fs::rename(target, &old) {
                Ok(()) => true,
                Err(e) => {
                    last_err = Some(e);
                    std::thread::sleep(std::time::Duration::from_millis(150 + attempt * 50));
                    continue;
                }
            }
        } else {
            false
        };

        match fs::rename(&incoming, target) {
            Ok(()) => {
                let _ = fs::remove_file(&old);
                return Ok(());
            }
            Err(e) => {
                if moved_old {
                    let _ = fs::rename(&old, target);
                }
                last_err = Some(e);
                std::thread::sleep(std::time::Duration::from_millis(150 + attempt * 50));
            }
        }
    }

    let _ = fs::remove_file(&incoming);
    let err = last_err.map(|e| e.to_string()).unwrap_or_else(|| "file is in use".into());
    Err(format!("Couldn't replace {}. Make sure Quiver Launcher isn't running ({err}).", target.display()))
}

/// Performs a full install or update into `install_dir`.
pub fn perform_install(install_dir: &Path, mut on_progress: impl FnMut(Progress)) -> Result<(), String> {
    on_progress(Progress::new(10, "Closing Quiver Launcher…", install_dir.to_string_lossy()));
    #[cfg(windows)]
    stop_running_launcher(install_dir);

    on_progress(Progress::new(20, "Unpacking Quiver Launcher…", install_dir.to_string_lossy()));
    let app_bytes = crate::payload::decompress_app(|done, total| {
        if let Some(share) = done.saturating_mul(45).checked_div(total) {
            let pct = 20 + share as i32;
            on_progress(Progress::new(pct.min(65), "Unpacking Quiver Launcher…", install_dir.to_string_lossy()));
        }
    })?;

    on_progress(Progress::new(70, "Installing files…", install_dir.to_string_lossy()));
    let uninst_bytes = crate::payload::decompress_uninstaller()?;

    fs::create_dir_all(install_dir).map_err(|e| format!("Couldn't create {}: {e}", install_dir.display()))?;

    write_file_atomic(&install_dir.join(APP_EXE), &app_bytes)?;
    on_progress(Progress::new(82, "Installing files…", install_dir.to_string_lossy()));
    write_file_atomic(&install_dir.join(UNINSTALL_EXE), &uninst_bytes)?;

    on_progress(Progress::new(90, "Creating shortcuts…", install_dir.to_string_lossy()));
    #[cfg(windows)]
    {
        create_shortcuts(install_dir)?;
        let total_bytes = (app_bytes.len() + uninst_bytes.len()) as u64;
        register_install(install_dir, total_bytes)?;
        notify_shell();
    }

    on_progress(Progress::new(100, "Launching Quiver Launcher…", install_dir.to_string_lossy()));
    Ok(())
}

/// Removes Quiver Launcher executables, shortcuts, and registry entries without touching user games, saves, or settings.
pub fn perform_uninstall(install_dir: &Path, mut on_progress: impl FnMut(Progress)) -> Result<(), String> {
    on_progress(Progress::new(15, "Closing Quiver Launcher…", install_dir.to_string_lossy()));
    #[cfg(windows)]
    stop_running_launcher(install_dir);

    on_progress(Progress::new(45, "Removing application files…", install_dir.to_string_lossy()));

    for file in [APP_EXE, "quiver-launcher.exe.old", "quiver-launcher.exe.new", UNINSTALL_EXE, "uninstall.exe.old", "uninstall.exe.new"] {
        let path = install_dir.join(file);
        if path.exists() {
            remove_file_with_retry(&path)?;
        }
    }

    // Only remove the directory itself if it's now empty — never delete user files.
    let _ = fs::remove_dir(install_dir);

    on_progress(Progress::new(75, "Removing shortcuts and registration…", ""));
    #[cfg(windows)]
    {
        remove_shortcuts();
        unregister_install(install_dir);
        notify_shell();
    }

    on_progress(Progress::new(100, "Done", ""));
    Ok(())
}

fn remove_file_with_retry(path: &Path) -> Result<(), String> {
    let mut last_err = None;
    for attempt in 0..10 {
        match fs::remove_file(path) {
            Ok(()) => return Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => {
                last_err = Some(e);
                std::thread::sleep(std::time::Duration::from_millis(150 + attempt * 50));
            }
        }
    }
    Err(format!("Couldn't remove {} ({}).", path.display(), last_err.map(|e| e.to_string()).unwrap_or_default()))
}

/// Launches the installed `quiver-launcher.exe`.
pub fn launch_app(install_dir: &Path) -> Result<(), String> {
    let exe = install_dir.join(APP_EXE);
    let mut cmd = std::process::Command::new(&exe);
    cmd.current_dir(install_dir);
    cmd.spawn().map(|_| ()).map_err(|e| format!("Couldn't start {}: {e}", exe.display()))
}

// ============================================================================
// Windows-specific helpers (shortcuts, registry, process shutdown, folder picker)
// ============================================================================

#[cfg(windows)]
fn known_folder(id: &windows::core::GUID) -> Option<PathBuf> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{SHGetKnownFolderPath, KF_FLAG_DEFAULT};
    unsafe {
        let pwstr = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let text = pwstr.to_string().ok();
        CoTaskMemFree(Some(pwstr.as_ptr() as *const _));
        text.map(PathBuf::from)
    }
}

#[cfg(windows)]
fn known_folder_local_appdata() -> Option<PathBuf> {
    known_folder(&windows::Win32::UI::Shell::FOLDERID_LocalAppData)
}

#[cfg(windows)]
fn known_folder_programs() -> Option<PathBuf> {
    known_folder(&windows::Win32::UI::Shell::FOLDERID_Programs)
}

#[cfg(windows)]
fn known_folder_desktop() -> Option<PathBuf> {
    known_folder(&windows::Win32::UI::Shell::FOLDERID_Desktop)
}

#[cfg(windows)]
fn create_shortcuts(install_dir: &Path) -> Result<(), String> {
    let exe = install_dir.join(APP_EXE);

    if let Some(programs) = known_folder_programs() {
        let _ = fs::create_dir_all(&programs);
        // Remove legacy NSIS subfolder shortcut if present so Start Menu has no duplicate.
        let legacy_dir = programs.join(APP_NAME);
        let _ = fs::remove_file(legacy_dir.join(format!("{APP_NAME}.lnk")));
        let _ = fs::remove_dir(&legacy_dir);

        let start_lnk = programs.join(format!("{APP_NAME}.lnk"));
        write_lnk(&start_lnk, &exe, install_dir)?;
    }

    if let Some(desktop) = known_folder_desktop() {
        let _ = fs::create_dir_all(&desktop);
        let desktop_lnk = desktop.join(format!("{APP_NAME}.lnk"));
        write_lnk(&desktop_lnk, &exe, install_dir)?;
    }

    Ok(())
}

#[cfg(windows)]
fn write_lnk(lnk_path: &Path, exe: &Path, working_dir: &Path) -> Result<(), String> {
    let mut link = mslnk::ShellLink::new(exe).map_err(|e| format!("Couldn't create shortcut {}: {e}", lnk_path.display()))?;
    link.set_working_dir(Some(working_dir.to_string_lossy().into_owned()));
    link.set_name(Some(APP_NAME.to_string()));
    link.set_icon_location(Some(exe.to_string_lossy().into_owned()));
    link.create_lnk(lnk_path).map_err(|e| format!("Couldn't save shortcut {}: {e}", lnk_path.display()))
}

#[cfg(windows)]
fn remove_shortcuts() {
    if let Some(programs) = known_folder_programs() {
        let _ = fs::remove_file(programs.join(format!("{APP_NAME}.lnk")));
        let legacy_dir = programs.join(APP_NAME);
        let _ = fs::remove_file(legacy_dir.join(format!("{APP_NAME}.lnk")));
        let _ = fs::remove_dir(&legacy_dir);
    }
    if let Some(desktop) = known_folder_desktop() {
        let _ = fs::remove_file(desktop.join(format!("{APP_NAME}.lnk")));
    }
}

#[cfg(windows)]
fn register_install(install_dir: &Path, installed_bytes: u64) -> Result<(), String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let exe = install_dir.join(APP_EXE);
    let uninst = install_dir.join(UNINSTALL_EXE);
    let dir_str = install_dir.to_string_lossy().into_owned();
    let exe_str = exe.to_string_lossy().into_owned();
    let uninst_str = uninst.to_string_lossy().into_owned();

    // Add/Remove Programs (Installed Apps) entry.
    let (uninst_key, _) = hkcu.create_subkey(UNINSTALL_KEY).map_err(|e| format!("Couldn't register Quiver Launcher in Windows Settings: {e}"))?;
    let _ = uninst_key.set_value("DisplayName", &APP_NAME);
    let _ = uninst_key.set_value("DisplayVersion", &VERSION);
    let _ = uninst_key.set_value("Publisher", &PUBLISHER);
    let _ = uninst_key.set_value("URLInfoAbout", &URL_INFO);
    let _ = uninst_key.set_value("DisplayIcon", &format!("{exe_str},0"));
    let _ = uninst_key.set_value("InstallLocation", &dir_str);
    let _ = uninst_key.set_value("UninstallString", &format!("\"{uninst_str}\""));
    let _ = uninst_key.set_value("QuietUninstallString", &format!("\"{uninst_str}\" /S"));
    let kb = installed_bytes.div_ceil(1024).max(1) as u32;
    let _ = uninst_key.set_value("EstimatedSize", &kb);
    let _ = uninst_key.set_value("NoModify", &1u32);
    let _ = uninst_key.set_value("NoRepair", &1u32);

    // Direct install metadata key.
    if let Ok((app_key, _)) = hkcu.create_subkey(APP_KEY) {
        let _ = app_key.set_value("", &dir_str);
        let _ = app_key.set_value("InstallDir", &dir_str);
        let _ = app_key.set_value("Version", &VERSION);
    }

    // Register `quiverlauncher://` deep-link protocol.
    if let Ok((scheme, _)) = hkcu.create_subkey(SCHEME_KEY) {
        let _ = scheme.set_value("", &"URL:Quiver Launcher");
        let _ = scheme.set_value("URL Protocol", &"");
        if let Ok((icon, _)) = hkcu.create_subkey(format!(r"{SCHEME_KEY}\DefaultIcon")) {
            let _ = icon.set_value("", &format!("\"{exe_str}\",0"));
        }
        if let Ok((cmd, _)) = hkcu.create_subkey(format!(r"{SCHEME_KEY}\shell\open\command")) {
            let _ = cmd.set_value("", &format!("\"{exe_str}\" \"%1\""));
        }
    }

    // If "Start with Windows" was enabled for an older installed copy, keep it pointing at the new path.
    if let Ok(run) = hkcu.open_subkey_with_flags(RUN_KEY, winreg::enums::KEY_READ | winreg::enums::KEY_WRITE) {
        if let Ok(existing_run) = run.get_value::<String, _>(RUN_VALUE) {
            if existing_run.to_ascii_lowercase().contains(APP_EXE) {
                let _ = run.set_value(RUN_VALUE, &format!("\"{exe_str}\" --tray"));
            }
        }
    }

    Ok(())
}

#[cfg(windows)]
fn unregister_install(install_dir: &Path) {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let exe = install_dir.join(APP_EXE);

    let _ = hkcu.delete_subkey_all(UNINSTALL_KEY);
    let _ = hkcu.delete_subkey_all(APP_KEY);
    let _ = hkcu.delete_subkey_all(LEGACY_NSIS_KEY);

    // Remove `quiverlauncher://` handler only if it points to this installation (or a missing file).
    let remove_scheme = hkcu
        .open_subkey(format!(r"{SCHEME_KEY}\shell\open\command"))
        .and_then(|k| k.get_value::<String, _>(""))
        .ok()
        .and_then(|v| extract_exe_path(&v))
        .is_none_or(|p| paths_equal(&p, &exe) || !p.is_file());
    if remove_scheme {
        let _ = hkcu.delete_subkey_all(SCHEME_KEY);
    }

    // Remove "Start with Windows" Run entry if it points to this installation.
    if let Ok(run) = hkcu.open_subkey_with_flags(RUN_KEY, winreg::enums::KEY_READ | winreg::enums::KEY_WRITE) {
        if let Ok(val) = run.get_value::<String, _>(RUN_VALUE) {
            if extract_exe_path(&val).is_some_and(|p| paths_equal(&p, &exe) || !p.is_file()) {
                let _ = run.delete_value(RUN_VALUE);
            }
        }
    }
}

#[cfg(windows)]
fn paths_equal(a: &Path, b: &Path) -> bool {
    let norm = |p: &Path| p.to_string_lossy().trim().trim_end_matches(['\\', '/']).replace('/', "\\").to_ascii_lowercase();
    norm(a) == norm(b)
}

#[cfg(windows)]
fn notify_shell() {
    use windows_sys::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_IDLIST};
    unsafe {
        SHChangeNotify(SHCNE_ASSOCCHANGED as i32, SHCNF_IDLIST, std::ptr::null(), std::ptr::null());
    }
}

/// Gracefully closes (then terminates if hidden in tray) any running `quiver-launcher.exe` from `install_dir`.
#[cfg(windows)]
fn stop_running_launcher(install_dir: &Path) {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE, LPARAM, TRUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    use windows_sys::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, TerminateProcess, WaitForSingleObject, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE,
        PROCESS_TERMINATE,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindowThreadProcessId, PostMessageW, WM_CLOSE};

    let target_exe = install_dir.join(APP_EXE);

    let find_pids = || -> Vec<u32> {
        let mut pids = Vec::new();
        let snap = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
        if snap == INVALID_HANDLE_VALUE {
            return pids;
        }
        let mut entry: PROCESSENTRY32W = unsafe { std::mem::zeroed() };
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if unsafe { Process32FirstW(snap, &mut entry) } != 0 {
            loop {
                let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..len]);
                if name.eq_ignore_ascii_case(APP_EXE) {
                    let h = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, entry.th32ProcessID) };
                    if !h.is_null() {
                        let mut buf = [0u16; 1024];
                        let mut size = buf.len() as u32;
                        let ok = unsafe { QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut size) };
                        unsafe { CloseHandle(h) };
                        if ok != 0 {
                            let proc_path = PathBuf::from(String::from_utf16_lossy(&buf[..size as usize]));
                            if paths_equal(&proc_path, &target_exe) {
                                pids.push(entry.th32ProcessID);
                            }
                        }
                    }
                }
                if unsafe { Process32NextW(snap, &mut entry) } == 0 {
                    break;
                }
            }
        }
        unsafe { CloseHandle(snap) };
        pids
    };

    let pids = find_pids();
    if pids.is_empty() {
        return;
    }

    // First ask top-level windows to close politely (also gives a self-updating launcher time to finish exiting).
    unsafe extern "system" fn enum_proc(hwnd: windows_sys::Win32::Foundation::HWND, lparam: LPARAM) -> i32 {
        let pids = &*(lparam as *const Vec<u32>);
        let mut win_pid = 0u32;
        GetWindowThreadProcessId(hwnd, &mut win_pid);
        if pids.contains(&win_pid) {
            PostMessageW(hwnd, WM_CLOSE, 0, 0);
        }
        TRUE
    }
    unsafe {
        EnumWindows(Some(enum_proc), &pids as *const Vec<u32> as LPARAM);
    }

    // Wait up to 1.5s for graceful exit (covers both WM_CLOSE and self-update's `app.exit(0)`).
    for _ in 0..15 {
        if find_pids().is_empty() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }

    // If still alive (e.g. minimized to tray where CloseRequested hides instead of quitting), terminate cleanly.
    for pid in find_pids() {
        let h = unsafe { OpenProcess(PROCESS_TERMINATE | PROCESS_SYNCHRONIZE, 0, pid) };
        if !h.is_null() {
            unsafe {
                TerminateProcess(h, 0);
                WaitForSingleObject(h, 5000);
                CloseHandle(h);
            }
        }
    }
}

/// Opens the modern Windows folder picker dialog anchored to `owner_hwnd`.
#[cfg(windows)]
pub fn pick_folder(owner_hwnd: isize, initial_dir: &Path) -> Option<PathBuf> {
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
    use windows::Win32::UI::Shell::{
        FileOpenDialog, IFileOpenDialog, IShellItem, SHCreateItemFromParsingName, FOS_FORCEFILESYSTEM, FOS_PATHMUSTEXIST, FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
    };

    unsafe {
        let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).ok()?;
        let opts = dialog.GetOptions().ok()?;
        dialog.SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST).ok()?;
        dialog.SetTitle(&HSTRING::from("Choose install folder")).ok()?;

        // Walk up to the nearest existing directory for initial folder.
        let mut seed = initial_dir.to_path_buf();
        while !seed.is_dir() {
            if !seed.pop() {
                break;
            }
        }
        if seed.is_dir() {
            let wide = HSTRING::from(seed.as_os_str());
            if let Ok(item) = SHCreateItemFromParsingName::<PCWSTR, _, IShellItem>(PCWSTR(wide.as_ptr()), None) {
                let _ = dialog.SetFolder(&item);
            }
        }

        if dialog.Show(Some(HWND(owner_hwnd as *mut _))).is_err() {
            return None;
        }
        let result = dialog.GetResult().ok()?;
        let pwstr = result.GetDisplayName(SIGDN_FILESYSPATH).ok()?;
        let picked = pwstr.to_string().ok().map(PathBuf::from);
        windows::Win32::System::Com::CoTaskMemFree(Some(pwstr.as_ptr() as *const _));
        picked.map(|p| normalize_picked_dir(&p))
    }
}

/// When `uninstall.exe` runs directly from the install folder, copies itself to `%TEMP%`
/// and relaunches so the original `uninstall.exe` and install folder can be deleted cleanly.
#[cfg(windows)]
pub fn maybe_relocate_uninstaller(opts: &crate::cli::Options) -> Result<bool, String> {
    if opts.cleanup_self {
        return Ok(false);
    }
    let current = std::env::current_exe().map_err(|e| e.to_string())?;
    let Some(parent) = current.parent() else {
        return Ok(false);
    };
    let target_dir = opts.dir.clone().or_else(|| detect_existing().map(|e| e.dir)).unwrap_or_else(|| parent.to_path_buf());

    if !paths_equal(parent, &target_dir) {
        return Ok(false);
    }

    let temp_exe = std::env::temp_dir().join(format!("quiver-uninstall-{}.exe", std::process::id()));
    fs::copy(&current, &temp_exe).map_err(|e| format!("Couldn't prepare uninstaller: {e}"))?;

    let mut cmd = std::process::Command::new(&temp_exe);
    if opts.silent {
        cmd.arg("/S");
    }
    if opts.passive {
        cmd.arg("/P");
    }
    cmd.arg("--uninstall-from").arg(&target_dir).arg("--cleanup-self");
    cmd.spawn().map_err(|e| format!("Couldn't start uninstaller: {e}"))?;
    Ok(true)
}

/// Schedules deletion of the relocated temporary uninstaller executable after exit.
#[cfg(windows)]
pub fn schedule_self_delete() {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let script = format!("ping 127.0.0.1 -n 3 >NUL & del /F /Q \"{}\"", exe.to_string_lossy());
    let _ = std::process::Command::new("cmd.exe").args(["/C", &script]).creation_flags(CREATE_NO_WINDOW).spawn();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_versions_like_launcher() {
        assert_eq!(compare_versions("4.2.1", "4.2.1"), Ordering::Equal);
        assert_eq!(compare_versions("4.2.2", "4.2.1"), Ordering::Greater);
        assert_eq!(compare_versions("4.2.1", "4.2.1-alpha.1"), Ordering::Greater);
        assert_eq!(compare_versions("4.2.1-alpha.2", "4.2.1-alpha.10"), Ordering::Less);
    }

    #[test]
    fn normalizes_picked_directories_safely() {
        let tmp = tempfile::tempdir().unwrap();
        // Empty folder is used directly.
        let empty = tmp.path().join("MyQuiver");
        fs::create_dir_all(&empty).unwrap();
        assert_eq!(normalize_picked_dir(&empty), empty);

        // Non-empty folder without Quiver gets `\Quiver Launcher` appended.
        let games = tmp.path().join("Games");
        fs::create_dir_all(&games).unwrap();
        fs::write(games.join("other.txt"), "hi").unwrap();
        assert_eq!(normalize_picked_dir(&games), games.join("Quiver Launcher"));

        // Folder already named Quiver Launcher is kept as-is even if non-empty.
        let named = tmp.path().join("Quiver Launcher");
        fs::create_dir_all(&named).unwrap();
        fs::write(named.join("readme.txt"), "hi").unwrap();
        assert_eq!(normalize_picked_dir(&named), named);

        // Folder containing quiver-launcher.exe is kept as-is.
        let existing = tmp.path().join("Custom");
        fs::create_dir_all(&existing).unwrap();
        fs::write(existing.join(APP_EXE), "mz").unwrap();
        assert_eq!(normalize_picked_dir(&existing), existing);
    }

    #[test]
    fn writes_files_atomically_and_replaces_existing() {
        let tmp = tempfile::tempdir().unwrap();
        let target = tmp.path().join("quiver-launcher.exe");
        write_file_atomic(&target, b"v1").unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"v1");
        write_file_atomic(&target, b"v2-newer").unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"v2-newer");
        assert!(!tmp.path().join("quiver-launcher.exe.old").exists());
        assert!(!tmp.path().join("quiver-launcher.exe.new").exists());
    }

    #[test]
    fn picks_install_update_or_reinstall_mode() {
        assert_eq!(initial_mode(None), "install");
        assert_eq!(initial_mode(Some(&ExistingInstall { dir: PathBuf::from("C:\\Q"), version: Some(VERSION.to_string()) })), "reinstall");
        assert_eq!(initial_mode(Some(&ExistingInstall { dir: PathBuf::from("C:\\Q"), version: Some("4.0.0".to_string()) })), "update");
        assert_eq!(initial_mode(Some(&ExistingInstall { dir: PathBuf::from("C:\\Q"), version: None })), "update");
    }

    #[test]
    fn extracts_exe_from_uninstall_or_protocol_commands() {
        assert_eq!(
            extract_exe_path(r#""C:\Users\Me\AppData\Local\Quiver Launcher\uninstall.exe" /S"#),
            Some(PathBuf::from(r"C:\Users\Me\AppData\Local\Quiver Launcher\uninstall.exe"))
        );
        assert_eq!(extract_exe_path(r"C:\Quiver\quiver-launcher.exe %1"), Some(PathBuf::from(r"C:\Quiver\quiver-launcher.exe")));
    }
}
