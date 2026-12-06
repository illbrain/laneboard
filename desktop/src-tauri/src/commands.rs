//! What the window can ask of the Rust side. Store calls go through one command, `store`, that
//! names a `ProjectStore` method and passes its arguments as JSON, so the window speaks the same
//! types the core exports (snake_case fields, lowercase enums).

use std::path::PathBuf;
use std::sync::Arc;

use laneboard_core::{ImportMode, ProjectStore};
use serde::Serialize;
use serde_json::{Map, Value};

use crate::dispatch::{Args, Reply, call, reply};
use crate::settings::{Settings, SettingsFile};

pub struct AppState {
    pub store: Arc<ProjectStore>,
    pub store_path: PathBuf,
    pub settings: Arc<SettingsFile>,
}

#[tauri::command]
pub fn get_settings(state: tauri::State<'_, AppState>) -> Settings {
    state.settings.get()
}

#[tauri::command]
pub fn set_settings(state: tauri::State<'_, AppState>, settings: Settings) -> Result<Settings, String> {
    state.settings.set(settings)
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
}

#[tauri::command]
pub fn store_info(state: tauri::State<'_, AppState>) -> StoreInfo {
    let exe = std::env::current_exe().map(|path| path.to_string_lossy().into_owned()).unwrap_or_default();
    StoreInfo { path: state.store_path.to_string_lossy().into_owned(), version: env!("CARGO_PKG_VERSION"), exe }
}

/// Writes every project, or one with `project_id`, to `path` as an export file.
#[tauri::command]
pub fn export_to_file(
    state: tauri::State<'_, AppState>,
    path: String,
    project_id: Option<String>,
) -> Result<(), String> {
    let json = match project_id {
        Some(id) => state.store.export_project_json(id),
        None => state.store.export_json(),
    }
    .map_err(|error| error.to_string())?;
    std::fs::write(&path, json).map_err(|error| format!("Couldn't write {path}: {error}"))
}

#[tauri::command]
pub fn import_from_file(state: tauri::State<'_, AppState>, path: String, mode: ImportMode) -> Reply {
    let json = std::fs::read_to_string(&path).map_err(|error| format!("Couldn't read {path}: {error}"))?;
    reply(state.store.import_json(json, mode))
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
