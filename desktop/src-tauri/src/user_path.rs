//! "Use `laneboard` in terminals": puts the exe's folder on the user's PATH (`HKCU\Environment`,
//! no admin rights), or takes it off. Only that one entry changes: turning it on and off again
//! leaves the PATH exactly as it was. The system PATH is never touched.
//!
//! The string work is plain functions, tested on any OS (through the preview crate); the registry
//! part is Windows only.

/// How Windows compares PATH entries: case aside, and with or without a trailing backslash.
fn same_folder(entry: &str, folder: &str) -> bool {
    let clean = |text: &str| text.trim().trim_end_matches(['\\', '/']).to_lowercase();
    !folder.trim().is_empty() && clean(entry) == clean(folder)
}

/// Whether `folder` is one of the entries of `path`.
pub fn contains(path: &str, folder: &str) -> bool {
    path.split(';').any(|entry| same_folder(entry, folder))
}

/// `path` with `folder` added at the end, unless it's there already. Always joined with its own
/// `;`, so `without` gives back exactly the old value, a trailing `;` included.
pub fn with(path: &str, folder: &str) -> String {
    if contains(path, folder) {
        path.to_string()
    } else if path.is_empty() {
        folder.to_string()
    } else {
        format!("{path};{folder}")
    }
}

/// `path` without any entry for `folder`; every other entry stays as it was.
pub fn without(path: &str, folder: &str) -> String {
    path.split(';').filter(|entry| !same_folder(entry, folder)).collect::<Vec<_>>().join(";")
}

#[cfg(windows)]
pub use registry::{read, write};

#[cfg(windows)]
mod registry {
    use windows_sys::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS};
    use windows_sys::Win32::System::Registry::{
        HKEY, HKEY_CURRENT_USER, KEY_QUERY_VALUE, KEY_SET_VALUE, REG_EXPAND_SZ, REG_SZ, REG_VALUE_TYPE, RegCloseKey,
        RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        HWND_BROADCAST, SMTO_ABORTIFHUNG, SendMessageTimeoutW, WM_SETTINGCHANGE,
    };

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    struct Key(HKEY);
    impl Drop for Key {
        fn drop(&mut self) {
            unsafe { RegCloseKey(self.0) };
        }
    }

    fn open(access: u32) -> Result<Key, String> {
        let mut key: HKEY = std::ptr::null_mut();
        let status = unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, wide("Environment").as_ptr(), 0, access, &mut key) };
        if status != ERROR_SUCCESS {
            return Err(format!("Couldn't open the user environment (error {status})."));
        }
        Ok(Key(key))
    }

    /// The user PATH as stored, `%VARIABLES%` unexpanded, and its type (REG_EXPAND_SZ when unset).
    pub fn read() -> Result<(String, REG_VALUE_TYPE), String> {
        let key = open(KEY_QUERY_VALUE)?;
        let name = wide("Path");
        let (mut kind, mut size) = (0, 0u32);
        let status = unsafe {
            RegQueryValueExW(key.0, name.as_ptr(), std::ptr::null(), &mut kind, std::ptr::null_mut(), &mut size)
        };
        if status == ERROR_FILE_NOT_FOUND {
            return Ok((String::new(), REG_EXPAND_SZ));
        }
        if status != ERROR_SUCCESS {
            return Err(format!("Couldn't read the user PATH (error {status})."));
        }
        if kind != REG_SZ && kind != REG_EXPAND_SZ {
            return Err("The user PATH isn't text; Laneboard leaves it alone.".into());
        }
        let mut buffer = vec![0u16; (size as usize).div_ceil(2)];
        let status = unsafe {
            RegQueryValueExW(key.0, name.as_ptr(), std::ptr::null(), &mut kind, buffer.as_mut_ptr().cast(), &mut size)
        };
        if status != ERROR_SUCCESS {
            return Err(format!("Couldn't read the user PATH (error {status})."));
        }
        let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
        Ok((String::from_utf16_lossy(&buffer[..end]), kind))
    }

    /// Stores the user PATH with its old type, then tells running programs (Explorer, so new
    /// terminals) that the environment changed.
    pub fn write(path: &str, kind: REG_VALUE_TYPE) -> Result<(), String> {
        let key = open(KEY_SET_VALUE)?;
        let value = wide(path);
        let bytes = u32::try_from(value.len() * 2).map_err(|_| "The PATH is too long.")?;
        let status = unsafe { RegSetValueExW(key.0, wide("Path").as_ptr(), 0, kind, value.as_ptr().cast(), bytes) };
        if status != ERROR_SUCCESS {
            return Err(format!("Couldn't change the user PATH (error {status})."));
        }
        let environment = wide("Environment");
        unsafe {
            SendMessageTimeoutW(
                HWND_BROADCAST,
                WM_SETTINGCHANGE,
                0,
                environment.as_ptr() as isize,
                SMTO_ABORTIFHUNG,
                2000,
                std::ptr::null_mut(),
            )
        };
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FOLDER: &str = r"C:\Tools\Laneboard";

    #[test]
    fn on_and_off_again_gives_back_the_same_path() {
        for path in ["", r"C:\bin", r"C:\bin;%USERPROFILE%\go\bin", r"C:\bin;", r";C:\bin;;D:\x"] {
            let on = with(path, FOLDER);
            assert!(contains(&on, FOLDER), "{path:?}");
            assert_eq!(without(&on, FOLDER), path, "{path:?}");
        }
    }

    #[test]
    fn no_duplicates_and_any_spelling_counts() {
        let path = r"C:\bin;c:\tools\laneboard\;D:\x";
        assert!(contains(path, FOLDER));
        assert_eq!(with(path, FOLDER), path);
        assert_eq!(without(path, FOLDER), r"C:\bin;D:\x");
        assert!(!contains(r"C:\Tools\Laneboard2", FOLDER));
        assert!(!contains("C:\\bin;", ""));
    }
}
