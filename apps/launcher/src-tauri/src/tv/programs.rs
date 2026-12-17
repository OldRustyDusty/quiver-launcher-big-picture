//! Which program starts a game, when the catalog doesn't name one for this
//! computer. The launcher then takes the first program it finds, which can be
//! a tool beside the game: Star Fox Enhanced's Linux build has
//! starfox_asset_builder before starfox_pc, and Bloodborne's Windows port has
//! five programs in out\ (bb-gpu-capabilities.exe first) and starts from
//! launch_gui.bat. Play asks the player instead (store.tsx), when it's a real choice.
//!
//! The candidates are the launcher's own (install::programs), less the helpers it never starts (install::HELPERS:
//! setup, updater, crash handlers). The hints are the catalog's, then the programs the port's own setup file starts,
//! as the launcher's own pick has them (lib.rs `with_setup_programs`): a program they name is started without asking.
//! On Windows the launcher is only guessing when several programs sit side by side at the shallowest level that has
//! any.
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::State;

use crate::Data;

#[derive(Serialize)]
pub struct Programs {
    /// The first program matching the hints, if any, relative to the folder.
    matched: Option<String>,
    /// Every program in the folder, relative to it, shallowest first.
    choices: Vec<String>,
    /// Windows: several programs at the shallowest level, so the launcher's pick is a guess.
    unsure: bool,
}

#[tauri::command(async)]
pub fn tv_programs(
    data: State<'_, Data>,
    folder: String,
    dir: Option<String>,
    hints: Vec<String>,
    setup_file: Option<String>,
    wine: Option<bool>,
) -> Result<Programs, String> {
    let dir = crate::app_dir(&data, &folder, dir)?;
    if !dir.is_dir() || crate::msi::installed(&dir) || crate::setup::elsewhere(&dir) || crate::flatpak::installed(&dir).is_some() {
        return Ok(Programs { matched: None, choices: Vec::new(), unsure: false });
    }
    let os = if wine.unwrap_or(false) { "windows" } else { crate::OS };
    let hints = crate::with_setup_programs(&hints, &dir, setup_file.as_deref(), os);
    Ok(programs(&dir, crate::install::programs(&dir, os), &hints, os))
}

fn programs(dir: &Path, found: Vec<PathBuf>, hints: &[String], os: &str) -> Programs {
    let name = |p: &Path| p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let helper = |p: &Path| crate::install::HELPERS.iter().any(|h| name(p).to_lowercase().starts_with(h));
    let found: Vec<PathBuf> = found.into_iter().filter(|p| !crash_handler(p) && !helper(p)).collect();
    // Reuse install::preferred_in so wildcard version-stripped names (without_wildcard) match identically to launch.
    let matched = crate::install::preferred_in(dir, &found, hints).map(|hit| hit.strip_prefix(dir).unwrap_or(hit).to_string_lossy().into_owned());
    let relative: Vec<&Path> = found.iter().filter_map(|p| p.strip_prefix(dir).ok()).collect();
    // Exclude obvious helper tools (settings, config, ffmpeg, etc.) when deciding if multiple top-level binaries are ambiguous.
    let real: Vec<&Path> = relative.iter().copied().filter(|p| !is_script(p) && !crate::install::is_helper_name(p)).collect();
    let unsure = {
        let depths: Vec<usize> = real.iter().map(|p| p.components().count()).collect();
        depths.iter().min().is_some_and(|top| depths.iter().filter(|d| *d == top).count() > 1)
    };
    let choices = if os == "windows" || unsure || real.len() > 1 {
        relative.iter().map(|p| p.to_string_lossy().into_owned()).collect()
    } else {
        real.iter().map(|p| p.to_string_lossy().into_owned()).collect()
    };
    Programs { matched, choices, unsure }
}

/// A Windows script that can start a game, as Bloodborne's launch_gui.bat does.
fn is_script(p: &Path) -> bool {
    p.extension().is_some_and(|e| e.eq_ignore_ascii_case("bat") || e.eq_ignore_ascii_case("cmd"))
}

/// Unity's UnityCrashHandler64.exe and Chromium's crashpad_handler.exe sit beside many games.
fn crash_handler(p: &Path) -> bool {
    let name = p.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    name.contains("crashhandler") || name.contains("crashpad")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(files: &[&str]) -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        for name in files {
            let path = dir.path().join(name);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, b"x").unwrap();
        }
        dir
    }

    fn windows(dir: &Path, hints: &[String]) -> Programs {
        programs(dir, crate::install::programs(dir, "windows"), hints, "windows")
    }

    #[test]
    fn several_programs_side_by_side_are_a_guess_and_scripts_are_offered() {
        let dir = folder(&["launch_gui.bat", "README.md", "out/bb-gpu-capabilities.exe", "out/bb-probe.exe", "out/bbport.exe"]);
        let found = windows(dir.path(), &[]);
        assert!(found.unsure);
        assert_eq!(found.choices.len(), 4);
        assert!(found.choices[0].ends_with("launch_gui.bat"));
    }

    #[test]
    fn one_program_above_the_rest_and_a_crash_handler_are_no_guess() {
        let unreal = folder(&["Game.exe", "Game/Binaries/Win64/Game-Win64-Shipping.exe", "Game/Binaries/Win64/Tool.exe"]);
        assert!(!windows(unreal.path(), &[]).unsure);
        let unity = folder(&["Daggerfall.exe", "UnityCrashHandler64.exe"]);
        let found = windows(unity.path(), &[]);
        assert!(!found.unsure);
        assert_eq!(found.choices, ["Daggerfall.exe"]);
    }

    #[test]
    fn helpers_are_never_offered_and_a_hint_with_a_folder_is_matched_by_its_path() {
        let dir = folder(&["setup.exe", "updater.exe", "bin/Game.exe", "bin/Tool.exe"]);
        let found = windows(dir.path(), &[]);
        assert!(found.choices.iter().all(|c| !c.contains("setup") && !c.contains("updater")), "{:?}", found.choices);
        let hit = windows(dir.path(), &["bin/Game.exe".into()]).matched.unwrap().replace('\\', "/");
        assert_eq!(hit, "bin/Game.exe");
    }

    #[test]
    fn a_picked_script_is_matched() {
        let dir = folder(&["launch_gui.bat", "out/a.exe", "out/b.exe"]);
        assert_eq!(windows(dir.path(), &["launch_gui.bat".into()]).matched.as_deref(), Some("launch_gui.bat"));
    }
}
