//! Frameless dark Win32 + WebView2 host for the Quiver Launcher installer and uninstaller.

#![cfg(windows)]

use serde::Deserialize;
use serde_json::json;
use std::cell::RefCell;
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::{Arc, Mutex};

use webview2_com::Microsoft::Web::WebView2::Win32::{
    CreateCoreWebView2EnvironmentWithOptions, ICoreWebView2, ICoreWebView2Controller, ICoreWebView2Controller2, ICoreWebView2Settings3, COREWEBVIEW2_COLOR,
};
use webview2_com::{CreateCoreWebView2ControllerCompletedHandler, CreateCoreWebView2EnvironmentCompletedHandler, WebMessageReceivedEventHandler};
use windows_core::{Interface, HSTRING, PCWSTR};
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows_sys::Win32::Graphics::Dwm::{DwmExtendFrameIntoClientArea, DwmSetWindowAttribute};
use windows_sys::Win32::Graphics::Gdi::{CreateSolidBrush, DeleteObject, GetMonitorInfoW, MonitorFromPoint, HBRUSH, MONITORINFO, MONITOR_DEFAULTTONEAREST};
use windows_sys::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::Controls::MARGINS;
use windows_sys::Win32::UI::HiDpi::{GetDpiForMonitor, SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, MDT_EFFECTIVE_DPI};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::ReleaseCapture;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetClientRect, GetCursorPos, GetMessageW, GetWindowLongPtrW, KillTimer, LoadCursorW,
    LoadIconW, PostMessageW, PostQuitMessage, RegisterClassExW, SendMessageW, SetForegroundWindow, SetTimer, SetWindowLongPtrW, ShowWindow, TranslateMessage,
    CS_HREDRAW, CS_VREDRAW, GWLP_USERDATA, HTCAPTION, IDC_ARROW, MSG, SW_SHOW, WM_APP, WM_CLOSE, WM_DESTROY, WM_DPICHANGED, WM_NCLBUTTONDOWN, WM_SIZE,
    WM_TIMER, WNDCLASSEXW, WS_CLIPCHILDREN, WS_EX_APPWINDOW, WS_POPUP,
};

const LOGICAL_WIDTH: i32 = 640;
const LOGICAL_HEIGHT: i32 = 360;
const WM_APP_EVENT: u32 = WM_APP + 1;
const TIMER_REVEAL_FALLBACK: usize = 1;

const UI_HTML: &str = include_str!(concat!(env!("OUT_DIR"), "/ui.html"));

pub struct AppConfig {
    pub mode: String,
    pub version: String,
    pub installed_version: Option<String>,
    pub install_dir: PathBuf,
    pub is_installed: bool,
    pub passive: bool,
    pub relaunch: bool,
    pub standalone_uninstaller: bool,
    pub preview: Option<String>,
}

enum UiEvent {
    PostJson(String),
    InstallDone { dir: PathBuf, relaunch: bool },
    Busy(bool),
    Close,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum JsMessage {
    Ready,
    Painted,
    Drag,
    Close,
    Browse { dir: Option<String> },
    Install { dir: String },
    Uninstall { dir: String },
}

struct WindowState {
    hwnd: HWND,
    config: AppConfig,
    controller: Option<ICoreWebView2Controller>,
    webview: Option<ICoreWebView2>,
    queue: Arc<Mutex<VecDeque<UiEvent>>>,
    busy: bool,
    revealed: bool,
    bg_brush: HBRUSH,
}

impl WindowState {
    fn post_json(&self, value: serde_json::Value) {
        if let Some(wv) = &self.webview {
            let text = HSTRING::from(value.to_string());
            let _ = unsafe { wv.PostWebMessageAsJson(PCWSTR(text.as_ptr())) };
        }
    }

    fn reveal(&mut self) {
        if self.revealed {
            return;
        }
        self.revealed = true;
        unsafe {
            KillTimer(self.hwnd, TIMER_REVEAL_FALLBACK);
            ShowWindow(self.hwnd, SW_SHOW);
            SetForegroundWindow(self.hwnd);
        }
    }

    fn resize_webview(&self) {
        if let Some(ctrl) = &self.controller {
            let mut rc = RECT { left: 0, top: 0, right: 0, bottom: 0 };
            unsafe { GetClientRect(self.hwnd, &mut rc) };
            let _ = unsafe { ctrl.SetBounds(windows::Win32::Foundation::RECT { left: rc.left, top: rc.top, right: rc.right, bottom: rc.bottom }) };
        }
    }

    fn start_install(&mut self, dir: PathBuf) {
        if self.busy {
            return;
        }
        self.busy = true;
        let hwnd = self.hwnd as isize;
        let queue = self.queue.clone();
        let relaunch = self.config.relaunch;
        let is_preview = self.config.preview.is_some();

        std::thread::spawn(move || {
            let push = |ev: UiEvent| {
                if let Ok(mut q) = queue.lock() {
                    q.push_back(ev);
                }
                unsafe { PostMessageW(hwnd as HWND, WM_APP_EVENT, 0, 0) };
            };

            if is_preview {
                for (pct, stage) in [
                    (20, "Closing Quiver Launcher…"),
                    (48, "Unpacking Quiver Launcher…"),
                    (78, "Installing files…"),
                    (94, "Creating shortcuts…"),
                    (100, "Launching Quiver Launcher…"),
                ] {
                    push(UiEvent::PostJson(json!({ "type": "progress", "percent": pct, "stage": stage, "detail": dir.to_string_lossy() }).to_string()));
                    std::thread::sleep(std::time::Duration::from_millis(320));
                }
                push(UiEvent::Busy(false));
                push(UiEvent::Close);
                return;
            }

            let res = crate::install::perform_install(&dir, |p| {
                push(UiEvent::PostJson(
                    json!({
                        "type": "progress",
                        "percent": p.percent,
                        "stage": p.stage,
                        "detail": p.detail
                    })
                    .to_string(),
                ));
            });

            match res {
                Ok(()) => {
                    std::thread::sleep(std::time::Duration::from_millis(260));
                    push(UiEvent::Busy(false));
                    push(UiEvent::InstallDone { dir, relaunch });
                }
                Err(err) => {
                    push(UiEvent::Busy(false));
                    push(UiEvent::PostJson(
                        json!({
                            "type": "error",
                            "title": "Couldn't install Quiver Launcher",
                            "message": err
                        })
                        .to_string(),
                    ));
                }
            }
        });
    }

    fn start_uninstall(&mut self, dir: PathBuf) {
        if self.busy {
            return;
        }
        self.busy = true;
        let hwnd = self.hwnd as isize;
        let queue = self.queue.clone();
        let is_preview = self.config.preview.is_some();

        std::thread::spawn(move || {
            let push = |ev: UiEvent| {
                if let Ok(mut q) = queue.lock() {
                    q.push_back(ev);
                }
                unsafe { PostMessageW(hwnd as HWND, WM_APP_EVENT, 0, 0) };
            };

            if is_preview {
                for (pct, stage) in [(25, "Closing Quiver Launcher…"), (60, "Removing application files…"), (90, "Removing shortcuts and registration…")]
                {
                    push(UiEvent::PostJson(json!({ "type": "progress", "percent": pct, "stage": stage, "detail": dir.to_string_lossy() }).to_string()));
                    std::thread::sleep(std::time::Duration::from_millis(300));
                }
                push(UiEvent::Busy(false));
                push(UiEvent::PostJson(json!({ "type": "uninstalled" }).to_string()));
                return;
            }

            let res = crate::install::perform_uninstall(&dir, |p| {
                push(UiEvent::PostJson(
                    json!({
                        "type": "progress",
                        "percent": p.percent,
                        "stage": p.stage,
                        "detail": p.detail
                    })
                    .to_string(),
                ));
            });

            push(UiEvent::Busy(false));
            match res {
                Ok(()) => {
                    push(UiEvent::PostJson(json!({ "type": "uninstalled" }).to_string()));
                }
                Err(err) => {
                    push(UiEvent::PostJson(
                        json!({
                            "type": "error",
                            "title": "Couldn't uninstall Quiver Launcher",
                            "message": err
                        })
                        .to_string(),
                    ));
                }
            }
        });
    }
}

pub fn run(config: AppConfig) -> Result<(), String> {
    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let _ = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32);
    }

    let user_data_dir = std::env::temp_dir().join(format!("quiver-setup-wv2-{}", std::process::id()));
    let result = run_inner(config, &user_data_dir);

    let _ = std::fs::remove_dir_all(&user_data_dir);
    unsafe { CoUninitialize() };
    result
}

fn run_inner(config: AppConfig, user_data_dir: &Path) -> Result<(), String> {
    let hinstance = unsafe { GetModuleHandleW(std::ptr::null()) };
    let class_name: Vec<u16> = "QuiverLauncherSetupWindow\0".encode_utf16().collect();
    let title: Vec<u16> = "Quiver Launcher Setup\0".encode_utf16().collect();

    // Night Navy #090f17 in BGR COLORREF
    let bg_brush = unsafe { CreateSolidBrush(0x0017_0F09) };
    // Resource ID 1 via MAKEINTRESOURCEW(1), not a dereferenceable pointer.
    #[allow(clippy::manual_dangling_ptr)]
    let icon = unsafe { LoadIconW(hinstance, 1usize as *const u16) };

    let wc = WNDCLASSEXW {
        cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
        style: CS_HREDRAW | CS_VREDRAW,
        lpfnWndProc: Some(wnd_proc),
        cbClsExtra: 0,
        cbWndExtra: 0,
        hInstance: hinstance,
        hIcon: icon,
        hCursor: unsafe { LoadCursorW(std::ptr::null_mut(), IDC_ARROW) },
        hbrBackground: bg_brush,
        lpszMenuName: std::ptr::null(),
        lpszClassName: class_name.as_ptr(),
        hIconSm: icon,
    };

    if unsafe { RegisterClassExW(&wc) } == 0 {
        unsafe { DeleteObject(bg_brush) };
        return Err("Couldn't register installer window class.".into());
    }

    // Center on the monitor containing the mouse pointer, scaled to that monitor's DPI.
    let (x, y, width, height) = initial_window_rect();

    let hwnd = unsafe {
        CreateWindowExW(
            WS_EX_APPWINDOW,
            class_name.as_ptr(),
            title.as_ptr(),
            WS_POPUP | WS_CLIPCHILDREN,
            x,
            y,
            width,
            height,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            hinstance,
            std::ptr::null(),
        )
    };
    if hwnd.is_null() {
        unsafe { DeleteObject(bg_brush) };
        return Err("Couldn't create installer window.".into());
    }

    apply_dwm_chrome(hwnd);

    let state = Rc::new(RefCell::new(WindowState {
        hwnd,
        config,
        controller: None,
        webview: None,
        queue: Arc::new(Mutex::new(VecDeque::new())),
        busy: false,
        revealed: false,
        bg_brush,
    }));

    // Store raw Rc pointer in GWLP_USERDATA; reclaimed on exit.
    let state_ptr = Rc::into_raw(state.clone());
    unsafe {
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, state_ptr as isize);
        SetTimer(hwnd, TIMER_REVEAL_FALLBACK, 1500, None);
    }

    init_webview2(hwnd, state.clone(), user_data_dir)?;

    let mut msg: MSG = unsafe { std::mem::zeroed() };
    while unsafe { GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) } > 0 {
        unsafe {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }

    // Reclaim the Rc stored in GWLP_USERDATA so Drop runs cleanly.
    unsafe {
        let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *const RefCell<WindowState>;
        if !ptr.is_null() {
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
            drop(Rc::from_raw(ptr));
        }
    }

    // Ensure controller is closed before removing WebView2 temp folder.
    {
        let mut s = state.borrow_mut();
        if let Some(ctrl) = s.controller.take() {
            let _ = unsafe { ctrl.Close() };
        }
        s.webview = None;
        unsafe { DeleteObject(s.bg_brush) };
    }

    Ok(())
}

fn initial_window_rect() -> (i32, i32, i32, i32) {
    let mut pt = POINT { x: 0, y: 0 };
    unsafe { GetCursorPos(&mut pt) };
    let monitor = unsafe { MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST) };

    let mut dpi_x = 96u32;
    let mut dpi_y = 96u32;
    let _ = unsafe { GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi_x, &mut dpi_y) };
    let scale = (dpi_x as f32 / 96.0).max(1.0);
    let w = (LOGICAL_WIDTH as f32 * scale).round() as i32;
    let h = (LOGICAL_HEIGHT as f32 * scale).round() as i32;

    let mut info: MONITORINFO = unsafe { std::mem::zeroed() };
    info.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
    if unsafe { GetMonitorInfoW(monitor, &mut info) } != 0 {
        let work = info.rcWork;
        let x = work.left + ((work.right - work.left) - w) / 2;
        let y = work.top + ((work.bottom - work.top) - h) / 2;
        return (x, y, w, h);
    }
    (200, 200, w, h)
}

fn apply_dwm_chrome(hwnd: HWND) {
    unsafe {
        // Dark mode (20)
        let dark: u32 = 1;
        let _ = DwmSetWindowAttribute(hwnd, 20, &dark as *const _ as *const _, std::mem::size_of::<u32>() as u32);
        // Rounded corners on Windows 11 (33 = DWMWA_WINDOW_CORNER_PREFERENCE, 2 = DWMWCP_ROUND)
        let corner: u32 = 2;
        let _ = DwmSetWindowAttribute(hwnd, 33, &corner as *const _ as *const _, std::mem::size_of::<u32>() as u32);
        // Hairline border #262d36 in BGR COLORREF (34 = DWMWA_BORDER_COLOR)
        let border: u32 = 0x0036_2D26;
        let _ = DwmSetWindowAttribute(hwnd, 34, &border as *const _ as *const _, std::mem::size_of::<u32>() as u32);
        // Native drop shadow on frameless popup
        let margins = MARGINS { cxLeftWidth: 0, cxRightWidth: 0, cyTopHeight: 0, cyBottomHeight: 1 };
        let _ = DwmExtendFrameIntoClientArea(hwnd, &margins);
    }
}

fn init_webview2(hwnd: HWND, state: Rc<RefCell<WindowState>>, user_data_dir: &Path) -> Result<(), String> {
    let data_dir = HSTRING::from(user_data_dir.as_os_str());
    let state_env = state.clone();

    let handler = CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |err, env| {
        err?;
        let Some(env) = env else {
            return Ok(());
        };
        let state_ctrl = state_env.clone();
        let ctrl_handler = CreateCoreWebView2ControllerCompletedHandler::create(Box::new(move |err, controller| {
            err?;
            let Some(controller) = controller else {
                return Ok(());
            };
            setup_controller(hwnd, controller, state_ctrl.clone())?;
            Ok(())
        }));
        unsafe { env.CreateCoreWebView2Controller(windows::Win32::Foundation::HWND(hwnd as *mut _), &ctrl_handler) }
    }));

    unsafe { CreateCoreWebView2EnvironmentWithOptions(PCWSTR::null(), PCWSTR(data_dir.as_ptr()), None, &handler) }
        .map_err(|e| format!("Couldn't start WebView2: {e}"))
}

fn setup_controller(hwnd: HWND, controller: ICoreWebView2Controller, state: Rc<RefCell<WindowState>>) -> windows_core::Result<()> {
    // Match Night Navy (#090f17) before first paint so there is never a white flash.
    if let Ok(ctrl2) = controller.cast::<ICoreWebView2Controller2>() {
        let _ = unsafe { ctrl2.SetDefaultBackgroundColor(COREWEBVIEW2_COLOR { A: 255, R: 9, G: 15, B: 23 }) };
    }

    let webview = unsafe { controller.CoreWebView2()? };

    if let Ok(settings) = unsafe { webview.Settings() } {
        let _ = unsafe { settings.SetAreDefaultContextMenusEnabled(false) };
        let _ = unsafe { settings.SetAreDevToolsEnabled(cfg!(debug_assertions)) };
        let _ = unsafe { settings.SetIsZoomControlEnabled(false) };
        let _ = unsafe { settings.SetIsStatusBarEnabled(false) };
        let _ = unsafe { settings.SetAreDefaultScriptDialogsEnabled(false) };
        if let Ok(settings3) = settings.cast::<ICoreWebView2Settings3>() {
            let _ = unsafe { settings3.SetAreBrowserAcceleratorKeysEnabled(false) };
        }
    }

    // Size controller to fill the window.
    let mut rc = RECT { left: 0, top: 0, right: 0, bottom: 0 };
    unsafe { GetClientRect(hwnd, &mut rc) };
    let _ = unsafe { controller.SetBounds(windows::Win32::Foundation::RECT { left: rc.left, top: rc.top, right: rc.right, bottom: rc.bottom }) };
    let _ = unsafe { controller.SetIsVisible(true) };

    // Handle JS -> Rust messages.
    let state_msg = state.clone();
    let msg_handler = WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else {
            return Ok(());
        };
        let mut raw = windows_core::PWSTR::null();
        if unsafe { args.TryGetWebMessageAsString(&mut raw) }.is_ok() {
            let text = webview2_com::take_pwstr(raw);
            if let Ok(msg) = serde_json::from_str::<JsMessage>(&text) {
                handle_js_message(&state_msg, msg);
            }
        }
        Ok(())
    }));
    let mut token = 0i64;
    unsafe { webview.add_WebMessageReceived(&msg_handler, &mut token)? };

    {
        let mut s = state.borrow_mut();
        s.controller = Some(controller);
        s.webview = Some(webview.clone());
    }

    let html = HSTRING::from(UI_HTML);
    unsafe { webview.NavigateToString(PCWSTR(html.as_ptr())) }?;
    Ok(())
}

fn handle_js_message(state: &Rc<RefCell<WindowState>>, msg: JsMessage) {
    match msg {
        JsMessage::Ready => {
            let s = state.borrow();
            let payload = json!({
                "type": "init",
                "mode": s.config.mode,
                "version": s.config.version,
                "installedVersion": s.config.installed_version,
                "installDir": s.config.install_dir.to_string_lossy(),
                "isInstalled": s.config.is_installed,
                "passive": s.config.passive,
                "standaloneUninstaller": s.config.standalone_uninstaller,
                "preview": s.config.preview,
            });
            s.post_json(payload);
        }
        JsMessage::Painted => {
            let auto_dir = {
                let mut s = state.borrow_mut();
                s.reveal();
                if s.config.passive {
                    Some(s.config.install_dir.clone())
                } else {
                    None
                }
            };
            if let Some(dir) = auto_dir {
                state.borrow_mut().start_install(dir);
            }
        }
        JsMessage::Drag => {
            let hwnd = state.borrow().hwnd;
            unsafe {
                ReleaseCapture();
                SendMessageW(hwnd, WM_NCLBUTTONDOWN, HTCAPTION as WPARAM, 0);
            }
        }
        JsMessage::Close => {
            let s = state.borrow();
            if !s.busy {
                unsafe { PostMessageW(s.hwnd, WM_CLOSE, 0, 0) };
            }
        }
        JsMessage::Browse { dir } => {
            let (hwnd, initial, busy) = {
                let s = state.borrow();
                let initial = dir.map(PathBuf::from).unwrap_or_else(|| s.config.install_dir.clone());
                (s.hwnd as isize, initial, s.busy)
            };
            if busy {
                return;
            }
            if let Some(picked) = crate::install::pick_folder(hwnd, &initial) {
                let mut s = state.borrow_mut();
                s.config.install_dir = picked.clone();
                s.post_json(json!({
                    "type": "dirSelected",
                    "path": picked.to_string_lossy(),
                }));
            }
        }
        JsMessage::Install { dir } => {
            state.borrow_mut().start_install(PathBuf::from(dir));
        }
        JsMessage::Uninstall { dir } => {
            state.borrow_mut().start_uninstall(PathBuf::from(dir));
        }
    }
}

unsafe extern "system" fn wnd_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *const RefCell<WindowState>;
    if ptr.is_null() {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }
    let state = &*ptr;

    match msg {
        WM_SIZE => {
            state.borrow().resize_webview();
            0
        }
        WM_DPICHANGED => {
            let suggested = &*(lparam as *const RECT);
            windows_sys::Win32::UI::WindowsAndMessaging::SetWindowPos(
                hwnd,
                std::ptr::null_mut(),
                suggested.left,
                suggested.top,
                suggested.right - suggested.left,
                suggested.bottom - suggested.top,
                windows_sys::Win32::UI::WindowsAndMessaging::SWP_NOZORDER | windows_sys::Win32::UI::WindowsAndMessaging::SWP_NOACTIVATE,
            );
            state.borrow().resize_webview();
            0
        }
        WM_TIMER if wparam == TIMER_REVEAL_FALLBACK => {
            state.borrow_mut().reveal();
            0
        }
        WM_APP_EVENT => {
            let events: Vec<UiEvent> = {
                let s = state.borrow();
                let mut q = s.queue.lock().unwrap();
                q.drain(..).collect()
            };
            for ev in events {
                match ev {
                    UiEvent::PostJson(text) => {
                        if let Some(wv) = &state.borrow().webview {
                            let wide = HSTRING::from(text);
                            let _ = wv.PostWebMessageAsJson(PCWSTR(wide.as_ptr()));
                        }
                    }
                    UiEvent::Busy(busy) => {
                        state.borrow_mut().busy = busy;
                    }
                    UiEvent::InstallDone { dir, relaunch } => {
                        if relaunch {
                            let _ = crate::install::launch_app(&dir);
                        }
                        PostMessageW(hwnd, WM_CLOSE, 0, 0);
                    }
                    UiEvent::Close => {
                        PostMessageW(hwnd, WM_CLOSE, 0, 0);
                    }
                }
            }
            0
        }
        WM_CLOSE => {
            if state.borrow().busy {
                return 0;
            }
            DestroyWindow(hwnd);
            0
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            0
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}
