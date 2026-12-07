//! Windows 11's Mica material behind the window (#5): the desktop's colors show faintly through
//! the sidebar and around the page, like in Explorer and Settings, and dim when the window loses
//! focus. Windows 10 has no Mica, so there the window stays opaque and the page paints its usual
//! solid themed background.

use tauri::utils::config::WindowEffectsConfig;
use tauri::window::{Effect, EffectsBuilder};

/// The first Windows 11 build (21H2). Mica there and in later builds; `apply_mica` picks the
/// right call for each.
const FIRST_MICA_BUILD: u32 = 22000;

/// Whether this Windows can show Mica. The window is made transparent only then, so on
/// Windows 10 it can never end up see-through.
pub fn supported() -> bool {
    windows_build().is_some_and(|build| build >= FIRST_MICA_BUILD)
}

pub fn mica() -> WindowEffectsConfig {
    EffectsBuilder::new().effect(Effect::Mica).build()
}

/// Turns Mica on or off for a window made transparent at start; does nothing where it isn't
/// supported.
pub fn apply(window: &tauri::WebviewWindow, on: bool) {
    if supported() {
        let _ = window.set_effects(on.then(mica));
    }
}

/// `CurrentBuildNumber` from the registry, which (unlike `GetVersionEx`) doesn't depend on the
/// exe's manifest.
#[cfg(windows)]
fn windows_build() -> Option<u32> {
    use windows_sys::Win32::Foundation::ERROR_SUCCESS;
    use windows_sys::Win32::System::Registry::{HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RegGetValueW};

    let wide = |text: &str| text.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let (key, name) = (wide(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion"), wide("CurrentBuildNumber"));
    let mut buffer = [0u16; 16];
    let mut size = std::mem::size_of_val(&buffer) as u32;
    let status = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            key.as_ptr(),
            name.as_ptr(),
            RRF_RT_REG_SZ,
            std::ptr::null_mut(),
            buffer.as_mut_ptr().cast(),
            &mut size,
        )
    };
    if status != ERROR_SUCCESS {
        return None;
    }
    let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    String::from_utf16_lossy(&buffer[..end]).trim().parse().ok()
}

#[cfg(not(windows))]
fn windows_build() -> Option<u32> {
    None
}
