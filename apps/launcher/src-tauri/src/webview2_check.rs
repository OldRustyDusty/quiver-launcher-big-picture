//! Windows draws the launcher's page with Microsoft's WebView2 Runtime, which Windows 10 and 11 normally have. Some
//! setups strip it out (AtlasOS and other "debloated" Windows, issue 619); then Tauri can't open the window and the
//! launcher closed with no word, as it has no console. So it says what's missing first, and offers the download.
use windows_sys::Win32::UI::Shell::ShellExecuteW;
use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, IDYES, MB_ICONERROR, MB_YESNO, SW_SHOWNORMAL};

/// Microsoft's page for the runtime, with its Evergreen installers.
const DOWNLOAD: &str = "https://developer.microsoft.com/microsoft-edge/webview2/";

/// Whether a WebView2 Runtime this launcher can use is on this computer (or named by
/// WEBVIEW2_BROWSER_EXECUTABLE_FOLDER), as WebView2's own loader finds it.
pub fn present() -> bool {
    use webview2_com::Microsoft::Web::WebView2::Win32::GetAvailableCoreWebView2BrowserVersionString;
    let mut version = windows_core::PWSTR::null();
    // Not found is an error on newer loaders and a null version on older ones.
    let found = unsafe { GetAvailableCoreWebView2BrowserVersionString(windows_core::PCWSTR::null(), &mut version) }.is_ok();
    found && !webview2_com::take_pwstr(version).is_empty()
}

/// Says the runtime is missing, and opens its download page if the player wants it.
pub fn explain() {
    let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let title = wide("Quiver Launcher");
    let text = wide(
        "Quiver Launcher needs the Microsoft Edge WebView2 Runtime to show its window, and it isn't on this computer.\n\n\
         Open Microsoft's download page now? Install the Evergreen runtime, then start Quiver Launcher again.",
    );
    let answer = unsafe { MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), MB_YESNO | MB_ICONERROR) };
    if answer == IDYES {
        let open = wide("open");
        let url = wide(DOWNLOAD);
        unsafe { ShellExecuteW(std::ptr::null_mut(), open.as_ptr(), url.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL) };
    }
}
