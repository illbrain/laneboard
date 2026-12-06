//! Laneboard was called OpenBoard before, and OpenAgile before that. What people kept under those
//! names comes along: the data folder (copied once, the first time Laneboard starts without data of
//! its own) and export files (still imported). These are the only places the old names are
//! spelled, on purpose, apart from the export format itself (see `transfer.rs`).

use std::fs;
use std::io;
use std::path::Path;

/// The app's previous names, newest first: their data folders and database files were named after them.
pub const NAMES: [&str; 2] = ["OpenBoard", "OpenAgile"];
/// The `format` field of export files written under the name OpenAgile.
pub const EXPORT_FORMAT: &str = "openagile";

/// When there is no store at `store_path` yet, copies the newest previous data folder beside
/// `store_path`'s folder (`…\AppData\Roaming\OpenBoard`) into the new one, renaming the database
/// files (`OpenBoard.sqlite`, `-wal`, `-shm`) to the new store's name. Backups and anything else in
/// the folder are copied as they are. The old folder is left untouched. Returns whether it copied.
pub fn adopt_data(store_path: &Path) -> io::Result<bool> {
    let (Some(folder), Some(store_name)) = (store_path.parent(), store_path.file_name()) else {
        return Ok(false);
    };
    let Some(parent) = folder.parent() else {
        return Ok(false);
    };
    if store_path.exists() {
        return Ok(false);
    }
    for name in NAMES {
        let old_folder = parent.join(name);
        let old_store = format!("{name}.sqlite");
        // Never copy a folder into itself.
        if old_folder == folder || !old_folder.join(&old_store).is_file() {
            continue;
        }
        fs::create_dir_all(folder)?;
        copy_folder(&old_folder, folder, &old_store, &store_name.to_string_lossy())?;
        return Ok(true);
    }
    Ok(false)
}

fn copy_folder(from: &Path, to: &Path, old_store: &str, new_store: &str) -> io::Result<()> {
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        // The database and its -wal and -shm files take the new store's name.
        let target = match name.strip_prefix(old_store) {
            Some(suffix) => to.join(format!("{new_store}{suffix}")),
            None => to.join(&name),
        };
        if entry.file_type()?.is_dir() {
            fs::create_dir_all(&target)?;
            copy_folder(&entry.path(), &target, old_store, new_store)?;
        } else if !target.exists() {
            fs::copy(entry.path(), &target)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(label: &str) -> std::path::PathBuf {
        let root = std::env::temp_dir().join(format!("laneboard-{label}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        root
    }

    #[test]
    fn copies_the_previous_data_folder_once_and_leaves_it_in_place() {
        let root = temp_root("previous");
        let old = root.join("OpenBoard");
        fs::create_dir_all(old.join("Backups")).unwrap();
        fs::write(old.join("OpenBoard.sqlite"), "db").unwrap();
        fs::write(old.join("OpenBoard.sqlite-wal"), "wal").unwrap();
        fs::write(old.join("Backups").join("2026-12-01.json"), "{}").unwrap();

        let store = root.join("Laneboard").join("Laneboard.sqlite");
        assert!(adopt_data(&store).unwrap());
        assert_eq!(fs::read_to_string(&store).unwrap(), "db");
        assert_eq!(fs::read_to_string(root.join("Laneboard").join("Laneboard.sqlite-wal")).unwrap(), "wal");
        assert!(root.join("Laneboard").join("Backups").join("2026-12-01.json").is_file());
        assert!(old.join("OpenBoard.sqlite").is_file(), "the old folder stays");

        // Once there is a store, nothing is copied again.
        fs::write(old.join("OpenBoard.sqlite"), "newer").unwrap();
        assert!(!adopt_data(&store).unwrap());
        assert_eq!(fs::read_to_string(&store).unwrap(), "db");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn takes_the_newest_previous_name_and_falls_back_to_older_ones() {
        let root = temp_root("names");
        for name in NAMES {
            fs::create_dir_all(root.join(name)).unwrap();
            fs::write(root.join(name).join(format!("{name}.sqlite")), name).unwrap();
        }
        let store = root.join("Laneboard").join("Laneboard.sqlite");
        assert!(adopt_data(&store).unwrap());
        assert_eq!(fs::read_to_string(&store).unwrap(), "OpenBoard");

        fs::remove_dir_all(root.join("Laneboard")).unwrap();
        fs::remove_dir_all(root.join("OpenBoard")).unwrap();
        assert!(adopt_data(&store).unwrap());
        assert_eq!(fs::read_to_string(&store).unwrap(), "OpenAgile");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn does_nothing_without_previous_data() {
        let root = temp_root("none");
        let store = root.join("Laneboard").join("Laneboard.sqlite");
        assert!(!adopt_data(&store).unwrap());
        assert!(!root.exists());
    }
}
