//! Windows 11's materials behind the window (#5, #25): Mica (the desktop's colors, faintly, like
//! Explorer and Settings; dims when the window loses focus), Mica Alt, or Acrylic (a see-through
//! blur). Windows 10 has none of them here, so there the window stays opaque and the page paints
//! its usual solid themed background.

use tauri::utils::config::WindowEffectsConfig;
use tauri::window::{Effect, EffectsBuilder};

use crate::settings::Backdrop;

/// The first Windows 11 build (21H2). Mica there and in later builds; `apply_mica` picks the
/// right call for each.
const FIRST_MICA_BUILD: u32 = 22000;

/// Whether this Windows can show Mica. The window is made transparent only then, so on
/// Windows 10 it can never end up see-through.
pub fn supported() -> bool {
    windows_build().is_some_and(|build| build >= FIRST_MICA_BUILD)
}

pub fn effects(backdrop: Backdrop) -> Option<WindowEffectsConfig> {
    let effect = match backdrop {
        Backdrop::None => return None,
        Backdrop::Mica => Effect::Mica,
        Backdrop::Tabbed => Effect::Tabbed,
        Backdrop::Acrylic => Effect::Acrylic,
    };
    Some(EffectsBuilder::new().effect(effect).build())
}

/// Puts `backdrop` behind a window made transparent at start; does nothing where it isn't
/// supported.
pub fn apply(window: &tauri::WebviewWindow, backdrop: Backdrop) {
    if supported() {
        // Clear first: Windows keeps the old material when switching straight to another.
        let _ = window.set_effects(None);
        if let Some(effects) = effects(backdrop) {
            let _ = window.set_effects(effects);
        }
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
