//! What the window can ask of the Rust side. Store calls go through one command, `store`, that
//! names a `ProjectStore` method and passes its arguments as JSON, so the window speaks the same
//! types the core exports (snake_case fields, lowercase enums).

use std::path::{Path, PathBuf};
use std::sync::Arc;

use laneboard_core::{ImportMode, ProjectStore};
use serde::Serialize;
use serde_json::{Map, Value};

use crate::dispatch::{Args, Reply, call, reply};
use crate::settings::{Settings, SettingsFile};
use crate::update::{self, Update};

pub struct AppState {
    pub store: Arc<ProjectStore>,
    pub store_path: PathBuf,
    pub settings: Arc<SettingsFile>,
    /// The file the last import dialog picked.
    pub chosen_import: std::sync::Mutex<Option<PathBuf>>,
    /// The release the last update check found: `install_update` installs only this.
    pub update: std::sync::Mutex<Option<Update>>,
}

fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |time| time.as_secs())
}

/// Asks GitHub whether there's a newer Laneboard. Without `force` (at start) only when the setting
/// allows it, at most once a day, and not for a version the user skipped.
#[tauri::command]
pub async fn check_for_update(state: tauri::State<'_, AppState>, force: bool) -> Result<Option<Update>, String> {
    let settings = state.settings.get();
    if !force {
        let due =
            settings.last_update_check.is_none_or(|last| now().saturating_sub(last) >= update::CHECK_EVERY_SECONDS);
        if !settings.check_for_updates || !due {
            return Ok(None);
        }
    }
    let json = fetch(update::LATEST_RELEASE, "application/vnd.github+json").await?;
    state.settings.set(Settings { last_update_check: Some(now()), ..state.settings.get() })?;
    let mut found = update::newer_release(&String::from_utf8_lossy(&json), env!("CARGO_PKG_VERSION"))?;
    if let Some(found) = found.as_mut() {
        let folder = exe_folder()?;
        found.can_install &= update::can_write(Path::new(&folder));
    }
    if !force && found.as_ref().is_some_and(|found| settings.skipped_version.as_deref() == Some(&found.version)) {
        found = None;
    }
    *state.update.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = found.clone();
    Ok(found)
}

#[tauri::command]
pub fn skip_update(state: tauri::State<'_, AppState>, version: String) -> Result<(), String> {
    state.settings.set(Settings { skipped_version: Some(version), ..state.settings.get() }).map(|_| ())
}

/// Downloads the release `check_for_update` found, checks it, puts it in place of this exe, and
/// starts it. On any failure the installed exe stays as it was.
#[tauri::command]
pub async fn install_update(app: tauri::AppHandle, state: tauri::State<'_, AppState>) -> Result<(), String> {
    let found = state.update.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).clone();
    let found = found.ok_or("Check for updates first.")?;
    let (Some(exe_url), Some(checksum_url)) = (found.exe_url, found.checksum_url) else {
        return Err("This release can't be installed from here: download it from its page.".into());
    };
    let checksum =
        update::parse_checksum(&String::from_utf8_lossy(&fetch(&checksum_url, "application/octet-stream").await?))?;
    let bytes = fetch(&exe_url, "application/octet-stream").await?;
    let exe = std::env::current_exe().map_err(|error| error.to_string())?;
    update::replace(&exe, &bytes, &checksum)?;
    std::process::Command::new(&exe).spawn().map_err(|error| format!("Updated; start Laneboard again ({error})."))?;
    app.exit(0);
    Ok(())
}

async fn fetch(url: &str, accept: &str) -> Result<Vec<u8>, String> {
    #[cfg(windows)]
    {
        let (url, accept) = (url.to_string(), accept.to_string());
        tauri::async_runtime::spawn_blocking(move || update::get(&url, &accept))
            .await
            .map_err(|error| error.to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = (url, accept);
        Err("Updates are for the Windows app.".into())
    }
}

#[tauri::command]
pub fn get_settings(state: tauri::State<'_, AppState>) -> Settings {
    state.settings.get()
}

#[tauri::command]
pub fn set_settings(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, AppState>,
    settings: Settings,
) -> Result<Settings, String> {
    // The PATH entry and the update state are Rust's: the window can't change them.
    let saved = state.settings.set(settings.keeping_rust_fields(state.settings.get()))?;
    crate::backdrop::apply(&window, saved.backdrop);
    Ok(saved)
}

#[derive(Serialize)]
pub struct TerminalCommand {
    /// "on", "off", or "moved" (an entry Laneboard made points at a folder the exe has left).
    state: &'static str,
    folder: String,
}

fn exe_folder() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|error| error.to_string())?;
    Ok(exe.parent().ok_or("The app has no folder.")?.to_string_lossy().into_owned())
}

/// Whether `laneboard` works in terminals: the exe's folder is on the user PATH.
#[tauri::command]
pub fn terminal_command(state: tauri::State<'_, AppState>) -> Result<TerminalCommand, String> {
    let folder = exe_folder()?;
    #[cfg(windows)]
    {
        let (path, _) = crate::user_path::read()?;
        let previous = state.settings.get().terminal_folder;
        let state = if crate::user_path::contains(&path, &folder) {
            "on"
        } else if previous.is_some_and(|old| crate::user_path::contains(&path, &old)) {
            "moved"
        } else {
            "off"
        };
        Ok(TerminalCommand { state, folder })
    }
    #[cfg(not(windows))]
    {
        let _ = state;
        Ok(TerminalCommand { state: "off", folder })
    }
}

/// Puts the exe's folder on the user PATH, or takes it off; an entry for a folder the exe has
/// left goes either way.
#[tauri::command]
pub fn set_terminal_command(state: tauri::State<'_, AppState>, on: bool) -> Result<TerminalCommand, String> {
    #[cfg(windows)]
    {
        use crate::user_path::{with, without};
        let folder = exe_folder()?;
        let (old, kind) = crate::user_path::read()?;
        let previous = state.settings.get().terminal_folder;
        let mut path = previous.as_deref().map_or_else(|| old.clone(), |previous| without(&old, previous));
        path = if on { with(&path, &folder) } else { without(&path, &folder) };
        if path != old {
            crate::user_path::write(&path, kind)?;
        }
        let settings = state.settings.get();
        state.settings.set(Settings { terminal_folder: on.then(|| folder.clone()), ..settings })?;
        terminal_command(state)
    }
    #[cfg(not(windows))]
    {
        let _ = (state, on);
        Err("Only on Windows.".into())
    }
}

#[tauri::command]
pub fn store(state: tauri::State<'_, AppState>, method: String, args: Option<Map<String, Value>>) -> Reply {
    call(&state.store, &method, &Args::new(args.unwrap_or_default()))
}

#[derive(Serialize)]
pub struct StoreInfo {
    path: String,
    version: &'static str,
    /// This executable, for the agent setup line (`claude mcp add laneboard -- <exe> mcp`).
    exe: String,
    /// Whether Windows can show Mica (Windows 11).
    mica_supported: bool,
}

#[tauri::command]
pub fn store_info(state: tauri::State<'_, AppState>) -> StoreInfo {
    let exe = std::env::current_exe().map(|path| path.to_string_lossy().into_owned()).unwrap_or_default();
    StoreInfo {
        path: state.store_path.to_string_lossy().into_owned(),
        version: env!("CARGO_PKG_VERSION"),
        exe,
        mica_supported: crate::backdrop::supported(),
    }
}

// Files are chosen in Rust's own dialogs, never named by the window: a script in the window can't
// make Laneboard read or write a file the user didn't pick.

/// Asks where to save, then writes every project, or the one with `project_id`, as an export file.
/// Returns whether it was saved (false when the dialog was cancelled).
#[tauri::command]
pub async fn export_file(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    project_id: Option<String>,
    suggested_name: String,
) -> Result<bool, String> {
    use tauri_plugin_dialog::DialogExt;
    let name: String = suggested_name.chars().filter(|c| !r#"<>:"/\|?*"#.contains(*c) && !c.is_control()).collect();
    let Some(path) = app
        .dialog()
        .file()
        .set_file_name(if name.trim().is_empty() { "Laneboard.json" } else { name.trim() })
        .add_filter("Laneboard export", &["json"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = path.into_path().map_err(|error| error.to_string())?;
    let json = match project_id {
        Some(id) => state.store.export_project_json(id),
        None => state.store.export_json(),
    }
    .map_err(|error| error.to_string())?;
    std::fs::write(&path, json).map_err(|error| format!("Couldn't write {}: {error}", path.display()))?;
    Ok(true)
}

/// Asks for an export file to import and remembers it for `import_chosen_file`. Returns its file
/// name, or nothing when the dialog was cancelled.
#[tauri::command]
pub async fn choose_import_file(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let Some(path) = app.dialog().file().add_filter("Laneboard export", &["json"]).blocking_pick_file() else {
        return Ok(None);
    };
    let path = path.into_path().map_err(|error| error.to_string())?;
    let name = path.file_name().map(|name| name.to_string_lossy().into_owned());
    *state.chosen_import.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(path);
    Ok(name)
}

/// Imports the file `choose_import_file` picked, once.
#[tauri::command]
pub fn import_chosen_file(state: tauri::State<'_, AppState>, mode: ImportMode) -> Reply {
    let path = state.chosen_import.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).take();
    let path = path.ok_or("Choose a file to import first.")?;
    reply(state.store.import_json(read_export(&path)?, mode))
}

/// Export files are small; anything much bigger isn't one, and reading it whole would hang.
pub const MAX_IMPORT_BYTES: u64 = 64 * 1024 * 1024;

pub fn read_export(path: &std::path::Path) -> Result<String, String> {
    let size = std::fs::metadata(path).map_err(|error| format!("Couldn't read {}: {error}", path.display()))?.len();
    if size > MAX_IMPORT_BYTES {
        return Err(format!("{} is too big for an export file.", path.display()));
    }
    std::fs::read_to_string(path).map_err(|error| format!("Couldn't read {}: {error}", path.display()))
}

/// Shows the backups folder in Explorer, making it first if there are no backups yet.
#[tauri::command]
pub fn open_backups_folder(app: tauri::AppHandle, state: tauri::State<'_, AppState>) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let folder = state.store.backup_folder().ok_or("This store has no backups folder.")?;
    std::fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
    app.opener().open_path(folder.to_string_lossy(), None::<&str>).map_err(|error| error.to_string())
}

/// Opens a link from a task's notes in the default browser. Only web and mail links.
#[tauri::command]
pub fn open_link(app: tauri::AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let allowed = ["https://", "http://", "mailto:"].iter().any(|scheme| url.to_ascii_lowercase().starts_with(scheme));
    if !allowed {
        return Err(format!("Only web and mail links open from notes, not {url}."));
    }
    app.opener().open_url(url, None::<&str>).map_err(|error| error.to_string())
}
