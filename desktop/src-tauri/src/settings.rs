//! The settings the Rust side needs, in `settings.json` beside the store. Everything else the
//! Settings page holds (looks, the board, the sidebar) is the window's own, in its local storage.
//! Settings are the user's, not the data's: exports don't carry them. Kept apart from Tauri, like
//! `dispatch.rs`, so the preview can serve them too.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// Make a backup every day (backups before imports, restores, and upgrades always happen).
    pub automatic_backups: bool,
    /// Ask GitHub for a newer release when the app starts (#6).
    pub check_for_updates: bool,
    /// The material behind the window on Windows 11 (#5, #25); Windows 10 ignores it.
    pub backdrop: Backdrop,
    /// The folder Laneboard put on the user PATH, to find its entry again if the exe moves. Only
    /// `set_terminal_command` changes it.
    pub terminal_folder: Option<String>,
    /// When Laneboard last asked GitHub for a release (seconds since 1970), so it asks at most
    /// once a day; and the version the user chose to skip. Rust keeps both.
    pub last_update_check: Option<u64>,
    pub skipped_version: Option<String>,
}

/// Windows 11's window materials. Mica tints with the desktop's colors and dims when the window
/// loses focus; Mica Alt (`tabbed`) tints more strongly; Acrylic is a see-through blur.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Backdrop {
    None,
    Tabbed,
    Acrylic,
    // The default, and what an unknown value (from a later version) reads as.
    #[serde(other)]
    Mica,
}

impl Settings {
    /// `self` as the window sent it, with what only Rust changes taken from `current`.
    pub fn keeping_rust_fields(self, current: Settings) -> Settings {
        Settings {
            terminal_folder: current.terminal_folder,
            last_update_check: current.last_update_check,
            skipped_version: current.skipped_version,
            ..self
        }
    }
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            automatic_backups: true,
            check_for_updates: true,
            backdrop: Backdrop::Mica,
            terminal_folder: None,
            last_update_check: None,
            skipped_version: None,
        }
    }
}

pub struct SettingsFile {
    path: PathBuf,
    current: Mutex<Settings>,
}

impl SettingsFile {
    /// Reads `settings.json` in `folder`; a missing or unreadable file gives the defaults.
    pub fn load(folder: &Path) -> Self {
        let path = folder.join("settings.json");
        let current =
            std::fs::read_to_string(&path).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default();
        Self { path, current: Mutex::new(current) }
    }

    pub fn get(&self) -> Settings {
        self.current.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).clone()
    }

    /// Saves `settings`, writing a temporary file first so a crash can't leave half a file.
    pub fn set(&self, settings: Settings) -> Result<Settings, String> {
        let text = serde_json::to_string_pretty(&settings).map_err(|error| error.to_string())?;
        if let Some(folder) = self.path.parent() {
            std::fs::create_dir_all(folder).map_err(|error| error.to_string())?;
        }
        let partial = self.path.with_extension("json.partial");
        std::fs::write(&partial, text).map_err(|error| format!("Couldn't save the settings: {error}"))?;
        std::fs::rename(&partial, &self.path).map_err(|error| format!("Couldn't save the settings: {error}"))?;
        *self.current.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = settings.clone();
        Ok(settings)
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn unknown_backdrop_reads_as_mica() {
        let settings: Settings = serde_json::from_str(r#"{"backdrop":"glass","check_for_updates":false}"#).unwrap();
        assert_eq!(settings.backdrop, Backdrop::Mica);
        assert!(!settings.check_for_updates);
        let settings: Settings = serde_json::from_str(r#"{"backdrop":"tabbed"}"#).unwrap();
        assert_eq!(settings.backdrop, Backdrop::Tabbed);
    }

    use super::*;

    #[test]
    fn settings_round_trip_and_fill_in_defaults() {
        let folder = std::env::temp_dir().join(format!("laneboard-settings-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        assert_eq!(SettingsFile::load(&folder).get(), Settings::default());

        let file = SettingsFile::load(&folder);
        file.set(Settings { automatic_backups: false, ..Settings::default() }).unwrap();
        assert!(!SettingsFile::load(&folder).get().automatic_backups);

        // A file from an older version, without newer keys, keeps the defaults for those.
        std::fs::write(folder.join("settings.json"), r#"{ "automatic_backups": false }"#).unwrap();
        let loaded = SettingsFile::load(&folder).get();
        assert!(!loaded.automatic_backups && loaded.check_for_updates);
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
