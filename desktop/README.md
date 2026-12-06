# OpenBoard for Windows

The Rust core (`../core`) with a [Tauri](https://tauri.app) window. One portable file,
`OpenBoard.exe`, no installer: start it and it runs.

- **Data:** `%APPDATA%\OpenBoard\OpenBoard.sqlite`, or the file in `OPENBOARD_STORE`.
- **Needs:** Microsoft Edge WebView2. It comes with Windows 11 and arrives through Windows Update
  on Windows 10. If it is missing, the app says so and offers the download page.
- **Agents:** with arguments the app is the `openboard` command:
  `OpenBoard.exe tasks WEB`, `OpenBoard.exe mcp`. For Claude Code:
  `claude mcp add openboard -- C:\path\to\OpenBoard.exe mcp`. Typed in a console, the prompt can
  come back before the output, because the app is a window program; agents and pipes aren't
  affected.

## Layout

- `src-tauri/` the app. `main.rs` starts the window, or the command when given arguments, and
  watches the store so changes from agents show within a second. `dispatch.rs` maps store method
  names to `ProjectStore` (the window calls `store` with a method and its arguments as JSON, in the
  core's own field names). `commands.rs` holds the Tauri commands: `store`, export, import, links.
- `ui/` the window: plain HTML, CSS, and JS with no build step. `app.js` holds state, pages,
  dialogs, menus, shortcuts, and board dragging; `markdown.js` formats notes.
- `preview/` serves `ui/` to an ordinary browser with the real core behind it, so the window can be
  checked on any OS. `check.mjs` clicks through the everyday actions and takes light and dark shots.

## Build

On Windows, with Rust (MSVC toolchain):

```
cd desktop\src-tauri
cargo build --release
```

That gives `target\release\OpenBoard.exe` (about 5 MB). The MSVC build links WebView2's loader
statically, so nothing has to sit beside it. CI builds it on every push (`.github/workflows/windows.yml`),
and releases attach it.

On Linux, `cargo build --release --target x86_64-pc-windows-gnu` (with MinGW) checks that it
compiles. That build needs `WebView2Loader.dll` beside the exe, so ship the MSVC one.

An installer is optional: `cargo install tauri-cli` and `cargo tauri build` writes an NSIS setup.

## Check the window

```
cd desktop/preview
cargo run -- /tmp/ob-check.sqlite &
npm i playwright
node check.mjs /tmp/ob-check.sqlite
```

Look at the shots in `/tmp/OpenBoard-desktop-shots/`, light and dark. Never point the preview at
your real store.

## Shortcuts

Ctrl+K search and commands · Ctrl+N new work item · Ctrl+Shift+N new project · Ctrl+P all projects ·
Ctrl+1–9 and Ctrl+Alt+←/→ switch projects · Ctrl+\ hide the sidebar · Ctrl+Shift+L Kanban or List ·
Ctrl+Enter done · Ctrl+] / Ctrl+[ next or previous lane · F2 rename · Ctrl+Shift+A archive ·
arrow keys move the selection · Esc closes · in notes, Ctrl+B and Ctrl+I.
