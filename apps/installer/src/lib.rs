pub mod cli;
pub mod install;
pub mod payload;
pub mod webview2_fallback;

#[cfg(windows)]
pub mod webview;

/// Entry point shared by `quiver-setup` (`standalone_uninstaller = false`) and
/// `quiver-uninstall` (`standalone_uninstaller = true`).
pub fn run_app(standalone_uninstaller: bool) -> i32 {
    let mut opts = cli::parse_current();
    if standalone_uninstaller {
        opts.uninstall = true;
    }

    #[cfg(windows)]
    if opts.uninstall {
        match install::maybe_relocate_uninstaller(&opts) {
            Ok(true) => return 0,
            Ok(false) => {}
            Err(err) => {
                eprintln!("{err}");
                return 1;
            }
        }
    }

    let exit_code = run_with_options(&opts, standalone_uninstaller);

    #[cfg(windows)]
    if opts.cleanup_self {
        install::schedule_self_delete();
    }

    exit_code
}

fn run_with_options(opts: &cli::Options, standalone_uninstaller: bool) -> i32 {
    let existing = install::detect_existing();

    let install_dir = opts.dir.clone().or_else(|| existing.as_ref().map(|e| e.dir.clone())).unwrap_or_else(install::default_install_dir);

    // Silent mode: perform install/update or uninstall with no window.
    if opts.silent {
        let res = if opts.uninstall {
            install::perform_uninstall(&install_dir, |_| {})
        } else {
            install::perform_install(&install_dir, |_| {}).and_then(|()| if opts.relaunch { install::launch_app(&install_dir) } else { Ok(()) })
        };
        return match res {
            Ok(()) => 0,
            Err(err) => {
                eprintln!("{err}");
                1
            }
        };
    }

    // Decide initial UI mode.
    let (mode, is_installed, installed_version) = match opts.preview.as_deref() {
        Some("install") => ("install".to_string(), false, None),
        Some("update") => ("update".to_string(), true, Some("4.1.0".to_string())),
        Some("reinstall") => ("reinstall".to_string(), true, Some(install::VERSION.to_string())),
        Some("uninstall") => ("uninstall".to_string(), true, Some(install::VERSION.to_string())),
        _ if opts.uninstall => ("uninstall".to_string(), existing.is_some(), existing.as_ref().and_then(|e| e.version.clone())),
        _ => (install::initial_mode(existing.as_ref()).to_string(), existing.is_some(), existing.as_ref().and_then(|e| e.version.clone())),
    };

    // Interactive mode auto-launches when finished; passive mode launches when /R is passed (or always on interactive).
    let relaunch = !opts.uninstall && (!opts.passive || opts.relaunch);

    #[cfg(windows)]
    {
        if !webview2_fallback::present() {
            if opts.passive {
                let res = install::perform_install(&install_dir, |_| {}).and_then(|()| if relaunch { install::launch_app(&install_dir) } else { Ok(()) });
                return if res.is_ok() { 0 } else { 1 };
            }
            return match webview2_fallback::run_fallback(opts.uninstall, &install_dir, relaunch) {
                Ok(()) => 0,
                Err(_) => 1,
            };
        }

        let config = webview::AppConfig {
            mode,
            version: install::VERSION.to_string(),
            installed_version,
            install_dir,
            is_installed,
            passive: opts.passive,
            relaunch,
            standalone_uninstaller,
            preview: opts.preview.clone(),
        };

        match webview::run(config) {
            Ok(()) => 0,
            Err(err) => {
                eprintln!("{err}");
                1
            }
        }
    }

    #[cfg(not(windows))]
    {
        let _ = (mode, is_installed, installed_version, relaunch, standalone_uninstaller);
        eprintln!("Quiver Launcher Windows installer only runs on Windows.");
        1
    }
}
