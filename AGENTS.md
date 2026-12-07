# Working with Laneboard tasks

Laneboard is a local project manager. You can read and change its work items with the `laneboard`
command, or with its MCP server (`laneboard mcp`). On Windows the command is the app itself,
`Laneboard.exe`: with its folder on the PATH (Settings › Agents › "Use laneboard in terminals"),
`laneboard` finds it. Both use the same rules as the app, every change shows in the app within a
second, and each edit is kept in the task's History.

## Names

- Projects have a key: `WEB`. Use it wherever a project is asked for (the name works too).
- Tasks have an id: `WEB-12` (project key, dash, number). Ids never change.
- Status is a lane. Use the lane name ("In Progress", "Review") or a status word:
  `backlog`, `todo`, `doing`, `done`. A project may have several lanes of one status.
- Labels and modules are named per project. Unknown names are refused with the list of real ones;
  run `laneboard projects` to see them. Agents can't create labels or modules.
- Priority: `none`, `low`, `medium`, `high`, `urgent`. Type: `task`, `bug`, `feature`, `improvement`.
- Due dates are `YYYY-MM-DD`.

## Command

Every command prints JSON. Errors go to stderr with exit code 1 and say what to fix.

```
laneboard projects                                  projects, keys, lanes, labels, modules
laneboard tasks WEB [--status doing] [--label Bug] [--module Launch] [--all] [--archived]
                                                    open work items in board order (--all adds done,
                                                    --archived lists the archived ones instead)
laneboard show WEB-12                               one item with notes and change history
laneboard search "header bug" [--limit 20]          search every project
laneboard add WEB "Title" [--notes …] [--status todo] [--priority high] [--type bug]
              [--due 2026-12-01] [--label Bug] [--label Design] [--module Launch] [--top]
laneboard edit WEB-12 [--title …] [--notes …] [--append-notes …] [--status doing]
              [--priority …] [--type …] [--due 2026-12-01 | --no-due]
              [--label …]… [--add-label …] [--remove-label …] [--module … | --no-module]
laneboard move WEB-12 "In Progress"                 same as edit --status
laneboard done WEB-12                               move to the Done lane
laneboard archive WEB-12                            hide it from the board; kept, with its history
laneboard restore WEB-12                            bring an archived item back to its lane
laneboard delete WEB-12 --yes                       delete for good (no undo); prefer archive
laneboard mcp                                       run as an MCP server on stdin and stdout
```

Notes are Markdown (headings, lists, `- [ ]` checklists, quotes, code, bold, italic, links); the app shows them formatted.

`--label` repeats; on `edit` it replaces all labels, while `--add-label` and `--remove-label`
change some. `--append-notes` adds a paragraph to the notes; prefer it to rewriting `--notes`.

## MCP

Add it to Claude Code with `claude mcp add laneboard -- C:\path\to\Laneboard.exe mcp`. Tools: `list_projects`,
`list_tasks`, `get_task`, `search_tasks`, `create_task`, `update_task`, `archive_task`,
`restore_task`. They take the same fields as the command, in snake_case (`append_notes`,
`add_labels`, `include_done`, `archived`). There is no delete tool: archive instead, which the user
can undo in the app.

## Good habits

- Read before you write: `show` the task, or `tasks` the lane, so you don't duplicate work.
- Keep titles short and put detail in notes. Add what you did with `append_notes`.
- Move a task to `doing` when you start it and to `done` when it's finished.
- The data is the user's own. To get rid of a duplicate or dropped item, archive it; delete only
  when the user asks.

## Where the data is

`%APPDATA%\Laneboard\Laneboard.sqlite` (`~/.local/share/Laneboard/` on Linux). Pass
`--store <path>` or set `LANEBOARD_STORE` to use another file, for example a copy in a temporary
folder for trying things out.

<!-- The app's built-in guide (`laneboard help`, the MCP server's instructions) ends above this line. -->

# Working on Laneboard's code

For agents and people changing Laneboard itself. A small project manager for one person on
Windows: a Rust core, a Tauri window, local SQLite data, no accounts and no server. It started as a
fork of the macOS app [igorsyrbu/openboard](https://github.com/igorsyrbu/openboard); the core and
the data format are shared with it, so files exported on a Mac import here and back.

## Layout

- `core/` Rust crate `laneboard-core`: models, rules, SQLite (`rusqlite`, bundled), JSON export and import. All logic and validation live here.
  - `src/store.rs` `ProjectStore`, everything the window can do; task edits record a `TaskChange` each (the task's history). `src/db.rs` schema migrations and queries. `src/transfer.rs` export and import. `src/search.rs` the Ctrl+K search: every word must match somewhere (title, notes, id, labels, module, cycle, project), ranked, any script.
  - `src/agent.rs` what agents use: tools (`list_projects`, `list_tasks`, `get_task`, `search_tasks`, `create_task`, `update_task`, `archive_task`, `restore_task`, plus `delete_task` for the command only: agents archive instead) that take names people see (`WEB-12`, lane names, label names), the MCP handler, and the command-line parser. `src/cli.rs` runs a command line and picks the data file (`default_store_path`). `src/bin/laneboard.rs` is the command for `cargo run` and tests. The first part of this file (above the marker line) is the guide built into the binary (`laneboard help`, MCP `instructions`), so keep it in step with the tools.
  - `src/backup.rs` backups in `Backups` beside the store (`VACUUM INTO`, written under a temporary name): daily (the app makes one at start and checks hourly), and before every import, restore, and schema upgrade, plus by hand. Rotation keeps 7 daily, the newest daily of each of 6 months before them, and 10 others; files that don't parse as backup names are never touched. Restoring copies a backup into the open connection with SQLite's backup API (after `quick_check` and a schema check), then migrates it. `ProjectStore` exposes `backups`, `back_up_now`, `back_up_daily`, `restore_backup`.
  - `src/previous.rs` the app's old names (OpenBoard, before that OpenAgile): their data folders are copied over on first start, and export files from then still load. The export `format` stays `"openboard"` (`transfer.rs`), so files move between Laneboard and OpenBoard for Mac.
- `desktop/src-tauri/` the app, crate `laneboard-desktop`, built as `Laneboard.exe`. `main.rs` opens the window, or runs `cli::run` when started with arguments (`Laneboard.exe mcp`; a window program, so it attaches to the console it was typed in), shows a dialog when WebView2 is missing, and polls `PRAGMA data_version` once a second to tell the window when another connection (the command, an agent) wrote. `dispatch.rs` maps store method names to `ProjectStore` calls; `settings.rs` the settings Rust needs (daily backups on or off, update check, window material) in `settings.json` beside the store; the window's own preferences (theme, accent, density, board and sidebar options) stay in its local storage (`P` in `app.js`). Settings are the user's, not the data's: exports don't carry them. `update.rs` the update check and in-place update: GitHub's latest release, semver compare, download over WinHTTP only from this repo's release assets (the window never passes a URL), SHA-256 check against `Laneboard.exe.sha256` (published by `release.yml`), then the running exe becomes `Laneboard.exe.old` (deleted at the next start) and the new one takes its place. `backdrop.rs` Windows 11's material behind the window (Mica, Mica Alt, Acrylic, or none; the project's theme tint is halved over it) (on Windows 11 only, where the window is made transparent at start; Windows 10 keeps an opaque window and the page's solid background). `user_path.rs` puts the exe's folder on the user PATH or takes it off (`HKCU\Environment`, only that entry, type kept, then `WM_SETTINGCHANGE`). `commands.rs` holds the Tauri commands (`store`, `store_info`, export and import through Rust's own file dialogs, opening links from notes).
- `desktop/ui/` the window: plain HTML, CSS, and JS, no build step, no framework. `app.js` holds state (`S`), the pages (board and list, overview, modules, labels, archived, project settings, all projects, and Settings with Ctrl+,), the task panel, dialogs, the Ctrl+K palette, menus, shortcuts, and board dragging; `notes-editor.js` is the notes editor (live preview: the cursor's lines show Markdown, the rest shows formatted, checkboxes tick with a click), built on CodeMirror; `markdown.js` formats release notes for the update notice; `emoji.js` is the emoji picker's list (hand-picked, grouped, with English words to search by; no network). Every change goes through `api(method, args)` to the store, then the page shows what came back; errors show as a toast.
- `desktop/ui/vendor/codemirror.js` is CodeMirror in one file, with its licenses beside it. Never edit it by hand: `desktop/vendor/codemirror/` (`npm ci && npm run build`) builds both from `package-lock.json`, and CI's `codemirror` job rebuilds them and fails on any difference. Dependabot updates the packages.
- `desktop/preview/` serves `desktop/ui/` to an ordinary browser, with `dispatch.rs` and the real core behind a stand-in for Tauri, so the window can be checked on any OS. `check.mjs` (Playwright) clicks through the everyday actions, checks each through the command, and takes light and dark shots.
- `samples/sample-data.json` is an export file with test data (5 projects, cycles, modules, labels). Rust tests and `check.mjs` import it, so keep it in step with the export format.
- Lanes: every project has one Backlog lane plus board lanes typed To Do, In Progress, or Done. A task's status is always its lane's type; Rust keeps them in sync.

## The window

- Sidebar and page sit on one background tinted by the project's theme (up to three colors, intensity; the sidebar can stay light or dark); the page is a rounded card; the selected work item opens in the task panel on the right with Details and History. Title and notes save after a 2 s pause, on Return (title), and on leaving the field; everything else saves at once. The store folds title and notes edits within a minute into one History entry.
- A reload while typing in the panel leaves its fields alone (`renderPanel`), so an agent's write never eats what the user is typing.
- Board dragging is HTML5 drag and drop (`dragDropEnabled: false` in `tauri.conf.json`, or WebView2 takes the drops for files); near the board's edges it scrolls.
- Windows 11 look: Segoe UI Variable, 4 to 10 px radii, accent from the project color, light and dark from the system. Project icons are emoji; SF Symbol names in data from the Mac app show as matching emoji (`SYMBOL_EMOJI`).
- Every action is reachable from the keyboard: shortcuts in the `keydown` handler, the rest as commands in the Ctrl+K palette (`COMMANDS`). Avoid shortcuts that text fields use (Ctrl+B and Ctrl+I format notes).

## Build and check

- Rust tests: `cd core && cargo test`. Every rule gets a test here first. Rust is formatted with `cargo fmt` (`rustfmt.toml` in each crate) and has no clippy warnings (`cargo clippy --all-targets -- -D warnings`); CI checks both.
- The app on Windows (MSVC toolchain): `cd desktop/src-tauri && cargo build --release` gives `target/release/Laneboard.exe`, about 5 MB, WebView2's loader linked in. On Linux, `cargo build --target x86_64-pc-windows-gnu` (MinGW) checks it compiles; that build needs `WebView2Loader.dll` beside it, so ship the MSVC one. CI (`.github/workflows/windows.yml`) tests the core on Windows, lints and builds the app, runs it as the command, and keeps the exe as an artifact. A `v*` tag publishes a release with it (`release.yml`).
- After every UI change: run the preview (`cd desktop/preview && cargo run -- /tmp/ob-check.sqlite`) and `node check.mjs /tmp/ob-check.sqlite`; every line must be OK, then look at the light and dark shots in `/tmp/Laneboard-desktop-shots/`.
- The README's screenshots (`docs/screenshot-*.png`) come from `desktop/preview/screenshot.mjs` against an empty preview store; redo them when the board or the task panel changes visibly.
- Tests, previews, and checks use a store in a temporary folder. Never touch the real store in `%APPDATA%\Laneboard\`.
- A change is done when `cargo test` passes, clippy and fmt are clean, `check.mjs` passes, and you looked at the shots.

## Rules

- Code signing (SignPath, `CODE_SIGNING.md`): only the exe that `release.yml` builds from a tag gets signed, and only after a person approves it in SignPath. Anything that sends data off the PC must be listed in CODE_SIGNING.md's Privacy section and be possible to turn off.
- Work as CONTRIBUTING.md's "How we work" says: a branch per issue, a pull request that closes it, merge only with green CI. Never push to `main`, and never tag or publish a release unless the user asks for it.

- New fields get a migration appended to `MIGRATIONS` in `db.rs` with a default value, so existing data keeps loading. Bump the export `VERSION` in `transfer.rs` when the file shape changes, and keep importing older versions.
- Keep it lean: one person's projects, no members, no accounts, no server, no analytics. Add a dependency only when the platform can't do it (CodeMirror is one: a text editor that handles undo, paste, and IME input well).
- The window never writes data itself: every change is a store call, so the rules stay in Rust and the command and agents get the same behavior.
- Security: the window gets no file access. Tauri commands never take a path from JavaScript (Rust opens the file dialogs), the capabilities stay at `core:default` plus the theme, and the CSP allows no inline or remote script. Anything from data that reaches HTML goes through `e()` (ids too); imports accept only plain ids (`valid_id`), restores refuse triggers and views. `SECURITY.md` says how to report a vulnerability; `security.yml` runs `cargo audit` and CodeQL.
