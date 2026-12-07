//! Laneboard's desktop app: the Rust core with a web view for its window.
//!
//! Started with arguments it is the `laneboard` command instead (`Laneboard.exe mcp`,
//! `Laneboard.exe tasks WEB`), so one portable file is both the app and the agent command.

// A window app on Windows: no console opens when it starts. The command attaches to the
// console it was started from (see `attach_console`).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backdrop;
mod commands;
mod dispatch;
mod settings;
mod update;
mod user_path;

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use laneboard_core::ProjectStore;
use tauri::Emitter;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if !args.is_empty() {
        #[cfg(windows)]
        attach_console();
        std::process::exit(laneboard_core::cli::run(args));
    }

    #[cfg(windows)]
    if tauri::webview_version().is_err() {
        missing_webview();
        return;
    }

    // What an update left behind: the old exe, once it has quit.
    if let Ok(exe) = std::env::current_exe() {
        std::thread::spawn(move || update::clean_up(&exe));
    }

    let path = store_path();
    let store = match ProjectStore::open(path.to_string_lossy().into_owned()) {
        Ok(store) => store,
        Err(error) => {
            fatal(&format!("Laneboard can't open its data at {}:\n\n{error}", path.display()));
            return;
        }
    };

    let folder = path.parent().map(PathBuf::from).unwrap_or_default();
    let settings = Arc::new(settings::SettingsFile::load(&folder));
    let state = commands::AppState {
        store: store.clone(),
        store_path: path,
        settings: settings.clone(),
        chosen_import: Default::default(),
        update: Default::default(),
    };
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::store,
            commands::store_info,
            commands::export_file,
            commands::choose_import_file,
            commands::import_chosen_file,
            commands::open_link,
            commands::open_backups_folder,
            commands::get_settings,
            commands::set_settings,
            commands::terminal_command,
            commands::set_terminal_command,
            commands::check_for_update,
            commands::skip_update,
            commands::install_update,
        ])
        .setup(move |app| {
            // Made here rather than from the config: transparent only where Mica can fill it.
            let config = app.config().app.windows.first().cloned().unwrap_or_default();
            let supported = backdrop::supported();
            let mut window = tauri::WebviewWindowBuilder::from_config(app, &config)?.transparent(supported);
            if supported && let Some(effects) = backdrop::effects(settings.get().backdrop) {
                window = window.effects(effects);
            }
            window.build()?;
            watch_store(app.handle().clone(), store, settings);
            Ok(())
        })
        .run(tauri::generate_context!());
    if let Err(error) = result {
        fatal(&format!("Laneboard couldn't start:\n\n{error}"));
    }
}

/// `LANEBOARD_STORE` when set, like the command; else the per-user data folder
/// (`%APPDATA%\Laneboard\Laneboard.sqlite` on Windows).
fn store_path() -> PathBuf {
    if let Some(path) = laneboard_core::cli::store_from_environment() {
        return PathBuf::from(path);
    }
    let path = laneboard_core::cli::default_store_path();
    let _ = laneboard_core::previous::adopt_data(&path);
    path
}

/// Tells the window when another connection (the command, an agent over MCP) changed the data,
/// so it reloads within a second, like the Mac app. Also makes the daily backup, unless turned off
/// in Settings: at start, and again each hour, which catches a new day while the app stays open.
fn watch_store(app: tauri::AppHandle, store: Arc<ProjectStore>, settings: Arc<settings::SettingsFile>) {
    std::thread::spawn(move || {
        let mut last = store.data_version().ok();
        let mut seconds: u32 = 0;
        loop {
            if seconds.is_multiple_of(3600)
                && settings.get().automatic_backups
                && let Err(error) = store.back_up_daily()
            {
                eprintln!("Laneboard: the daily backup failed: {error}");
            }
            seconds = seconds.wrapping_add(1);
            std::thread::sleep(Duration::from_secs(1));
            let now = store.data_version().ok();
            if now.is_some() && now != last {
                last = now;
                let _ = app.emit("store-changed", ());
            }
        }
    });
}

fn fatal(message: &str) {
    eprintln!("{message}");
    #[cfg(windows)]
    windows::message_box(message, false);
}

#[cfg(windows)]
fn missing_webview() {
    const URL: &str = "https://developer.microsoft.com/microsoft-edge/webview2/";
    let message = "Laneboard needs Microsoft Edge WebView2, which isn't installed on this computer.\n\n\
                   Open the download page now?";
    if windows::message_box(message, true) {
        let _ = std::process::Command::new("explorer").arg(URL).spawn();
    }
}

/// Lets the command print to the console it was typed in. A window app has no console of its
/// own; when its output already goes somewhere (a pipe, as with `mcp`), it is left alone.
#[cfg(windows)]
fn attach_console() {
    use windows_sys::Win32::System::Console::{ATTACH_PARENT_PROCESS, AttachConsole, GetStdHandle, STD_OUTPUT_HANDLE};
    unsafe {
        let handle = GetStdHandle(STD_OUTPUT_HANDLE);
        if handle.is_null() || handle as isize == -1 {
            AttachConsole(ATTACH_PARENT_PROCESS);
        }
    }
}

#[cfg(windows)]
mod windows {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        IDYES, MB_ICONERROR, MB_ICONWARNING, MB_OK, MB_YESNO, MessageBoxW,
    };

    /// Shows `message` in a system dialog; with `ask`, returns whether Yes was clicked.
    pub fn message_box(message: &str, ask: bool) -> bool {
        let wide = |text: &str| text.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
        let (text, title) = (wide(message), wide("Laneboard"));
        let style = if ask { MB_YESNO | MB_ICONWARNING } else { MB_OK | MB_ICONERROR };
        unsafe { MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), style) == IDYES }
    }
}
