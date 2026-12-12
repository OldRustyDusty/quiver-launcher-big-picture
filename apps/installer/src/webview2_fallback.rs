//! Checks whether Microsoft Edge WebView2 Runtime is installed and provides
//! a clean native Win32 fallback when it isn't (e.g. stripped Windows builds).

#[cfg(windows)]
pub fn present() -> bool {
    use webview2_com::Microsoft::Web::WebView2::Win32::GetAvailableCoreWebView2BrowserVersionString;
    let mut version = windows_core::PWSTR::null();
    let found = unsafe { GetAvailableCoreWebView2BrowserVersionString(windows_core::PCWSTR::null(), &mut version) }.is_ok();
    found && !webview2_com::take_pwstr(version).is_empty()
}

#[cfg(not(windows))]
pub fn present() -> bool {
    false
}

/// Native fallback UI when WebView2 is absent on the machine: lets the user
/// install/uninstall right away or open Microsoft's Evergreen WebView2 page.
#[cfg(windows)]
pub fn run_fallback(uninstall: bool, install_dir: &std::path::Path, relaunch: bool) -> Result<(), String> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        MessageBoxW, IDCANCEL, IDNO, IDYES, MB_ICONERROR, MB_ICONINFORMATION, MB_ICONQUESTION, MB_OK, MB_YESNO, MB_YESNOCANCEL, SW_SHOWNORMAL,
    };

    let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let title = wide("Quiver Launcher Setup");

    if uninstall {
        let prompt = wide(&format!("Uninstall Quiver Launcher from:\n{}\n\nYour games, saves, and settings will stay as they are.", install_dir.display()));
        let ans = unsafe { MessageBoxW(std::ptr::null_mut(), prompt.as_ptr(), title.as_ptr(), MB_YESNO | MB_ICONQUESTION) };
        if ans != IDYES {
            return Ok(());
        }
        crate::install::perform_uninstall(install_dir, |_| {})?;
        let done = wide("Quiver Launcher has been removed.");
        unsafe {
            MessageBoxW(std::ptr::null_mut(), done.as_ptr(), title.as_ptr(), MB_OK | MB_ICONINFORMATION);
        }
        return Ok(());
    }

    let prompt = wide(&format!(
        "Quiver Launcher needs the Microsoft Edge WebView2 Runtime to run, and it isn't installed on this PC.\n\n\
         Install Quiver Launcher into:\n{}\n\n\
         Click Yes to install Quiver Launcher and open Microsoft's WebView2 download page, No to install without opening the page, or Cancel to exit.",
        install_dir.display()
    ));
    let ans = unsafe { MessageBoxW(std::ptr::null_mut(), prompt.as_ptr(), title.as_ptr(), MB_YESNOCANCEL | MB_ICONQUESTION) };
    if ans == IDCANCEL {
        return Ok(());
    }

    if let Err(err) = crate::install::perform_install(install_dir, |_| {}) {
        let text = wide(&err);
        unsafe {
            MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), MB_OK | MB_ICONERROR);
        }
        return Err(err);
    }

    if ans == IDYES {
        let open = wide("open");
        let url = wide("https://developer.microsoft.com/microsoft-edge/webview2/");
        unsafe {
            ShellExecuteW(std::ptr::null_mut(), open.as_ptr(), url.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL);
        }
    } else if ans == IDNO && relaunch {
        let _ = crate::install::launch_app(install_dir);
    }
    Ok(())
}
