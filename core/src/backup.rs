//! Backups of the store: whole copies of the database in a `Backups` folder beside it.
//!
//! - one a day (`Laneboard 2026-12-06.sqlite`), made when the app starts and while it runs;
//! - one before every import, every restore, and every schema upgrade, and one whenever asked
//!   (`Laneboard 2026-12-06 214501 before import.sqlite`, `… 214501 manual.sqlite`).
//!
//! Copies are made with `VACUUM INTO`, so a write in progress can't leave a broken copy, and are
//! written under a temporary name first. Old ones are removed: the last 7 daily backups stay, plus
//! the newest daily backup of each of the 6 months before them (the current month counts), plus
//! the last 10 of the others. Files
//! that don't look like backups are never touched.

use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{Connection, OpenFlags};
use serde::Serialize;

use crate::error::CoreError;

const PREFIX: &str = "Laneboard ";
const EXTENSION: &str = ".sqlite";
const DAILY_KEPT: usize = 7;
const MONTHLY_KEPT: usize = 6;
const OTHERS_KEPT: usize = 10;

/// Why a backup was made, from its file name.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum BackupKind {
    Daily,
    Manual,
    BeforeImport,
    BeforeRestore,
    BeforeUpgrade,
}

impl BackupKind {
    fn suffix(self) -> &'static str {
        match self {
            Self::Daily => "",
            Self::Manual => "manual",
            Self::BeforeImport => "before import",
            Self::BeforeRestore => "before restore",
            Self::BeforeUpgrade => "before upgrade",
        }
    }

    fn from_suffix(suffix: &str) -> Option<Self> {
        [Self::Daily, Self::Manual, Self::BeforeImport, Self::BeforeRestore, Self::BeforeUpgrade]
            .into_iter()
            .find(|kind| kind.suffix() == suffix)
    }
}

/// One backup file, as the window lists it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Backup {
    /// The file name, which also names the backup to restore.
    pub name: String,
    /// Local date, `YYYY-MM-DD`.
    pub date: String,
    /// Local time, `HH:MM`, except for daily backups.
    pub time: Option<String>,
    pub kind: BackupKind,
    pub size: u64,
}

/// A backup's name taken apart: date, `HHMMSS` time (not for daily ones), and kind.
fn parse(name: &str) -> Option<(String, Option<String>, BackupKind)> {
    let stem = name.strip_prefix(PREFIX)?.strip_suffix(EXTENSION)?;
    let (date, rest) = (stem.get(..10)?, stem.get(10..)?);
    let valid_date = date.len() == 10
        && date.chars().enumerate().all(|(i, c)| if i == 4 || i == 7 { c == '-' } else { c.is_ascii_digit() });
    if !valid_date {
        return None;
    }
    if rest.is_empty() {
        return Some((date.to_string(), None, BackupKind::Daily));
    }
    let rest = rest.strip_prefix(' ')?;
    let (time, suffix) = rest.split_once(' ')?;
    if time.len() != 6 || !time.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let kind = BackupKind::from_suffix(suffix).filter(|kind| *kind != BackupKind::Daily)?;
    Some((date.to_string(), Some(time.to_string()), kind))
}

/// The backups in `folder`, newest first.
pub(crate) fn list(folder: &Path) -> Result<Vec<Backup>, CoreError> {
    let Ok(entries) = fs::read_dir(folder) else {
        return Ok(Vec::new());
    };
    let mut backups = Vec::new();
    for entry in entries {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let Some((date, time, kind)) = parse(&name) else { continue };
        let size = entry.metadata().map(|meta| meta.len()).unwrap_or(0);
        let time = time.map(|t| format!("{}:{}", &t[..2], &t[2..4]));
        backups.push((sort_key(&name), Backup { name, date, time, kind, size }));
    }
    backups.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(backups.into_iter().map(|(_, backup)| backup).collect())
}

/// Orders backups by when they were made: a daily backup counts as the start of its day.
fn sort_key(name: &str) -> String {
    match parse(name) {
        Some((date, time, _)) => format!("{date} {}", time.unwrap_or_else(|| "000000".into())),
        None => String::new(),
    }
}

/// The file names in `names` that rotation removes. Unknown names are never in the result.
pub(crate) fn to_remove(names: &[String]) -> Vec<String> {
    let mut daily: Vec<&String> = Vec::new();
    let mut others: Vec<&String> = Vec::new();
    for name in names {
        match parse(name) {
            Some((_, _, BackupKind::Daily)) => daily.push(name),
            Some(_) => others.push(name),
            None => {}
        }
    }
    daily.sort_by_key(|name| std::cmp::Reverse(sort_key(name)));
    others.sort_by_key(|name| std::cmp::Reverse(sort_key(name)));

    let mut remove = Vec::new();
    let mut months_kept: Vec<String> = Vec::new();
    for (index, name) in daily.iter().enumerate() {
        if index < DAILY_KEPT {
            continue;
        }
        let month = name[PREFIX.len()..PREFIX.len() + 7].to_string();
        if !months_kept.contains(&month) && months_kept.len() < MONTHLY_KEPT {
            months_kept.push(month);
        } else {
            remove.push((*name).clone());
        }
    }
    remove.extend(others.into_iter().skip(OTHERS_KEPT).cloned());
    remove
}

/// Local date and time from SQLite, which follows the system's time zone: (`YYYY-MM-DD`, `HHMMSS`).
fn local_now(conn: &Connection) -> Result<(String, String), CoreError> {
    Ok(conn.query_row("SELECT date('now', 'localtime'), strftime('%H%M%S', 'now', 'localtime')", [], |row| {
        Ok((row.get(0)?, row.get(1)?))
    })?)
}

/// Copies the database behind `conn` into `folder` as a backup of `kind`, then removes old ones.
/// A daily backup is skipped (returns `None`) when today's already exists.
pub(crate) fn make(conn: &Connection, folder: &Path, kind: BackupKind) -> Result<Option<Backup>, CoreError> {
    let (date, time) = local_now(conn)?;
    let name = match kind {
        BackupKind::Daily => format!("{PREFIX}{date}{EXTENSION}"),
        _ => format!("{PREFIX}{date} {time} {}{EXTENSION}", kind.suffix()),
    };
    let target = folder.join(&name);
    if target.exists() {
        if kind == BackupKind::Daily {
            return Ok(None);
        }
        // Two in the same second: the first one already holds this state.
        return Ok(list(folder)?.into_iter().find(|backup| backup.name == name));
    }
    fs::create_dir_all(folder)?;
    let partial = folder.join(format!("{name}.partial"));
    let _ = fs::remove_file(&partial);
    conn.execute("VACUUM INTO ?1", [partial.to_string_lossy()])?;
    fs::rename(&partial, &target)?;
    rotate(folder)?;
    Ok(list(folder)?.into_iter().find(|backup| backup.name == name))
}

fn rotate(folder: &Path) -> Result<(), CoreError> {
    let names: Vec<String> = fs::read_dir(folder)?
        .filter_map(|entry| entry.ok().map(|entry| entry.file_name().to_string_lossy().into_owned()))
        .collect();
    for name in to_remove(&names) {
        fs::remove_file(folder.join(name))?;
    }
    Ok(())
}

/// The backup file called `name` in `folder`, if it is one: only names `list` gives are accepted,
/// so no other file can be restored from.
pub(crate) fn find(folder: &Path, name: &str) -> Result<PathBuf, CoreError> {
    if parse(name).is_none() || name.contains(['/', '\\']) {
        return Err(CoreError::invalid(format!("'{name}' is not a backup.")));
    }
    let path = folder.join(name);
    if !path.is_file() {
        return Err(CoreError::not_found(name));
    }
    Ok(path)
}

/// Opens a backup read-only and checks it is whole and not from a newer Laneboard.
pub(crate) fn open_checked(path: &Path, newest_schema: usize) -> Result<Connection, CoreError> {
    let source = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let check: String = source.query_row("PRAGMA quick_check", [], |row| row.get(0))?;
    if check != "ok" {
        return Err(CoreError::invalid(format!("This backup is damaged ({check}).")));
    }
    let schema: i64 = source.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    if usize::try_from(schema).map_or(true, |schema| schema > newest_schema) {
        return Err(CoreError::invalid("This backup was made by a newer Laneboard."));
    }
    // Laneboard makes no triggers or views; one in a backup would run inside the restored store.
    let extras: i64 =
        source
            .query_row("SELECT count(*) FROM sqlite_master WHERE type IN ('trigger', 'view')", [], |row| row.get(0))?;
    if extras > 0 {
        return Err(CoreError::invalid("This file holds more than a Laneboard backup does, so it isn't restored."));
    }
    Ok(source)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(list: &[&str]) -> Vec<String> {
        list.iter().map(|name| name.to_string()).collect()
    }

    #[test]
    fn names_parse_into_date_time_and_kind() {
        assert_eq!(parse("Laneboard 2026-12-06.sqlite"), Some(("2026-12-06".into(), None, BackupKind::Daily)));
        assert_eq!(
            parse("Laneboard 2026-12-06 214501 before import.sqlite"),
            Some(("2026-12-06".into(), Some("214501".into()), BackupKind::BeforeImport))
        );
        for other in [
            "Laneboard.sqlite",
            "Laneboard 2026-12-06.sqlite-wal",
            "Laneboard 2026-12-06 2145 manual.sqlite",
            "Laneboard 2026-12-06 214501 whatever.sqlite",
            "Laneboard 2026-12-06 214501.sqlite",
            "notes.txt",
        ] {
            assert_eq!(parse(other), None, "{other}");
        }
    }

    #[test]
    fn rotation_keeps_a_week_then_one_a_month_for_half_a_year() {
        let mut all: Vec<String> = Vec::new();
        // Every day from January to the middle of December.
        for month in 1..=12 {
            for day in 1..=28 {
                if month == 12 && day > 15 {
                    break;
                }
                all.push(format!("Laneboard 2026-{month:02}-{day:02}.sqlite"));
            }
        }
        all.push("notes.txt".into());
        let removed = to_remove(&all);
        let kept: Vec<&String> = all.iter().filter(|name| !removed.contains(name)).collect();
        assert_eq!(
            kept,
            [
                "Laneboard 2026-07-28.sqlite",
                "Laneboard 2026-08-28.sqlite",
                "Laneboard 2026-09-28.sqlite",
                "Laneboard 2026-10-28.sqlite",
                "Laneboard 2026-11-28.sqlite",
                "Laneboard 2026-12-08.sqlite",
                "Laneboard 2026-12-09.sqlite",
                "Laneboard 2026-12-10.sqlite",
                "Laneboard 2026-12-11.sqlite",
                "Laneboard 2026-12-12.sqlite",
                "Laneboard 2026-12-13.sqlite",
                "Laneboard 2026-12-14.sqlite",
                "Laneboard 2026-12-15.sqlite",
                "notes.txt",
            ]
        );
    }

    #[test]
    fn rotation_keeps_the_last_ten_others_apart_from_daily_ones() {
        let mut all = names(&["Laneboard 2026-12-01.sqlite"]);
        for minute in 0..15 {
            all.push(format!("Laneboard 2026-12-06 10{minute:02}00 before import.sqlite"));
        }
        let removed = to_remove(&all);
        assert_eq!(removed.len(), 5);
        assert!(removed.iter().all(|name| name < &"Laneboard 2026-12-06 100500".to_string()));
        assert!(!removed.contains(&"Laneboard 2026-12-01.sqlite".to_string()));
    }

    #[test]
    fn only_backups_in_the_folder_can_be_restored() {
        let folder = std::env::temp_dir().join(format!("laneboard-find-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("Laneboard 2026-12-06.sqlite"), "").unwrap();
        assert!(find(&folder, "Laneboard 2026-12-06.sqlite").is_ok());
        assert!(find(&folder, "Laneboard 2026-12-07.sqlite").is_err());
        assert!(find(&folder, "../Laneboard 2026-12-06.sqlite").is_err());
        assert!(find(&folder, "Laneboard.sqlite").is_err());
        fs::remove_dir_all(&folder).unwrap();
    }
}
