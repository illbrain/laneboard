//! Updates (#6). Laneboard is one portable exe, so it updates itself in place: it asks GitHub for
//! the latest release, downloads `Laneboard.exe` and its `.sha256`, checks the hash, moves the
//! running exe aside (Windows allows renaming a running exe), puts the new one in its place, and
//! starts it. The window never names a URL: Rust only downloads from this repository's releases.
//!
//! The parts that don't need the network (reading the release, comparing versions, checking and
//! swapping the file) are plain functions, tested on any OS through the preview crate. The
//! download is Windows only (WinHTTP, no extra dependency).

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub const LATEST_RELEASE: &str = "https://api.github.com/repos/illbrain/laneboard/releases/latest";
const DOWNLOADS: &str = "https://github.com/illbrain/laneboard/releases/download/";
const PAGES: &str = "https://github.com/illbrain/laneboard/releases/";
pub const EXE: &str = "Laneboard.exe";
const CHECKSUM: &str = "Laneboard.exe.sha256";
/// The exe is about 5 MB; anything far bigger is not it.
pub const MAX_DOWNLOAD: usize = 64 * 1024 * 1024;
/// At most one automatic check a day.
pub const CHECK_EVERY_SECONDS: u64 = 24 * 60 * 60;

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    #[serde(default)]
    body: Option<String>,
    html_url: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    assets: Vec<Asset>,
}

#[derive(Deserialize)]
struct Asset {
    name: String,
    browser_download_url: String,
}

/// A newer release. The window sees the version, the notes, and whether it can install; the
/// download addresses stay in Rust.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Update {
    pub version: String,
    pub notes: String,
    pub page: String,
    /// False when the release has no exe and checksum to install from, or the exe's folder
    /// can't be written to: the window then offers the release page instead.
    pub can_install: bool,
    #[serde(skip)]
    pub exe_url: Option<String>,
    #[serde(skip)]
    pub checksum_url: Option<String>,
}

fn version(text: &str) -> Option<semver::Version> {
    semver::Version::parse(text.trim().trim_start_matches('v')).ok()
}

/// The update `json` (GitHub's latest release) offers over `current`, if it's newer.
pub fn newer_release(json: &str, current: &str) -> Result<Option<Update>, String> {
    let release: Release = serde_json::from_str(json).map_err(|error| format!("GitHub sent no release: {error}"))?;
    let (Some(offered), Some(current)) = (version(&release.tag_name), version(current)) else {
        return Ok(None);
    };
    if release.draft || release.prerelease || offered <= current {
        return Ok(None);
    }
    let asset = |name: &str| {
        release
            .assets
            .iter()
            .find(|asset| asset.name == name && asset.browser_download_url.starts_with(DOWNLOADS))
            .map(|asset| asset.browser_download_url.clone())
    };
    let (exe_url, checksum_url) = (asset(EXE), asset(CHECKSUM));
    let page = if release.html_url.starts_with(PAGES) { release.html_url } else { format!("{PAGES}latest") };
    Ok(Some(Update {
        version: offered.to_string(),
        notes: release.body.unwrap_or_default(),
        page,
        can_install: exe_url.is_some() && checksum_url.is_some(),
        exe_url,
        checksum_url,
    }))
}

/// The hash in a `.sha256` file: 64 hex digits, optionally followed by the file name.
pub fn parse_checksum(text: &str) -> Result<String, String> {
    let hash = text.split_whitespace().next().unwrap_or_default().to_ascii_lowercase();
    if hash.len() == 64 && hash.chars().all(|c| c.is_ascii_hexdigit()) {
        Ok(hash)
    } else {
        Err("The release's checksum file is unreadable.".into())
    }
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|byte| format!("{byte:02x}")).collect()
}

fn beside(exe: &Path, suffix: &str) -> PathBuf {
    let mut name = exe.file_name().unwrap_or_default().to_os_string();
    name.push(suffix);
    exe.with_file_name(name)
}

/// Whether Laneboard can replace files in `folder` (not, say, in Program Files).
pub fn can_write(folder: &Path) -> bool {
    let probe = folder.join(".laneboard-update-check");
    let written = std::fs::write(&probe, b"").is_ok();
    let _ = std::fs::remove_file(&probe);
    written
}

/// Puts `bytes` in place of `exe` if their SHA-256 is `expected`. The running exe becomes
/// `<exe>.old` (removed at the next start); if anything fails, `exe` is as it was.
pub fn replace(exe: &Path, bytes: &[u8], expected: &str) -> Result<(), String> {
    if sha256_hex(bytes) != expected {
        return Err("The download doesn't match the release's checksum, so it wasn't installed.".into());
    }
    let new = beside(exe, ".new");
    let old = beside(exe, ".old");
    std::fs::write(&new, bytes).map_err(|error| format!("Couldn't save the update: {error}"))?;
    let _ = std::fs::remove_file(&old);
    if let Err(error) = std::fs::rename(exe, &old) {
        let _ = std::fs::remove_file(&new);
        return Err(format!("Couldn't move the running Laneboard aside: {error}"));
    }
    if let Err(error) = std::fs::rename(&new, exe) {
        let _ = std::fs::rename(&old, exe);
        let _ = std::fs::remove_file(&new);
        return Err(format!("Couldn't put the update in place: {error}"));
    }
    Ok(())
}

/// Removes what an update left: the old exe (once it has quit) and an unfinished download.
pub fn clean_up(exe: &Path) {
    let _ = std::fs::remove_file(beside(exe, ".new"));
    let old = beside(exe, ".old");
    // The old exe may still be closing: try for a few seconds.
    for _ in 0..20 {
        if !old.exists() || std::fs::remove_file(&old).is_ok() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
    }
}

#[cfg(windows)]
pub use http::get;

#[cfg(windows)]
mod http {
    use windows_sys::Win32::Networking::WinHttp::{
        WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_FLAG_SECURE, WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_STATUS_CODE,
        WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest, WinHttpQueryDataAvailable,
        WinHttpQueryHeaders, WinHttpReadData, WinHttpReceiveResponse, WinHttpSendRequest, WinHttpSetTimeouts,
    };

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    struct Handle(*mut core::ffi::c_void);
    impl Drop for Handle {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe { WinHttpCloseHandle(self.0) };
            }
        }
    }

    fn check(handle: *mut core::ffi::c_void, what: &str) -> Result<Handle, String> {
        if handle.is_null() {
            Err(format!("{what} failed (error {}).", std::io::Error::last_os_error()))
        } else {
            Ok(Handle(handle))
        }
    }

    /// GETs an https `url` (following redirects) with a plain user agent: no identifiers.
    pub fn get(url: &str, accept: &str) -> Result<Vec<u8>, String> {
        let rest = url.strip_prefix("https://").ok_or("Only https downloads.")?;
        let (host, path) =
            rest.split_once('/').map_or((rest, "/".to_string()), |(host, path)| (host, format!("/{path}")));
        let agent = wide(concat!("Laneboard/", env!("CARGO_PKG_VERSION")));
        let session = check(
            unsafe {
                WinHttpOpen(agent.as_ptr(), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, std::ptr::null(), std::ptr::null(), 0)
            },
            "Starting the download",
        )?;
        unsafe { WinHttpSetTimeouts(session.0, 10_000, 10_000, 30_000, 60_000) };
        let connection =
            check(unsafe { WinHttpConnect(session.0, wide(host).as_ptr(), 443, 0) }, "Connecting to GitHub")?;
        let request = check(
            unsafe {
                WinHttpOpenRequest(
                    connection.0,
                    wide("GET").as_ptr(),
                    wide(&path).as_ptr(),
                    std::ptr::null(),
                    std::ptr::null(),
                    std::ptr::null(),
                    WINHTTP_FLAG_SECURE,
                )
            },
            "Asking GitHub",
        )?;
        let headers = wide(&format!("Accept: {accept}\r\n"));
        let sent = unsafe {
            WinHttpSendRequest(request.0, headers.as_ptr(), u32::MAX, std::ptr::null(), 0, 0, 0) != 0
                && WinHttpReceiveResponse(request.0, std::ptr::null_mut()) != 0
        };
        if !sent {
            return Err(format!("Couldn't reach GitHub ({}).", std::io::Error::last_os_error()));
        }
        let mut status = 0u32;
        let mut size = 4u32;
        unsafe {
            WinHttpQueryHeaders(
                request.0,
                WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                std::ptr::null(),
                (&mut status as *mut u32).cast(),
                &mut size,
                std::ptr::null_mut(),
            )
        };
        if status != 200 {
            return Err(format!("GitHub answered {status}."));
        }
        let mut body = Vec::new();
        loop {
            let mut available = 0u32;
            if unsafe { WinHttpQueryDataAvailable(request.0, &mut available) } == 0 {
                return Err(format!("The download broke off ({}).", std::io::Error::last_os_error()));
            }
            if available == 0 {
                return Ok(body);
            }
            let start = body.len();
            if start + available as usize > super::MAX_DOWNLOAD {
                return Err("The download is too big.".into());
            }
            body.resize(start + available as usize, 0);
            let mut read = 0u32;
            if unsafe { WinHttpReadData(request.0, body[start..].as_mut_ptr().cast(), available, &mut read) } == 0 {
                return Err(format!("The download broke off ({}).", std::io::Error::last_os_error()));
            }
            body.truncate(start + read as usize);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn release(tag: &str, assets: &[&str]) -> String {
        let assets: Vec<_> = assets
            .iter()
            .map(|name| serde_json::json!({ "name": name, "browser_download_url": format!("{DOWNLOADS}{tag}/{name}") }))
            .collect();
        serde_json::json!({ "tag_name": tag, "body": "- Faster", "html_url": format!("{PAGES}tag/{tag}"), "assets": assets })
            .to_string()
    }

    #[test]
    fn only_newer_releases_are_offered() {
        let update = newer_release(&release("v0.3.0", &[EXE, CHECKSUM]), "0.2.0").unwrap().unwrap();
        assert_eq!(update.version, "0.3.0");
        assert!(update.can_install);
        assert_eq!(update.exe_url.as_deref(), Some(&*format!("{DOWNLOADS}v0.3.0/{EXE}")));
        assert_eq!(newer_release(&release("v0.2.0", &[EXE, CHECKSUM]), "0.2.0").unwrap(), None);
        assert_eq!(newer_release(&release("v0.1.9", &[EXE, CHECKSUM]), "0.2.0").unwrap(), None);
        assert_eq!(newer_release(&release("v0.10.0", &[]), "0.9.0").unwrap().map(|u| u.version), Some("0.10.0".into()));
        // A pre-release of the running version counts as older than its release.
        assert!(newer_release(&release("v0.2.0", &[]), "0.2.0-beta.1").unwrap().is_some());
        assert!(newer_release("{}", "0.2.0").is_err());
    }

    #[test]
    fn a_release_without_both_files_or_from_elsewhere_isnt_installed() {
        assert!(!newer_release(&release("v1.0.0", &[EXE]), "0.2.0").unwrap().unwrap().can_install);
        let elsewhere = release("v1.0.0", &[EXE, CHECKSUM]).replace("illbrain/laneboard", "someone/else");
        let update = newer_release(&elsewhere, "0.2.0").unwrap().unwrap();
        assert!(!update.can_install && update.exe_url.is_none());
        assert_eq!(update.page, format!("{PAGES}latest"));
    }

    #[test]
    fn checksums_are_read_like_sha256sum_writes_them() {
        let hash = sha256_hex(b"abc");
        assert_eq!(hash, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert_eq!(parse_checksum(&format!("{} *Laneboard.exe\n", hash.to_uppercase())).unwrap(), hash);
        assert!(parse_checksum("nope").is_err());
    }

    #[test]
    fn replacing_checks_the_hash_and_keeps_the_old_exe_aside() {
        let dir = std::env::temp_dir().join(format!("laneboard-update-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join(EXE);
        std::fs::write(&exe, b"old").unwrap();
        assert!(can_write(&dir));

        assert!(replace(&exe, b"new", &sha256_hex(b"other")).is_err());
        assert_eq!(std::fs::read(&exe).unwrap(), b"old");
        assert!(!beside(&exe, ".new").exists());

        replace(&exe, b"new", &sha256_hex(b"new")).unwrap();
        assert_eq!(std::fs::read(&exe).unwrap(), b"new");
        assert_eq!(std::fs::read(beside(&exe, ".old")).unwrap(), b"old");
        clean_up(&exe);
        assert!(!beside(&exe, ".old").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
