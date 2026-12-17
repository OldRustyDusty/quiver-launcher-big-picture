//! Windows: a game's window in front of Quiver. Windows lets a new window come in front only soon after a key or click
//! in the window in front, and only for what that program started, so a game started from a controller, or through
//! a script or a launcher of its own, often opened behind Quiver (TV mode's full screen hiding it). While Quiver is
//! still in front, it gives the front to the game's window, which the program in front may; until the game has kept
//! it a moment, or the player went to another program, or the game never showed one.
use std::path::PathBuf;
use std::time::{Duration, Instant};
use sysinfo::{Pid, System};
use windows_sys::Win32::Foundation::{HWND, LPARAM};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetClassNameW, GetForegroundWindow, GetWindow, GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetForegroundWindow, ShowWindow, GW_OWNER,
    SW_RESTORE,
};

/// How long a game has to show its window (shaders compiling, a launcher's own window first).
const WAIT: Duration = Duration::from_secs(30);
/// How long the game keeps the front before it's left to it.
const KEPT: Duration = Duration::from_secs(3);
const POLL: Duration = Duration::from_millis(400);

fn process_of(window: HWND) -> u32 {
    let mut process = 0;
    // SAFETY: a window handle (any, even a closed one) and a place for the answer.
    unsafe { GetWindowThreadProcessId(window, &mut process) };
    process
}

/// A console or Windows Terminal window (a script's): not the game's own.
fn console(window: HWND) -> bool {
    let mut name = [0u16; 64];
    // SAFETY: the buffer's length is given.
    let n = unsafe { GetClassNameW(window, name.as_mut_ptr(), name.len() as i32) };
    let class = String::from_utf16_lossy(&name[..n.max(0) as usize]);
    class == "ConsoleWindowClass" || class == "CASCADIA_HOSTING_WINDOW_CLASS"
}

/// The windows a program shows as its own: visible, top-level, not a console.
fn windows() -> Vec<HWND> {
    unsafe extern "system" fn each(window: HWND, found: LPARAM) -> windows_sys::core::BOOL {
        // SAFETY: `found` is the Vec below, for the length of EnumWindows.
        let found = unsafe { &mut *(found as *mut Vec<HWND>) };
        found.push(window);
        1
    }
    let mut all: Vec<HWND> = Vec::new();
    // SAFETY: the callback only pushes to `all`, which outlives the call.
    unsafe { EnumWindows(Some(each), &mut all as *mut Vec<HWND> as LPARAM) };
    // SAFETY: plain questions about window handles.
    all.into_iter().filter(|&w| unsafe { IsWindowVisible(w) != 0 && GetWindow(w, GW_OWNER).is_null() } && !console(w)).collect()
}

/// Gives the game's window the front while Quiver has it; see the module's comment.
pub fn bring_forward(session: u64, root: Option<u32>, dir: Option<PathBuf>, since: u64) {
    if root.is_none() && dir.is_none() {
        return;
    }
    let me = std::process::id();
    let started = Instant::now();
    let mut kept: Option<Instant> = None;
    let mut system = System::new();
    while started.elapsed() < WAIT {
        std::thread::sleep(POLL);
        if !crate::session::is_current(session) {
            return;
        }
        let game: Vec<u32> = crate::session::game_processes(&mut system, root.map(Pid::from_u32), dir.as_deref(), since).iter().map(|p| p.as_u32()).collect();
        // SAFETY: no arguments.
        let front = unsafe { GetForegroundWindow() };
        let owner = process_of(front);
        if game.contains(&owner) && !console(front) {
            if kept.get_or_insert_with(Instant::now).elapsed() >= KEPT {
                return;
            }
            continue;
        }
        kept = None;
        // Another program in front: the player went there.
        if owner != me && !(game.contains(&owner) && console(front)) {
            return;
        }
        if let Some(&window) = windows().iter().find(|&&w| game.contains(&process_of(w))) {
            // SAFETY: a window handle EnumWindows gave.
            unsafe {
                if IsIconic(window) != 0 {
                    ShowWindow(window, SW_RESTORE);
                }
                SetForegroundWindow(window);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn this_tests_own_process_shows_no_window() {
        let me = std::process::id();
        assert!(!windows().iter().any(|&w| process_of(w) == me));
    }
}
