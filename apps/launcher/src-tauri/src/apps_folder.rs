//! Where apps are installed: `apps` in the data folder unless the player
//! picked another folder, which `apps-folder.json` remembers. Changing it
//! moves the installed apps there first. An app's own folder in it can be
//! renamed too.
use serde::{Deserialize, Serialize};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::{move_journal, portable_paths};

const FILE: &str = "apps-folder.json";

#[derive(Serialize, Deserialize)]
struct Saved {
    path: String,
}

/// The apps folder: the one the player picked (absolute, or relative to the portable root / data folder), else `apps`
/// in the data folder.
pub fn current(data: &Path) -> PathBuf {
    fs::read(data.join(FILE))
        .ok()
        .and_then(|b| serde_json::from_slice::<Saved>(&b).ok())
        .and_then(|s| portable_paths::resolve_for_data(&s.path, data))
        .unwrap_or_else(|| data.join("apps"))
}

fn save(data: &Path, path: &Path) -> io::Result<()> {
    fs::create_dir_all(data)?;
    let temp = data.join(format!("{FILE}.tmp"));
    let stored = portable_paths::format_apps_folder(path, data);
    fs::write(&temp, serde_json::to_vec_pretty(&Saved { path: stored })?)?;
    fs::rename(temp, data.join(FILE))
}

/// An installed app to move: its folder in the apps folder (`folder`), or,
/// for one kept somewhere else (`dir`), as Quiver Launcher 3's are, that folder.
#[derive(Deserialize, Clone, Debug)]
pub struct App {
    pub id: String,
    pub folder: String,
    #[serde(default)]
    pub dir: Option<String>,
    /// The console folder it's in inside its apps folder ("N64"), which it keeps in the new one.
    #[serde(default)]
    pub group: Option<String>,
}

/// Where an app goes in `to`: its console folder there, if it's in one, else `to` itself. A group that isn't a plain
/// folder name is left out, so nothing goes outside `to`.
fn place(app: &App, to: &Path) -> PathBuf {
    let Some(group) = app.group.as_deref() else { return to.to_path_buf() };
    // A path with "/" (Ports/N64), each part a plain folder name, or it goes nowhere but `to`.
    let parts: Vec<&str> = group.split('/').collect();
    if parts.iter().any(|p| crate::install::plain_name(p).is_err()) {
        return to.to_path_buf();
    }
    parts.iter().fold(to.to_path_buf(), |path, part| path.join(part.trim()))
}

/// How far a move has got: `done` of `total` apps moved, and, while `folder`
/// copies to another drive, `copied` of its `size` bytes.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Moving {
    pub done: usize,
    pub total: usize,
    pub folder: String,
    pub copied: u64,
    pub size: u64,
}

/// Where an app is once it has moved: `dir`, its folder in the new place.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Moved {
    pub id: String,
    pub dir: String,
}

/// Apps from a moved apps folder found on disk at `folder`: `folder` itself (which may be a subfolder of what the
/// player picked, such as `Apps` inside a moved `Quiver Launcher` folder), and each matched app with its path there.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    pub folder: String,
    pub apps: Vec<Moved>,
}

/// A finished move.
#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Done {
    /// How many apps actually moved into `to`.
    pub moved: usize,
    /// The apps now in the apps folder under their own folder's name, which no longer need a `dir`.
    pub inside: Vec<String>,
    /// Old copies that moved safely but couldn't all be deleted (a file was in use): the player can delete them.
    pub left: Vec<String>,
    /// The apps that couldn't move, each still whole where it was, and why.
    pub failed: Vec<Failed>,
}

/// An app a move left where it was: its folder's name, and why it couldn't move.
#[derive(Serialize, Debug)]
pub struct Failed {
    pub folder: String,
    pub why: String,
}

/// What went wrong moving an app, in the player's words where Quiver knows them.
fn explain(e: &io::Error) -> String {
    match e.raw_os_error() {
        // ERROR_VIRUS_INFECTED, ERROR_VIRUS_DELETED: Microsoft Defender (or another antivirus) won't let a file be read.
        Some(225 | 226) if cfg!(windows) => {
            "Windows Security blocked one of its files as unwanted software. If you trust this app, allow the file in Windows Security's Protection history, then move it again".into()
        }
        // ERROR_SHARING_VIOLATION, ERROR_LOCK_VIOLATION
        Some(32 | 33) if cfg!(windows) => "one of its files is in use. Close it, and anything with its files open, then try again".into(),
        _ if e.kind() == io::ErrorKind::StorageFull => "the drive ran out of room".into(),
        _ if e.kind() == io::ErrorKind::PermissionDenied => format!("Quiver isn't allowed to read or write one of its files ({e})"),
        _ => e.to_string(),
    }
}

fn same(a: &Path, b: &Path) -> bool {
    a.canonicalize().ok().zip(b.canonicalize().ok()).is_some_and(|(a, b)| a == b) || a == b
}

/// The apps kept somewhere else that a move to `to` brings in: those still
/// there, and not already in `to`.
fn elsewhere<'a>(apps: &'a [App], to: &'a Path) -> impl Iterator<Item = (&'a App, PathBuf)> + 'a {
    apps.iter()
        .filter_map(|a| Some((a, PathBuf::from(a.dir.as_ref()?))))
        .filter(move |(a, dir)| dir.is_dir() && !dir.parent().is_some_and(|p| same(p, &place(a, to))))
}

/// Why apps can't move from `from` to `to`, if they can't.
pub fn refuse(from: &Path, to: &Path, apps: &[App]) -> Option<String> {
    if !to.is_absolute() {
        return Some("Choose a folder on this computer.".into());
    }
    let staying = same(from, to);
    if staying && elsewhere(apps, to).next().is_none() {
        return Some("Apps are already installed there.".into());
    }
    // A folder inside the apps folder is fine (its apps move in one level down), but never inside one app's own.
    if let Some(app) = apps.iter().filter(|a| a.dir.is_none()).find(|a| resolved(to).starts_with(resolved(&from.join(&a.folder)))) {
        return Some(format!("Choose a folder outside {}'s folder.", app.folder));
    }
    if let Some((app, _)) = elsewhere(apps, to).find(|(_, dir)| resolved(to).starts_with(resolved(dir))) {
        return Some(format!("Choose a folder outside {}'s folder.", app.folder));
    }
    let inside = apps.iter().filter(|a| a.dir.is_none()).map(|a| &a.folder);
    if let Some(taken) = inside.filter(|_| !staying).find(|f| from.join(f).exists() && to.join(f).exists()) {
        return Some(format!("That folder already has a folder named {taken}. Choose another folder, or move it out of the way first."));
    }
    if !writable(to) {
        return Some("Quiver can't save files in that folder. Choose another one.".into());
    }
    let copying: Vec<PathBuf> = sources(from, to, apps).into_iter().map(|(_, dir)| dir).filter(|dir| !same_drive(dir, to)).collect();
    short_of_space(&copying, to, free_space(to))
}

/// The folders a move to `to` takes: the apps folder's apps still there (unless it's staying where it is), then
/// those kept elsewhere, still there and not in `to` already.
fn sources<'a>(from: &Path, to: &'a Path, apps: &'a [App]) -> Vec<(&'a App, PathBuf)> {
    let inside = apps.iter().filter(|a| a.dir.is_none() && from.join(&a.folder).exists() && !same(from, to)).map(|a| (a, from.join(&a.folder)));
    inside.chain(elsewhere(apps, to)).collect()
}

/// Room kept free on the drive after a move, for the system and the apps' own saves.
const SPARE: u64 = 512 << 20;

/// Why `copying` (the folders that have to be copied, being on another drive) won't fit in `to` with `free` bytes
/// free, if they won't. Nothing to say when the free space isn't known: a copy that runs out stops and leaves the
/// original whole.
fn short_of_space(copying: &[PathBuf], to: &Path, free: Option<u64>) -> Option<String> {
    let free = free?;
    let needed = sizes_of(copying);
    if needed == 0 || needed + SPARE <= free {
        return None;
    }
    let drive = to.ancestors().last().unwrap_or(to).display().to_string();
    Some(format!(
        "There isn't enough space on {drive} for your apps: they need {}, and it has {} free. Free up some space, or choose another drive.",
        gigabytes(needed + SPARE),
        gigabytes(free)
    ))
}

fn gigabytes(bytes: u64) -> String {
    format!("{:.1} GB", bytes as f64 / (1u64 << 30) as f64)
}

/// Whether Quiver can make files in `to`, or in the nearest folder above it that exists, where it would make `to`.
/// A folder another account owns, a read-only drive, or one a sandbox (Flatpak) doesn't let it into fails here,
/// before anything moves, rather than at the first app.
fn writable(to: &Path) -> bool {
    let Some(at) = to.ancestors().find(|p| p.is_dir()) else { return false };
    let probe = at.join(format!(".quiver-write-check-{}", std::process::id()));
    let ok = fs::write(&probe, b"").is_ok();
    let _ = fs::remove_file(&probe);
    ok
}

/// Whether two paths are on the same drive, so moving between them is a rename, not a copy. When it can't be told,
/// they're taken to be on different drives, so the space for a copy is checked.
fn same_drive(a: &Path, b: &Path) -> bool {
    let existing = |p: &Path| p.ancestors().find(|p| p.exists()).map(Path::to_path_buf);
    let (Some(a), Some(b)) = (existing(a), existing(b)) else { return false };
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        matches!((fs::metadata(&a), fs::metadata(&b)), (Ok(x), Ok(y)) if x.dev() == y.dev())
    }
    #[cfg(windows)]
    {
        let root = |p: &Path| p.canonicalize().ok().and_then(|p| p.components().next().map(|c| c.as_os_str().to_ascii_lowercase()));
        matches!((root(&a), root(&b)), (Some(x), Some(y)) if x == y)
    }
    #[cfg(not(any(unix, windows)))]
    {
        false
    }
}

/// How an apps folder is now: whether it's there (a drive that isn't plugged in, or a folder renamed, isn't), and the
/// bytes free on its drive when it is.
#[derive(Serialize, Debug, PartialEq)]
pub struct FolderState {
    pub exists: bool,
    pub free: Option<u64>,
}

/// How each apps folder is now, in the order given.
pub fn states(paths: &[PathBuf]) -> Vec<FolderState> {
    paths
        .iter()
        .map(|p| {
            let exists = p.is_dir();
            FolderState { exists, free: if exists { free_space(p) } else { None } }
        })
        .collect()
}

/// The bytes free for this user on the drive `path` is on (or will be, for a folder not made yet), when the system
/// says.
pub fn free_space(path: &Path) -> Option<u64> {
    let at = path.ancestors().find(|p| p.exists())?;
    free_at(at)
}

#[cfg(windows)]
fn free_at(path: &Path) -> Option<u64> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
    let mut free = 0u64;
    // SAFETY: a nul-terminated path, and a u64 for the one answer asked for; the others are optional.
    let ok = unsafe { GetDiskFreeSpaceExW(wide.as_ptr(), &mut free, std::ptr::null_mut(), std::ptr::null_mut()) };
    (ok != 0).then_some(free)
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
fn free_at(path: &Path) -> Option<u64> {
    use std::os::unix::ffi::OsStrExt;
    let path = std::ffi::CString::new(path.as_os_str().as_bytes()).ok()?;
    // SAFETY: a nul-terminated path, and a statvfs for it to fill in.
    let mut stat: libc::statvfs = unsafe { std::mem::zeroed() };
    let ok = unsafe { libc::statvfs(path.as_ptr(), &mut stat) } == 0;
    ok.then(|| stat.f_bavail as u64 * stat.f_frsize as u64)
}

#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
fn free_at(_: &Path) -> Option<u64> {
    None
}

/// The path as the file system names it, for a folder that doesn't exist yet
/// too: its nearest existing parent, resolved, with the rest added back. So
/// both sides of a comparison are written alike, as Windows' `\\?\` form or
/// its long names are once resolved.
pub fn resolved(path: &Path) -> PathBuf {
    let mut rest = vec![];
    let mut at = path;
    loop {
        if let Ok(found) = at.canonicalize() {
            return rest.iter().rev().fold(found, |path, part| path.join(part));
        }
        match (at.parent(), at.file_name()) {
            (Some(parent), Some(name)) => {
                rest.push(name.to_os_string());
                at = parent;
            }
            _ => return path.to_path_buf(),
        }
    }
}

/// A name for an app kept elsewhere in `to`: its own folder's name, unless
/// that's taken there or by another app moving, then with a number after it.
fn free_name(folder: &str, to: &Path, claimed: &[String]) -> String {
    let taken = |n: &str| to.join(n).exists() || claimed.iter().any(|c| c.eq_ignore_ascii_case(n));
    std::iter::once(folder.to_string()).chain((2..).map(|i| format!("{folder} {i}"))).find(|n| !taken(n)).unwrap()
}

/// The name an app kept elsewhere has on disk: its folder's own name (the player may have renamed it), else the
/// name the launcher knows it by.
fn own_name(app: &App, dir: &Path) -> String {
    dir.file_name().and_then(|n| n.to_str()).filter(|n| crate::install::plain_name(n).is_ok()).map_or_else(|| app.folder.clone(), str::to_string)
}

/// Whether `dir` is an existing folder with at least one entry in it.
fn has_entries(dir: &Path) -> bool {
    dir.is_dir() && fs::read_dir(dir).is_ok_and(|mut entries| entries.next().is_some())
}

/// System subfolders inside `root` (`Ports/<System>`, `Emulators`, `Tools`, `Standalone games`) that may hold apps
/// even when the install record has no `group` set yet (e.g. moved into a system folder or imported from 3.x).
fn system_subfolders(root: &Path) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    let ports = root.join("Ports");
    if let Ok(entries) = fs::read_dir(&ports) {
        let mut consoles: Vec<PathBuf> = entries.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
        consoles.sort();
        dirs.extend(consoles);
    }
    for name in ["Emulators", "Tools", "Standalone games"] {
        let dir = root.join(name);
        if dir.is_dir() {
            dirs.push(dir);
        }
    }
    dirs
}

/// The apps from `apps` whose folder already sits in `root` (in their console folder there if grouped, directly in
/// `root`, or inside one of `root`'s system subfolders), matched by the folder's own name on disk first, then by
/// `app.folder`.
fn match_in(root: &Path, apps: &[App]) -> Vec<Moved> {
    let extras = system_subfolders(root);
    let mut found = Vec::new();
    for app in apps {
        let mut names = Vec::with_capacity(2);
        if let Some(dir) = app.dir.as_deref() {
            let own = own_name(app, Path::new(dir));
            if crate::install::plain_name(&own).is_ok() {
                names.push(own);
            }
        }
        if crate::install::plain_name(&app.folder).is_ok() && !names.iter().any(|n| n.eq_ignore_ascii_case(&app.folder)) {
            names.push(app.folder.clone());
        }
        let grouped = place(app, root);
        let mut bases: Vec<&Path> = if grouped != root { vec![grouped.as_path(), root] } else { vec![root] };
        for sub in &extras {
            if !bases.contains(&sub.as_path()) {
                bases.push(sub.as_path());
            }
        }
        let matched = bases.into_iter().find_map(|base| names.iter().map(|name| base.join(name)).find(|cand| has_entries(cand)));
        if let Some(dir) = matched {
            found.push(Moved { id: app.id.clone(), dir: dir.to_string_lossy().into() });
        }
    }
    found
}

/// The ids of installed apps in `apps` whose recorded folder isn't on disk (in `apps_dir`, or at `app.dir`).
pub fn missing(apps_dir: &Path, apps: &[App]) -> Vec<String> {
    apps.iter()
        .filter(|app| {
            let dir = app.dir.as_deref().map(PathBuf::from).unwrap_or_else(|| apps_dir.join(&app.folder));
            !dir.is_dir()
        })
        .map(|app| app.id.clone())
        .collect()
}

/// Looks in `to` for apps from an apps folder the player moved by hand (or whose drive letter changed). If none are
/// directly in `to`, also checks a subfolder named `from_name` (the old folder's own name), `Apps`/`apps`, or
/// `data/apps` inside `to`, in case the player picked the parent folder (such as `Quiver Launcher` instead of
/// `Quiver Launcher\Apps` or a portable `QuiverLauncher` root instead of `QuiverLauncher\data\apps`).
pub fn find_in(to: &Path, from_name: Option<&str>, apps: &[App]) -> Found {
    if !to.is_dir() {
        return Found { folder: to.to_string_lossy().into(), apps: Vec::new() };
    }
    let direct = match_in(to, apps);
    if !direct.is_empty() {
        return Found { folder: to.to_string_lossy().into(), apps: direct };
    }
    let mut subs: Vec<PathBuf> = Vec::with_capacity(4);
    for candidate in [from_name, Some("Apps"), Some("apps")].into_iter().flatten() {
        let seen = |p: &Path| p.to_str().is_some_and(|s| if cfg!(windows) { s.eq_ignore_ascii_case(candidate) } else { s == candidate });
        if crate::install::plain_name(candidate).is_ok() && !subs.iter().any(|p| seen(p)) {
            subs.push(PathBuf::from(candidate));
        }
    }
    subs.push(PathBuf::from("data").join("apps"));
    for sub in subs {
        let dir = to.join(&sub);
        if dir.is_dir() {
            let nested = match_in(&dir, apps);
            if !nested.is_empty() {
                return Found { folder: dir.to_string_lossy().into(), apps: nested };
            }
        }
    }
    Found { folder: to.to_string_lossy().into(), apps: Vec::new() }
}

/// Moves the installed apps into `to` and makes it the apps folder: those in
/// the apps folder (`from`), and those kept somewhere else, such as Quiver
/// Launcher 3's, which come in beside them. `moved` hears each app's new
/// folder as soon as it's there, so the launcher always knows where each one
/// is, whatever happens after.
///
/// No app's files are ever at risk: one moves in a single step on the same
/// drive, else it's copied, the copy checked against the original, and only
/// then the original deleted. Stops at the first app that can't move, which
/// stays as it was; those moved before it play from their new folder, and
/// the apps folder stays `from`.
pub fn move_apps(data: &Path, from: &Path, to: &Path, apps: &[App], progress: impl Fn(Moving), moved: impl Fn(Moved)) -> Result<Done, String> {
    if let Some(why) = refuse(from, to, apps) {
        return Err(why);
    }
    fs::create_dir_all(to).map_err(|e| format!("Couldn't use that folder: {e}"))?;
    let staying = same(from, to);
    if !writable(to) {
        return Err("Quiver can't save files in that folder. Choose another one.".into());
    }
    let mut claimed: Vec<String> = apps.iter().filter(|a| a.dir.is_none()).map(|a| a.folder.clone()).collect();
    let mut plan: Vec<(&App, PathBuf, String)> = vec![];
    for (app, dir) in sources(from, to, apps) {
        // A folder two entries share goes once, with the first: the second would find it gone.
        if plan.iter().any(|(_, planned, _)| same(planned, &dir)) {
            continue;
        }
        // The apps folder's own keep their names, which nothing in `to` has (`refuse`). One kept elsewhere keeps the
        // name its folder has there, which the player may have chosen, with a number after it if that's taken.
        let name = if app.dir.is_none() { app.folder.clone() } else { free_name(&own_name(app, &dir), &place(app, to), &claimed) };
        claimed.push(name.clone());
        plan.push((app, dir, name));
    }
    let total = plan.len();
    let mut done = Done::default();
    for (i, (app, old, name)) in plan.iter().enumerate() {
        progress(Moving { done: i, total, folder: name.clone(), copied: 0, size: 0 });
        let new = place(app, to).join(name);
        let record = Record { in_apps: true, group: app.group.clone() };
        let result = fs::create_dir_all(place(app, to)).map_err(|e| explain(&e)).and_then(|_| {
            move_recorded(data, &app.id, old, &new, &record, |copied, size| progress(Moving { done: i, total, folder: name.clone(), copied, size }))
        });
        match result {
            Ok(()) => {
                done.moved += 1;
                moved(Moved { id: app.id.clone(), dir: new.to_string_lossy().into() });
                // One in a console folder keeps its own path, and its group.
                if *name == app.folder && app.group.is_none() {
                    done.inside.push(app.id.clone());
                }
            }
            // Each app moves on its own, so one that can't (a file blocked or in use) stays whole where it was and
            // the rest carry on. One of the apps folder's own goes on playing from the old folder, as one kept
            // elsewhere does, since the apps folder becomes the new one.
            Err(why) => {
                if app.dir.is_none() && !staying {
                    moved(Moved { id: app.id.clone(), dir: old.to_string_lossy().into() });
                }
                done.failed.push(Failed { folder: name.clone(), why });
            }
        }
    }
    if !staying {
        // Downloads under way are never moved; a stale staging folder is just left out.
        let _ = fs::remove_dir_all(from.join(".staging"));
        save(data, to).map_err(|e| e.to_string())?;
    }
    progress(Moving { done: total, total, folder: String::new(), copied: 0, size: 0 });
    Ok(done)
}

/// Where one app is once moved: its folder there, and any of the old copy left to delete.
#[derive(Serialize, Debug)]
pub struct AppMoved {
    pub dir: String,
    pub left: Option<String>,
}

/// Moves one app's folder `from` into the folder `to`, under `folder` (or "folder 2" when that's taken there), the
/// same safe way the apps folder moves: checked for room and a place it can save in first, then copied and checked
/// before the old copy goes. `progress` hears the bytes copied, of the app's size.
pub fn move_app(data: &Path, id: &str, from: &Path, to: &Path, folder: &str, record: &Record, progress: impl Fn(u64, u64)) -> Result<AppMoved, String> {
    if !to.is_absolute() {
        return Err("Choose a folder on this computer.".into());
    }
    if !from.is_dir() {
        return Err("This app's folder isn't there any more.".into());
    }
    if from.parent().is_some_and(|p| same(p, to)) {
        return Err("It's already in that folder.".into());
    }
    if resolved(to).starts_with(resolved(from)) {
        return Err("Choose a folder outside the app's own folder.".into());
    }
    if !writable(to) {
        return Err("Quiver can't save files in that folder. Choose another one.".into());
    }
    if !same_drive(from, to) {
        if let Some(why) = short_of_space(&[from.to_path_buf()], to, free_space(to)) {
            return Err(why);
        }
    }
    fs::create_dir_all(to).map_err(|e| format!("Couldn't use that folder: {}", explain(&e)))?;
    let new = to.join(free_name(folder, to, &[]));
    move_recorded(data, id, from, &new, record, progress).map_err(|why| format!("Couldn't move it: {why}. It's still where it was, with all its files."))?;
    Ok(AppMoved { dir: new.to_string_lossy().into(), left: None })
}

/// How an app is recorded in its new place: in an apps folder, and in which console folder there.
#[derive(Default, Clone, Debug)]
pub struct Record {
    pub in_apps: bool,
    pub group: Option<String>,
}

/// Where a move sets an app's old copy aside until its new place is recorded: a name beside it nothing has.
fn retired_for(old: &Path) -> PathBuf {
    let name = old.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let mut retired = old.with_file_name(format!(".{name}.quiver-moved"));
    let mut n = 2;
    while retired.exists() {
        retired = old.with_file_name(format!(".{name}.quiver-moved-{n}"));
        n += 1;
    }
    retired
}

/// `move_one`, written down first (move_journal.rs): the launcher can't lose track of the app, whenever it stops.
fn move_recorded(data: &Path, id: &str, old: &Path, new: &Path, record: &Record, progress: impl Fn(u64, u64)) -> Result<(), String> {
    let retired = retired_for(old);
    let entry =
        move_journal::Entry { id: id.into(), from: old.into(), to: new.into(), retired: retired.clone(), in_apps: record.in_apps, group: record.group.clone() };
    move_journal::begin(data, entry)?;
    move_one(old, new, &retired, progress).inspect_err(|_| move_journal::cancel(data, id))
}

/// Moves a folder from `old` to `new`, which mustn't exist yet. On the same
/// drive that's one rename. Across drives it's copied into a folder beside
/// `new`, the copy checked file by file against the original, then named
/// `new`, and only then the original set aside as `retired`, to delete once
/// the app's recorded in its new place. Until then nothing of the original is
/// touched, so any failure leaves it whole (and removes the copy).
fn move_one(old: &Path, new: &Path, retired: &Path, progress: impl Fn(u64, u64)) -> Result<(), String> {
    if new.exists() {
        return Err("there's already a folder of its name there".into());
    }
    if fs::rename(old, new).is_ok() {
        return Ok(());
    }
    move_by_copy(old, new, retired, progress)
}

/// `move_one` where a rename can't do it: another drive, or a file in use.
fn move_by_copy(old: &Path, new: &Path, retired: &Path, progress: impl Fn(u64, u64)) -> Result<(), String> {
    let name = new.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let copying = new.with_file_name(format!(".{name}.quiver-moving"));
    // A copy that a move before this one left unfinished.
    if copying.exists() {
        fs::remove_dir_all(&copying).map_err(|e| explain(&e))?;
    }
    let size = size_of(old).map_err(|e| explain(&e))?;
    // Told every 32 MB or so, and once it's all there: often enough for a bar to move smoothly.
    let (copied, told) = (std::cell::Cell::new(0u64), std::cell::Cell::new(0u64));
    let result = copy_counting(old, &copying, &|n| {
        copied.set(copied.get() + n);
        if copied.get() - told.get() >= 32 << 20 || copied.get() >= size {
            told.set(copied.get());
            progress(copied.get(), size);
        }
    })
    .map_err(|e| explain(&e))
    .and_then(|_| if same_files(old, &copying) { Ok(()) } else { Err("the copy didn't match the original".into()) })
    .and_then(|_| fs::rename(&copying, new).map_err(|e| explain(&e)));
    if let Err(e) = result {
        let _ = fs::remove_dir_all(&copying);
        return Err(e);
    }
    // A folder with a file open in it can't be renamed, so this tells whether it's in use before anything goes.
    if let Err(e) = fs::rename(old, retired) {
        let _ = fs::remove_dir_all(new);
        return Err(format!("its files are in use ({e}). Close it, and anything with its files open, then try again"));
    }
    Ok(())
}

/// The bytes in several folders' files, leaving out any that can't be read. A library's worth of apps is hundreds of
/// thousands of files, so a few folders are measured at a time: the wait is the drive's, not the processor's.
fn sizes_of(dirs: &[PathBuf]) -> u64 {
    use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
    let (next, total) = (AtomicUsize::new(0), AtomicU64::new(0));
    std::thread::scope(|scope| {
        for _ in 0..dirs.len().min(8) {
            scope.spawn(|| {
                while let Some(dir) = dirs.get(next.fetch_add(1, Ordering::Relaxed)) {
                    total.fetch_add(size_of(dir).unwrap_or(0), Ordering::Relaxed);
                }
            });
        }
    });
    total.into_inner()
}

/// The bytes in a folder's files. A link copied as a link (on Unix) adds none, as copying it counts none.
fn size_of(dir: &Path) -> io::Result<u64> {
    let mut size = 0;
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let meta = listed(&entry)?;
        size += if meta.is_dir() {
            size_of(&entry.path())?
        } else if meta.file_type().is_symlink() {
            0
        } else {
            meta.len()
        };
    }
    Ok(size)
}

/// An entry's details for measuring it, as a copy of it ends up (a link's own on Unix, where the copy is a link too,
/// else what it points at), from the folder's listing where that has them: Windows reads them with the names, so
/// measuring a folder doesn't open each of its files. A file still being written can read a little short there,
/// which a measure can stand and a check of a copy can't (`followed`).
fn listed(entry: &fs::DirEntry) -> io::Result<fs::Metadata> {
    if entry.file_type()?.is_symlink() && cfg!(not(unix)) {
        fs::metadata(entry.path())
    } else {
        entry.metadata()
    }
}

/// An entry's details as a copy of it ends up: a link's own on Unix, where the copy is a link too, else what it points at.
fn followed(path: &Path, kind: fs::FileType) -> io::Result<fs::Metadata> {
    if kind.is_symlink() && cfg!(not(unix)) {
        fs::metadata(path)
    } else {
        fs::symlink_metadata(path)
    }
}

/// Every file and folder in `dir`, by its path in it, with each file's size and link's target.
fn listing(dir: &Path, under: &Path, into: &mut Vec<(PathBuf, String)>) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let (path, rel) = (entry.path(), under.join(entry.file_name()));
        let meta = followed(&path, entry.file_type()?)?;
        if meta.is_symlink() {
            into.push((rel, format!("link {}", fs::read_link(&path)?.display())));
        } else if meta.is_dir() {
            into.push((rel.clone(), "folder".into()));
            listing(&path, &rel, into)?;
        } else {
            into.push((rel, format!("file {}", meta.len())));
        }
    }
    Ok(())
}

/// Whether two folders hold the same files and folders, each file the same size.
fn same_files(a: &Path, b: &Path) -> bool {
    let list = |d: &Path| {
        let mut l = vec![];
        listing(d, Path::new(""), &mut l).map(|_| {
            l.sort();
            l
        })
    };
    matches!((list(a), list(b)), (Ok(a), Ok(b)) if a == b)
}

/// Copies a folder, keeping symbolic links as links (on Unix) and each file's
/// permissions, with each file flushed to the drive; `copied` hears the bytes
/// as they go.
fn copy_counting(from: &Path, to: &Path, copied: &dyn Fn(u64)) -> io::Result<()> {
    use std::io::{Read, Write};
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let (src, dst) = (entry.path(), to.join(entry.file_name()));
        let kind = entry.file_type()?;
        if kind.is_dir() {
            copy_counting(&src, &dst, copied)?;
            continue;
        }
        #[cfg(unix)]
        if kind.is_symlink() {
            std::os::unix::fs::symlink(fs::read_link(&src)?, &dst)?;
            continue;
        }
        let (mut input, mut output) = (fs::File::open(&src)?, fs::File::create(&dst)?);
        let mut buffer = vec![0; 1 << 20];
        loop {
            let n = input.read(&mut buffer)?;
            if n == 0 {
                break;
            }
            output.write_all(&buffer[..n])?;
            copied(n as u64);
        }
        output.sync_all()?;
        fs::set_permissions(&dst, fs::metadata(&src)?.permissions())?;
    }
    Ok(())
}

/// Renames the app folder `old` to `to`, beside where it is, and its Proton
/// prefix in `proton` (named `prefix`, the app's folder name when it was made)
/// with it, so it keeps its Wine settings and saves. Never onto a folder that's
/// already there; a change of case alone is the same folder, so it goes ahead.
/// Fails with nothing changed.
pub fn rename(old: &Path, proton: &Path, prefix: &str, to: &str) -> Result<(), String> {
    let (Some(parent), Some(from)) = (old.parent(), old.file_name()) else {
        return Err("This app's folder can't be renamed.".into());
    };
    let from = from.to_string_lossy();
    let new = parent.join(to);
    if !old.is_dir() {
        return Err("This app's folder isn't there any more.".into());
    }
    let same = |a: &Path, b: &Path| a.canonicalize().ok().zip(b.canonicalize().ok()).is_some_and(|(a, b)| a == b);
    let (old_prefix, new_prefix) = (proton.join(prefix), proton.join(to));
    let prefix = prefix != to && old_prefix.is_dir();
    if from == to && !prefix {
        return Ok(());
    }
    if from != to && new.exists() && !same(old, &new) {
        return Err(format!("There's already a folder named {to} next to it. Choose another name."));
    }
    if prefix && new_prefix.exists() && !same(&old_prefix, &new_prefix) {
        return Err(format!("There's already a Proton folder named {to}. Choose another name."));
    }
    if from != to {
        fs::rename(old, &new).map_err(|e| format!("Couldn't rename {from}: {e}. Close the app, and anything with its files open, then try again."))?;
    }
    if prefix {
        if let Err(e) = fs::rename(&old_prefix, &new_prefix) {
            if from != to {
                let _ = fs::rename(&new, old);
            }
            return Err(format!("Couldn't rename {from}'s Proton folder: {e}. Close the app, then try again."));
        }
    }
    Ok(())
}

/// Removes a console folder whose apps all moved out (`folder`), if nothing's left in it, and the folder it was in
/// inside the apps folder `apps` ("Ports"), if that's empty too. Never the apps folder, a folder around it, or
/// anything with a file left in it; a console folder elsewhere goes, but never the folder it's in.
pub fn remove_empty(folder: &Path, apps: &Path) {
    let keep = |at: &Path| !at.is_absolute() || resolved(apps).starts_with(resolved(at));
    if keep(folder) || fs::remove_dir(folder).is_err() {
        return;
    }
    if let Some(parent) = folder.parent().filter(|p| !keep(p) && resolved(p).starts_with(resolved(apps))) {
        let _ = fs::remove_dir(parent);
    }
}

/// Removes the system folders in the apps folder with nothing in them, as sorting into system folders and changing
/// how they're named leave them (Ports/N64 once its apps are in Ports/Nintendo 64): each folder in Ports, then Ports
/// and the folders beside it, only ever an empty one.
pub fn remove_empty_system_folders(apps: &Path) {
    let ports = apps.join("Ports");
    if let Ok(entries) = fs::read_dir(&ports) {
        for entry in entries.flatten() {
            if entry.file_type().is_ok_and(|t| t.is_dir()) {
                let _ = fs::remove_dir(entry.path());
            }
        }
    }
    for name in ["Ports", "Emulators", "Tools", "Games"] {
        let _ = fs::remove_dir(apps.join(name));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn removes_only_empty_system_folders() {
        let root = tempfile::tempdir().unwrap();
        let apps = root.path().join("Apps");
        for dir in ["Ports/N64", "Ports/GBA", "Ports/Nintendo 64/sm64", "Emulators", "Tools/thing", "Game"] {
            fs::create_dir_all(apps.join(dir)).unwrap();
        }
        remove_empty_system_folders(&apps);
        assert!(!apps.join("Ports/N64").exists());
        assert!(!apps.join("Ports/GBA").exists());
        assert!(apps.join("Ports/Nintendo 64/sm64").is_dir());
        assert!(!apps.join("Emulators").exists());
        assert!(apps.join("Tools/thing").is_dir());
        // An app's own folder at the top, empty or not, is never one of them.
        assert!(apps.join("Game").is_dir());
        // Once Ports is empty, it goes too.
        fs::remove_dir_all(apps.join("Ports/Nintendo 64")).unwrap();
        remove_empty_system_folders(&apps);
        assert!(!apps.join("Ports").exists());
    }

    #[test]
    fn moves_installed_apps_and_remembers_the_folder() {
        let data = tempfile::tempdir().unwrap();
        let elsewhere = tempfile::tempdir().unwrap();
        let from = current(data.path());
        assert_eq!(from, data.path().join("apps"));
        fs::create_dir_all(from.join("Game/data")).unwrap();
        fs::write(from.join("Game/data/save.dat"), "saved").unwrap();
        fs::create_dir_all(from.join(".staging/x")).unwrap();
        let to = elsewhere.path().join("Games");
        let steps = std::cell::RefCell::new(vec![]);
        let moved = std::cell::RefCell::new(vec![]);
        let done = move_apps(
            data.path(),
            &from,
            &to,
            &[app("a", "Game"), app("b", "Gone")],
            |m| steps.borrow_mut().push((m.done, m.total)),
            |m| moved.borrow_mut().push((m.id, m.dir)),
        )
        .unwrap();
        assert_eq!(fs::read_to_string(to.join("Game/data/save.dat")).unwrap(), "saved");
        assert!(!from.join("Game").exists() && !from.join(".staging").exists());
        assert_eq!(current(data.path()), to);
        assert_eq!(steps.into_inner(), vec![(0, 1), (1, 1)]);
        assert_eq!(moved.into_inner(), vec![("a".to_string(), to.join("Game").to_string_lossy().into_owned())]);
        assert_eq!(done.inside, ["a"]);
    }

    #[test]
    fn moves_the_apps_into_a_folder_inside_the_apps_folder() {
        let data = tempfile::tempdir().unwrap();
        let from = current(data.path());
        fs::create_dir_all(from.join("Game")).unwrap();
        fs::write(from.join("Game/game.exe"), "game").unwrap();
        let to = from.join("Quiver");
        let done = move_apps(data.path(), &from, &to, &[app("a", "Game")], |_| {}, |_| {}).unwrap();
        assert_eq!(fs::read_to_string(to.join("Game/game.exe")).unwrap(), "game");
        assert!(!from.join("Game").exists());
        assert_eq!(current(data.path()), to);
        assert_eq!(done.inside, ["a"]);
        assert!(done.failed.is_empty());
    }

    fn app(id: &str, folder: &str) -> App {
        App { id: id.into(), folder: folder.into(), dir: None, group: None }
    }

    fn kept(id: &str, folder: &str, dir: &Path) -> App {
        App { id: id.into(), folder: folder.into(), dir: Some(dir.to_string_lossy().into()), group: None }
    }

    #[test]
    fn an_app_in_a_console_folder_keeps_it_in_the_new_apps_folder() {
        let data = tempfile::tempdir().unwrap();
        let elsewhere = tempfile::tempdir().unwrap();
        let from = current(data.path());
        fs::create_dir_all(from.join("Ports/N64/Game")).unwrap();
        fs::write(from.join("Ports/N64/Game/save.dat"), "saved").unwrap();
        fs::create_dir_all(from.join("Plain")).unwrap();
        let to = elsewhere.path().join("Games");
        let grouped = App { group: Some("Ports/N64".into()), ..kept("g", "Game", &from.join("Ports/N64/Game")) };
        let moved = std::cell::RefCell::new(vec![]);
        let done = move_apps(data.path(), &from, &to, &[app("p", "Plain"), grouped], |_| {}, |m| moved.borrow_mut().push((m.id, m.dir))).unwrap();
        assert_eq!(fs::read_to_string(to.join("Ports/N64/Game/save.dat")).unwrap(), "saved");
        assert!(to.join("Plain").is_dir() && !from.join("Ports/N64/Game").exists());
        assert!(moved.into_inner().contains(&("g".to_string(), to.join("Ports").join("N64").join("Game").to_string_lossy().into_owned())));
        // It keeps its path and console folder; only the plain one is the apps folder's own now.
        assert_eq!(done.inside, ["p"]);
        // A console folder that isn't a plain name goes nowhere outside \`to\`.
        for sneaky in ["../out", "Ports/..", "Ports\\..\\..", "/abs", "C:/x"] {
            assert_eq!(place(&App { group: Some(sneaky.into()), ..app("x", "X") }, &to), to, "{sneaky}");
        }
    }

    #[test]
    fn a_folder_two_entries_share_moves_once() {
        let data = tempfile::tempdir().unwrap();
        let q3 = tempfile::tempdir().unwrap();
        let shared = q3.path().join("Apps/YuGiOh");
        fs::create_dir_all(&shared).unwrap();
        fs::write(shared.join("save.dat"), "saved").unwrap();
        let to = current(data.path());
        fs::create_dir_all(&to).unwrap();
        let moved = std::cell::RefCell::new(vec![]);
        let done =
            move_apps(data.path(), &to, &to, &[kept("a", "YuGiOhRecomp", &shared), kept("b", "YuGiOh", &shared)], |_| {}, |m| moved.borrow_mut().push(m.id))
                .unwrap();
        assert_eq!(fs::read_to_string(to.join("YuGiOh/save.dat")).unwrap(), "saved");
        assert!(done.failed.is_empty(), "{:?}", done.failed);
        assert_eq!(moved.into_inner(), ["a"]);
    }

    #[test]
    fn brings_quiver_3_apps_in_beside_the_others_with_their_saves() {
        let data = tempfile::tempdir().unwrap();
        let v3 = tempfile::tempdir().unwrap();
        let from = current(data.path());
        fs::create_dir_all(from.join("sm64")).unwrap();
        // 3.x named its folders its own way, and they keep those names; one's name is taken by an app already here.
        fs::create_dir_all(v3.path().join("Apps/Zelda64Recomp/saves")).unwrap();
        fs::write(v3.path().join("Apps/Zelda64Recomp/saves/file1.sav"), "link").unwrap();
        fs::create_dir_all(v3.path().join("Apps/SM64")).unwrap();
        fs::write(v3.path().join("Apps/SM64/game.exe"), "mario").unwrap();
        let to = data.path().join("Games");
        let apps = [
            app("a", "sm64"),
            kept("z", "zelda", &v3.path().join("Apps/Zelda64Recomp")),
            kept("m", "sm64", &v3.path().join("Apps/SM64")),
            kept("gone", "x", &v3.path().join("Apps/Gone")),
        ];
        let steps = std::cell::RefCell::new(vec![]);
        let done = move_apps(data.path(), &from, &to, &apps, |m| steps.borrow_mut().push((m.done, m.total)), |_| {}).unwrap();
        assert_eq!(fs::read_to_string(to.join("Zelda64Recomp/saves/file1.sav")).unwrap(), "link");
        assert_eq!(fs::read_to_string(to.join("SM64 2/game.exe")).unwrap(), "mario");
        assert!(to.join("sm64").is_dir());
        assert!(!v3.path().join("Apps/Zelda64Recomp").exists() && !v3.path().join("Apps/SM64").exists());
        // Those under another name than the launcher's keep their own folder (`dir`).
        assert_eq!(done.inside, ["a"]);
        assert_eq!(steps.into_inner().last(), Some(&(3, 3)));
    }

    #[test]
    fn an_app_kept_elsewhere_keeps_the_folder_name_the_player_gave_it() {
        let data = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let from = current(data.path());
        fs::create_dir_all(&from).unwrap();
        // Renamed by the player from the launcher's own name for it.
        let renamed = other.path().join("Apps/AnimalCrossing-Tester");
        fs::create_dir_all(&renamed).unwrap();
        fs::write(renamed.join("save.dat"), "town").unwrap();
        // Two more renamed alike, whose name is taken in the new folder, and by each other.
        fs::create_dir_all(other.path().join("Apps/Mine")).unwrap();
        fs::create_dir_all(other.path().join("More/Mine")).unwrap();
        let to = data.path().join("Games");
        fs::create_dir_all(to.join("Mine")).unwrap();
        let apps = [
            kept("ac", "AnimalCrossing-AnimalCrossingPCPort", &renamed),
            kept("m1", "Game1", &other.path().join("Apps/Mine")),
            kept("m2", "Game2", &other.path().join("More/Mine")),
        ];
        let moved = std::cell::RefCell::new(vec![]);
        let done = move_apps(data.path(), &from, &to, &apps, |_| {}, |m| moved.borrow_mut().push((m.id, m.dir))).unwrap();
        assert!(done.failed.is_empty(), "{:?}", done.failed);
        assert_eq!(fs::read_to_string(to.join("AnimalCrossing-Tester/save.dat")).unwrap(), "town");
        assert!(!to.join("AnimalCrossing-AnimalCrossingPCPort").exists());
        assert!(to.join("Mine 2").is_dir() && to.join("Mine 3").is_dir());
        let at = |p: &str| to.join(p).to_string_lossy().into_owned();
        assert_eq!(moved.into_inner(), [("ac".into(), at("AnimalCrossing-Tester")), ("m1".into(), at("Mine 2")), ("m2".into(), at("Mine 3"))]);
        // Under a name other than the launcher's, each keeps its own folder (`dir`).
        assert!(done.inside.is_empty());
    }

    #[test]
    fn brings_quiver_3_apps_into_the_apps_folder_it_already_is() {
        let data = tempfile::tempdir().unwrap();
        let v3 = tempfile::tempdir().unwrap();
        let from = current(data.path());
        fs::create_dir_all(&from).unwrap();
        fs::create_dir_all(v3.path().join("Game")).unwrap();
        let apps = [kept("g", "Game", &v3.path().join("Game"))];
        assert!(refuse(&from, &from, &[]).is_some());
        assert!(refuse(&from, &from, &apps).is_none());
        let done = move_apps(data.path(), &from, &from, &apps, |_| {}, |_| {}).unwrap();
        assert!(from.join("Game").is_dir() && !v3.path().join("Game").exists());
        assert_eq!(done.inside, ["g"]);
        // Once there, there's nothing left to bring.
        assert!(refuse(&from, &from, &[kept("g", "Game", &from.join("Game"))]).is_some());
    }

    #[test]
    fn copies_across_drives_checks_the_copy_then_removes_the_original() {
        let root = tempfile::tempdir().unwrap();
        let old = root.path().join("Game");
        fs::create_dir_all(old.join("data/empty")).unwrap();
        fs::write(old.join("data/save.dat"), vec![7u8; 3 << 20]).unwrap();
        fs::write(old.join("game.exe"), "run").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink("data/save.dat", old.join("link")).unwrap();
        let copy = root.path().join("copy");
        let reports = std::cell::RefCell::new(vec![]);
        copy_counting(&old, &copy, &|n| reports.borrow_mut().push(n)).unwrap();
        assert!(same_files(&old, &copy));
        assert_eq!(reports.into_inner().iter().sum::<u64>(), (3 << 20) + 3);
        assert_eq!(size_of(&old).unwrap(), (3 << 20) + 3);
        // Several at once come to the same, and one that isn't there adds nothing.
        assert_eq!(sizes_of(&[old.clone(), old.clone(), old.join("missing")]), 2 * ((3 << 20) + 3));
        #[cfg(unix)]
        assert_eq!(fs::read_link(copy.join("link")).unwrap(), Path::new("data/save.dat"));
        // A file short, missing or extra: not the same.
        fs::write(copy.join("game.exe"), "ru").unwrap();
        assert!(!same_files(&old, &copy));
        fs::write(copy.join("game.exe"), "run").unwrap();
        fs::remove_dir(copy.join("data/empty")).unwrap();
        assert!(!same_files(&old, &copy));
        fs::create_dir(copy.join("data/empty")).unwrap();
        fs::write(copy.join("extra"), "").unwrap();
        assert!(!same_files(&old, &copy));
    }

    #[test]
    fn an_app_that_cant_move_stays_whole_where_it_was_and_the_rest_carry_on() {
        let data = tempfile::tempdir().unwrap();
        let from = current(data.path());
        for name in ["First", "Second", "Third"] {
            fs::create_dir_all(from.join(name)).unwrap();
        }
        fs::write(from.join("Second/save.dat"), "saved").unwrap();
        let to = data.path().join("Games");
        fs::create_dir_all(&to).unwrap();
        let moved = std::cell::RefCell::new(vec![]);
        // Something takes Second's name in the new folder once the move has begun.
        let done = move_apps(
            data.path(),
            &from,
            &to,
            &[app("1", "First"), app("2", "Second"), app("3", "Third")],
            |m| {
                if m.folder == "Second" && m.copied == 0 {
                    fs::create_dir_all(to.join("Second")).unwrap();
                }
            },
            |m| moved.borrow_mut().push((m.id, m.dir)),
        )
        .unwrap();
        assert_eq!(done.failed.len(), 1);
        assert_eq!(done.failed[0].folder, "Second");
        assert_eq!(fs::read_to_string(from.join("Second/save.dat")).unwrap(), "saved");
        assert!(to.join("First").is_dir() && to.join("Third").is_dir());
        assert_eq!(done.inside, ["1", "3"]);
        // The apps folder is the new one, and the app left behind plays from the old one.
        assert_eq!(current(data.path()), to);
        let second = from.join("Second").to_string_lossy().into_owned();
        assert!(moved.into_inner().contains(&("2".to_string(), second)));
    }

    #[test]
    fn says_in_plain_words_when_windows_security_blocks_a_file() {
        let blocked = explain(&io::Error::from_raw_os_error(225));
        if cfg!(windows) {
            assert!(blocked.contains("Windows Security"), "{blocked}");
        }
        assert!(explain(&io::Error::from(io::ErrorKind::StorageFull)).contains("ran out of room"));
    }

    #[test]
    fn refuses_the_same_folder_one_inside_it_or_a_name_already_taken() {
        let root = tempfile::tempdir().unwrap();
        let from = root.path().join("apps");
        fs::create_dir_all(from.join("Game")).unwrap();
        let folders = [app("g", "Game")];
        assert!(refuse(&from, &from, &folders).is_some());
        // A folder inside the apps folder is fine, but not one inside an app's own folder.
        assert!(refuse(&from, &from.join("More"), &folders).is_none());
        assert!(refuse(&from, &from.join("Game"), &folders).unwrap().contains("Game"));
        assert!(refuse(&from, &from.join("Game/More"), &folders).unwrap().contains("Game"));
        // Named another way (here through a link) while the new folder doesn't exist yet.
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(root.path(), root.path().join("link")).unwrap();
            assert!(refuse(&from, &root.path().join("link/apps/Game/More"), &folders).is_some());
        }
        assert!(refuse(&from, Path::new("relative"), &folders).is_some());
        let to = root.path().join("Games");
        assert!(refuse(&from, &to, &folders).is_none());
        fs::create_dir_all(to.join("Game")).unwrap();
        assert!(refuse(&from, &to, &folders).unwrap().contains("Game"));
        // Not into the folder of an app kept elsewhere, which would move into itself.
        fs::create_dir_all(root.path().join("v3/Apps/Zelda")).unwrap();
        let kept_apps = [kept("z", "zelda", &root.path().join("v3/Apps/Zelda"))];
        assert!(refuse(&from, &root.path().join("v3/Apps/Zelda/in"), &kept_apps).unwrap().contains("zelda"));
        assert!(refuse(&from, &root.path().join("v3"), &kept_apps).is_none());
    }

    #[test]
    fn renames_an_app_folder_and_its_proton_prefix() {
        let data = tempfile::tempdir().unwrap();
        let (apps, proton) = (data.path().join("apps"), data.path().join("proton"));
        fs::create_dir_all(apps.join("ssx3/data")).unwrap();
        fs::write(apps.join("ssx3/data/save.dat"), "saved").unwrap();
        fs::create_dir_all(proton.join("ssx3/pfx")).unwrap();
        rename(&apps.join("ssx3"), &proton, "ssx3", "SSX 3").unwrap();
        assert_eq!(fs::read_to_string(apps.join("SSX 3/data/save.dat")).unwrap(), "saved");
        assert!(proton.join("SSX 3/pfx").is_dir());
        assert!(!apps.join("ssx3").exists() && !proton.join("ssx3").exists());
        // No prefix (never run with Proton): only the folder.
        rename(&apps.join("SSX 3"), &proton, "SSX 3", "Racing").unwrap();
        assert!(apps.join("Racing/data").is_dir() && proton.join("Racing/pfx").is_dir());
        fs::remove_dir_all(proton.join("Racing")).unwrap();
        rename(&apps.join("Racing"), &proton, "Racing", "SSX").unwrap();
        assert!(apps.join("SSX/data").is_dir() && !proton.join("SSX").exists());
    }

    #[test]
    fn renames_a_located_folder_whose_name_isnt_its_prefix() {
        let data = tempfile::tempdir().unwrap();
        let proton = data.path().join("proton");
        let games = data.path().join("D/Games");
        fs::create_dir_all(games.join("Xenia Canary/content")).unwrap();
        fs::create_dir_all(proton.join("xenia-canary/pfx")).unwrap();
        rename(&games.join("Xenia Canary"), &proton, "xenia-canary", "Xenia").unwrap();
        assert!(games.join("Xenia/content").is_dir() && !games.join("Xenia Canary").exists());
        assert!(proton.join("Xenia/pfx").is_dir() && !proton.join("xenia-canary").exists());
        // Its folder already has the name: only the prefix follows it.
        fs::rename(proton.join("Xenia"), proton.join("old")).unwrap();
        rename(&games.join("Xenia"), &proton, "old", "Xenia").unwrap();
        assert!(games.join("Xenia/content").is_dir() && proton.join("Xenia/pfx").is_dir());
        // Never onto another folder beside it.
        fs::create_dir_all(games.join("Taken")).unwrap();
        assert!(rename(&games.join("Xenia"), &proton, "Xenia", "Taken").unwrap_err().contains("Taken"));
    }

    #[test]
    fn a_change_of_case_renames_the_same_folder() {
        let data = tempfile::tempdir().unwrap();
        let apps = data.path().join("apps");
        fs::create_dir_all(apps.join("ssx")).unwrap();
        rename(&apps.join("ssx"), &data.path().join("proton"), "ssx", "SSX").unwrap();
        let names: Vec<_> = fs::read_dir(&apps).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(names, ["SSX"]);
    }

    #[test]
    fn refuses_a_name_taken_or_a_folder_gone_and_changes_nothing() {
        let data = tempfile::tempdir().unwrap();
        let (apps, proton) = (data.path().join("apps"), data.path().join("proton"));
        fs::create_dir_all(apps.join("Game")).unwrap();
        fs::create_dir_all(apps.join("Other")).unwrap();
        assert!(rename(&apps.join("Game"), &proton, "Game", "Other").unwrap_err().contains("Other"));
        assert!(rename(&apps.join("Gone"), &proton, "Gone", "New").unwrap_err().contains("isn't there"));
        // Its prefix's new name is taken: the folder isn't renamed either.
        fs::create_dir_all(proton.join("Game")).unwrap();
        fs::create_dir_all(proton.join("New")).unwrap();
        assert!(rename(&apps.join("Game"), &proton, "Game", "New").unwrap_err().contains("Proton"));
        assert!(apps.join("Game").is_dir() && !apps.join("New").exists());
        rename(&apps.join("Game"), &proton, "Game", "Game").unwrap();
    }

    #[test]
    fn refuses_a_drive_without_room_for_what_has_to_be_copied() {
        let root = tempfile::tempdir().unwrap();
        let game = root.path().join("v3/Apps/Game");
        fs::create_dir_all(&game).unwrap();
        fs::write(game.join("data.bin"), vec![0u8; 1 << 20]).unwrap();
        let to = Path::new("D:\\Games");
        // 1 MB to copy, plus the room kept spare.
        assert!(short_of_space(&[game.clone()], to, Some(SPARE + (1 << 20))).is_none());
        let why = short_of_space(&[game.clone()], to, Some(SPARE)).unwrap();
        assert!(why.contains("0.5 GB free") && why.contains("need 0.5 GB"), "{why}");
        // Free space unknown, or nothing to copy (a move on the same drive is a rename): nothing to say.
        assert!(short_of_space(&[game], to, None).is_none());
        assert!(short_of_space(&[], to, Some(0)).is_none());
    }

    #[test]
    fn says_whether_each_apps_folder_is_there_and_its_room() {
        let root = tempfile::tempdir().unwrap();
        let gone = root.path().join("unplugged");
        let found = states(&[root.path().to_path_buf(), gone]);
        assert!(found[0].exists && found[0].free.is_some_and(|f| f > 0));
        assert_eq!(found[1], FolderState { exists: false, free: None });
    }

    #[test]
    fn switches_where_new_apps_go_moving_nothing() {
        let data = tempfile::tempdir().unwrap();
        let from = current(data.path());
        fs::create_dir_all(from.join("Game")).unwrap();
        let to = data.path().join("Games");
        // The launcher has recorded Game where it is first, so nothing is asked to move.
        let done = move_apps(data.path(), &from, &to, &[], |_| {}, |_| {}).unwrap();
        assert!(done.inside.is_empty() && done.failed.is_empty());
        assert_eq!(current(data.path()), to);
        assert!(from.join("Game").is_dir());
        // One inside the folder it was too, its apps staying where they are around it.
        fs::create_dir_all(to.join("Kept")).unwrap();
        move_apps(data.path(), &to, &to.join("More"), &[], |_| {}, |_| {}).unwrap();
        assert_eq!(current(data.path()), to.join("More"));
        assert!(to.join("Kept").is_dir());
    }

    #[test]
    fn moves_one_app_beside_whatever_is_there_and_refuses_where_it_cant_go() {
        let root = tempfile::tempdir().unwrap();
        let from = root.path().join("apps/Game");
        fs::create_dir_all(from.join("data")).unwrap();
        fs::write(from.join("data/save.dat"), "saved").unwrap();
        let to = root.path().join("N64");
        fs::create_dir_all(to.join("Game")).unwrap();
        fs::write(to.join("Game/theirs.txt"), "the player's").unwrap();
        // Not into its own folder, nor where it already is.
        let (data, record) = (root.path().join("data"), Record::default());
        assert!(move_app(&data, "g", &from, &from.join("inside"), "Game", &record, |_, _| {}).is_err());
        assert!(move_app(&data, "g", &from, &root.path().join("apps"), "Game", &record, |_, _| {}).is_err());
        assert!(move_app(&data, "g", &from, Path::new("relative"), "Game", &record, |_, _| {}).is_err());
        let moved = move_app(&data, "g", &from, &to, "Game", &record, |_, _| {}).unwrap();
        assert_eq!(PathBuf::from(&moved.dir), to.join("Game 2"));
        assert!(moved.left.is_none() && !from.exists());
        // Written down till the launcher records it there.
        let installs = serde_json::json!({ "g": { "folder": "Game", "dir": to.join("Game 2") } });
        assert!(data.join("moves.json").is_file());
        move_journal::recorded(&data, &installs, &root.path().join("apps"));
        assert!(!data.join("moves.json").exists());
        assert_eq!(fs::read_to_string(to.join("Game 2/data/save.dat")).unwrap(), "saved");
        assert_eq!(fs::read_to_string(to.join("Game/theirs.txt")).unwrap(), "the player's");
        // Gone: nothing to move.
        assert!(move_app(&data, "g", &from, &to, "Game", &record, |_, _| {}).is_err());
    }

    #[test]
    fn knows_the_free_space_and_drive_of_a_folder_not_made_yet() {
        let root = tempfile::tempdir().unwrap();
        let later = root.path().join("not/made/yet");
        assert!(free_space(&later).is_some_and(|f| f > 0));
        assert!(same_drive(root.path(), &later));
        assert!(writable(&later));
        // Nothing was left behind by the check.
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 0);
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_folder_it_cant_save_in() {
        use std::os::unix::fs::PermissionsExt;
        let root = tempfile::tempdir().unwrap();
        let locked = root.path().join("locked");
        fs::create_dir(&locked).unwrap();
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o555)).unwrap();
        // Root can write anywhere, so this only says something for an ordinary account.
        if fs::write(locked.join("x"), "").is_err() {
            assert!(!writable(&locked.join("Games")));
            let from = root.path().join("apps");
            assert!(refuse(&from, &locked.join("Games"), &[]).unwrap().contains("can't save"));
        }
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
    }

    #[test]
    fn a_move_by_copy_ends_with_one_whole_copy_in_the_new_place() {
        let root = tempfile::tempdir().unwrap();
        let (old, new) = (root.path().join("v3/Game"), root.path().join("Games/Game"));
        fs::create_dir_all(old.join("saves")).unwrap();
        fs::write(old.join("saves/1.sav"), vec![1u8; 40 << 20]).unwrap();
        fs::create_dir_all(new.parent().unwrap()).unwrap();
        // An unfinished copy from a move that stopped part way is started over.
        fs::create_dir_all(root.path().join("Games/.Game.quiver-moving/stale")).unwrap();
        let reports = std::cell::RefCell::new(vec![]);
        let retired = retired_for(&old);
        move_by_copy(&old, &new, &retired, |c, s| reports.borrow_mut().push((c, s))).unwrap();
        assert_eq!(fs::metadata(new.join("saves/1.sav")).unwrap().len(), 40 << 20);
        assert!(!new.join("stale").exists() && !old.exists());
        let names: Vec<_> = fs::read_dir(root.path().join("Games")).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(names, ["Game"]);
        // The original's set aside whole, for deleting once the app's recorded in its new place.
        assert_eq!(retired, root.path().join("v3/.Game.quiver-moved"));
        assert_eq!(fs::metadata(retired.join("saves/1.sav")).unwrap().len(), 40 << 20);
        // One already there from before isn't in the way.
        assert_eq!(retired_for(&old), root.path().join("v3/.Game.quiver-moved-2"));
        // Reported now and then, not for every chunk, ending with all of it.
        let reports = reports.into_inner();
        assert!(reports.len() < 10, "{reports:?}");
        assert_eq!(reports.last(), Some(&(40 << 20, 40 << 20)));
    }

    #[test]
    fn a_move_by_copy_that_cant_finish_leaves_the_original_and_no_copy() {
        let root = tempfile::tempdir().unwrap();
        let (old, new) = (root.path().join("Game"), root.path().join("Games/Game"));
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join("save.dat"), "saved").unwrap();
        // The new place can't be written to: there's a file where its folder should go.
        fs::write(root.path().join("Games"), "").unwrap();
        assert!(move_by_copy(&old, &new, &retired_for(&old), |_, _| {}).is_err());
        assert_eq!(fs::read_to_string(old.join("save.dat")).unwrap(), "saved");
        assert!(!root.path().join(".Game.quiver-moved").exists());
    }

    /// Windows won't rename a folder with a file open in it: the copy goes, the original stays.
    #[cfg(windows)]
    #[test]
    fn a_move_by_copy_of_an_app_in_use_leaves_it_where_it_is() {
        let root = tempfile::tempdir().unwrap();
        let (old, new) = (root.path().join("Game"), root.path().join("Games/Game"));
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join("save.dat"), "saved").unwrap();
        fs::create_dir_all(root.path().join("Games")).unwrap();
        // Open as a game has its files: others may read it, not move or delete it.
        use std::os::windows::fs::OpenOptionsExt;
        let open = fs::OpenOptions::new().read(true).share_mode(1).open(old.join("save.dat")).unwrap();
        let err = move_by_copy(&old, &new, &retired_for(&old), |_, _| {}).unwrap_err();
        assert!(err.contains("in use"), "{err}");
        drop(open);
        assert_eq!(fs::read_to_string(old.join("save.dat")).unwrap(), "saved");
        assert!(!new.exists());
    }

    #[test]
    fn removes_an_emptied_console_folder_and_never_more() {
        let root = tempfile::tempdir().unwrap();
        let apps = root.path().join("apps");
        fs::create_dir_all(apps.join("Ports/N64")).unwrap();
        fs::create_dir_all(apps.join("Ports/SNES/Game")).unwrap();
        // Emptied: it goes, and Ports with it once that's empty too.
        remove_empty(&apps.join("Ports/N64"), &apps);
        assert!(!apps.join("Ports/N64").exists() && apps.join("Ports").is_dir());
        fs::remove_dir_all(apps.join("Ports/SNES")).unwrap();
        fs::create_dir_all(apps.join("Ports/GBA")).unwrap();
        remove_empty(&apps.join("Ports/GBA"), &apps);
        assert!(!apps.join("Ports").exists() && apps.is_dir());
        // An app still in it, the apps folder itself, or the folder around it: kept.
        fs::create_dir_all(apps.join("Emulators/Emu")).unwrap();
        remove_empty(&apps.join("Emulators"), &apps);
        assert!(apps.join("Emulators/Emu").is_dir());
        fs::remove_dir_all(apps.join("Emulators")).unwrap();
        remove_empty(&apps, &apps);
        remove_empty(root.path(), &apps);
        assert!(apps.is_dir());
        // One elsewhere goes, but never the folder it was in, empty or not.
        let elsewhere = root.path().join("drive/Nintendo 64");
        fs::create_dir_all(&elsewhere).unwrap();
        remove_empty(&elsewhere, &apps);
        assert!(!elsewhere.exists() && root.path().join("drive").is_dir());
    }

    #[test]
    fn finds_apps_in_a_moved_folder_including_v3_names_console_folders_and_parent_picks() {
        let root = tempfile::tempdir().unwrap();
        let moved_parent = root.path().join("Quiver Launcher");
        let moved = moved_parent.join("Apps");
        // Plain v4 app, 3.x-named app, console-grouped app, flattened console app, and an empty folder that shouldn't match.
        fs::create_dir_all(moved.join("sm64")).unwrap();
        fs::write(moved.join("sm64/.quiver-version"), "1.0.0").unwrap();
        fs::create_dir_all(moved.join("Zelda64Recomp")).unwrap();
        fs::write(moved.join("Zelda64Recomp/zelda.exe"), "bin").unwrap();
        fs::create_dir_all(moved.join("Ports/N64/Kart")).unwrap();
        fs::write(moved.join("Ports/N64/Kart/kart.exe"), "bin").unwrap();
        fs::create_dir_all(moved.join("Flat")).unwrap();
        fs::write(moved.join("Flat/flat.exe"), "bin").unwrap();
        fs::create_dir_all(moved.join("Empty")).unwrap();

        let apps = [
            app("plain", "sm64"),
            kept("v3", "zelda", Path::new("F:/Games/Quiver Launcher/Apps/Zelda64Recomp")),
            App { group: Some("Ports/N64".into()), ..kept("grouped", "kart", Path::new("F:/Games/Quiver Launcher/Apps/Ports/N64/Kart")) },
            App { group: Some("Ports/PS1".into()), ..kept("flattened", "Flat", Path::new("F:/Games/Quiver Launcher/Apps/Ports/PS1/Flat")) },
            app("empty", "Empty"),
            app("gone", "Gone"),
        ];

        // Directly picking the moved Apps folder finds all 4 non-empty apps.
        let direct = find_in(&moved, Some("Apps"), &apps);
        assert_eq!(direct.folder, moved.to_string_lossy());
        assert_eq!(
            direct.apps,
            vec![
                Moved { id: "plain".into(), dir: moved.join("sm64").to_string_lossy().into() },
                Moved { id: "v3".into(), dir: moved.join("Zelda64Recomp").to_string_lossy().into() },
                Moved { id: "grouped".into(), dir: moved.join("Ports").join("N64").join("Kart").to_string_lossy().into() },
                Moved { id: "flattened".into(), dir: moved.join("Flat").to_string_lossy().into() },
            ]
        );

        // Picking the parent folder (`Quiver Launcher`) descends into `Apps` and finds them all too.
        let via_parent = find_in(&moved_parent, Some("Apps"), &apps);
        assert_eq!(via_parent, direct);

        // Picking a portable root (`QuiverLauncher-win-4.0`) descends into `data/apps`.
        let portable_root = root.path().join("QuiverLauncher-win-4.0");
        let portable_apps = portable_root.join("data").join("apps");
        fs::create_dir_all(portable_apps.join("sm64")).unwrap();
        fs::write(portable_apps.join("sm64/game.exe"), "bin").unwrap();
        let via_portable = find_in(&portable_root, Some("Apps"), &apps);
        assert_eq!(via_portable.folder, portable_apps.to_string_lossy());
        assert_eq!(via_portable.apps, vec![Moved { id: "plain".into(), dir: portable_apps.join("sm64").to_string_lossy().into() }]);

        // An unrelated folder finds nothing.
        let unrelated = root.path().join("Other");
        fs::create_dir_all(&unrelated).unwrap();
        let none = find_in(&unrelated, Some("Apps"), &apps);
        assert_eq!(none.apps, vec![]);
    }

    #[test]
    fn find_in_discovers_ungrouped_apps_inside_system_subfolders() {
        let root = tempfile::tempdir().unwrap();
        let target = root.path().join("Apps");
        let n64 = target.join("Ports").join("N64").join("BanjoRecomp");
        let emu = target.join("Emulators").join("Dolphin");
        fs::create_dir_all(&n64).unwrap();
        fs::write(n64.join("game.exe"), "bin").unwrap();
        fs::create_dir_all(&emu).unwrap();
        fs::write(emu.join("dolphin.exe"), "bin").unwrap();

        let apps = [kept("banjo", "banjo", Path::new("F:/Old/Apps/BanjoRecomp")), app("dolphin", "Dolphin")];
        let found = find_in(&target, None, &apps);
        assert_eq!(found.folder, target.to_string_lossy());
        assert_eq!(
            found.apps,
            vec![Moved { id: "banjo".into(), dir: n64.to_string_lossy().into() }, Moved { id: "dolphin".into(), dir: emu.to_string_lossy().into() },]
        );
    }

    #[test]
    fn missing_reports_apps_whose_folders_are_gone_even_when_parent_exists() {
        let root = tempfile::tempdir().unwrap();
        let default_dir = root.path().join("apps");
        let old_dir = root.path().join("old-apps");
        fs::create_dir_all(default_dir.join("present-default")).unwrap();
        // old_dir exists on disk (now empty after moving its subfolders by hand).
        fs::create_dir_all(&old_dir).unwrap();
        let custom_present = root.path().join("custom/present-custom");
        fs::create_dir_all(&custom_present).unwrap();

        let apps = [
            app("p-def", "present-default"),
            app("m-def", "missing-default"),
            kept("p-cus", "present-custom", &custom_present),
            kept("m-old", "missing-old", &old_dir.join("MegaMan64-MegaMan64Precompiled")),
        ];
        assert_eq!(missing(&default_dir, &apps), vec!["m-def", "m-old"]);
    }

    #[test]
    fn move_apps_reports_zero_moved_when_source_folders_are_missing() {
        let data = tempfile::tempdir().unwrap();
        let to = tempfile::tempdir().unwrap();
        let from = data.path().join("missing-apps");
        let apps = [app("a", "GameA"), kept("b", "GameB", &from.join("GameB"))];
        let done = move_apps(data.path(), &from, to.path(), &apps, |_| {}, |_| {}).unwrap();
        assert_eq!(done.moved, 0);
        assert!(done.inside.is_empty());
        assert!(done.failed.is_empty());
    }

    #[test]
    fn portable_apps_folder_saves_relative_and_follows_moved_pack() {
        let tmp = tempfile::tempdir().unwrap();
        let pack_a = tmp.path().join("DriveE/Quiver");
        let data_a = pack_a.join("data");
        fs::create_dir_all(&data_a).unwrap();
        fs::write(pack_a.join("portable.txt"), "").unwrap();
        let apps_a = pack_a.join("Apps");
        fs::create_dir_all(&apps_a).unwrap();

        // Switching to a folder beside the portable exe writes a relative path in apps-folder.json.
        save(&data_a, &apps_a).unwrap();
        let raw: Saved = serde_json::from_slice(&fs::read(data_a.join(FILE)).unwrap()).unwrap();
        assert_eq!(raw.path, "./Apps");
        assert_eq!(current(&data_a), apps_a);

        // Moving the whole portable pack to a new location resolves ./Apps to the new location automatically.
        let pack_b = tmp.path().join("DriveG/Moved/Quiver");
        fs::create_dir_all(pack_b.parent().unwrap()).unwrap();
        fs::rename(&pack_a, &pack_b).unwrap();
        assert_eq!(current(&pack_b.join("data")), pack_b.join("Apps"));

        // Saving an apps folder outside the portable root keeps it absolute so moving Quiver won't break it.
        let external_apps = tmp.path().join("SharedExternalApps");
        fs::create_dir_all(&external_apps).unwrap();
        save(&pack_b.join("data"), &external_apps).unwrap();
        let raw_ext: Saved = serde_json::from_slice(&fs::read(pack_b.join("data").join(FILE)).unwrap()).unwrap();
        assert_eq!(PathBuf::from(&raw_ext.path), external_apps);
        assert_eq!(current(&pack_b.join("data")), external_apps);

        // Hand-edited relative paths ("../SharedApps") also resolve cleanly against the portable root.
        fs::write(pack_b.join("data").join(FILE), r#"{"path":"../SharedApps"}"#).unwrap();
        assert_eq!(current(&pack_b.join("data")), pack_b.parent().unwrap().join("SharedApps"));
    }
}
