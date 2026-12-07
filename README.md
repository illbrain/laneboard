<p align="center">
  <img src="desktop/src-tauri/icons/icon.png" alt="" width="96" height="96">
</p>

<h1 align="center">Laneboard for Windows</h1>

<p align="center"><b>Plan. Organize. Execute.</b><br>
A small project manager for one person, on your PC, with room for your AI agents.</p>

<p align="center">
  <a href="https://github.com/illbrain/laneboard/releases/latest">Download</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="#code-signing">Code signing</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
    <img src="docs/screenshot-light.png" alt="Laneboard: a project's board in Kanban with Backlog, To Do, In Progress, and Done, its modules and labels in the sidebar, and a work item open in the task panel with a checklist in its notes." width="900">
  </picture>
</p>

No accounts, no cloud, no installer. One portable file of about 5 MB; your data stays in one file
on your PC, and you can export it as JSON whenever you like.

A Windows version of [OpenBoard for Mac](https://github.com/igorsyrbu/openboard) by igorsyrbu:
the same Rust core and data format, with a new window built on [Tauri](https://tauri.app). Files
exported on a Mac import here, and back.

Laneboard was called OpenBoard for Windows until 0.1.0. Its data moves over by itself the first
time Laneboard starts; the old folder stays as it was.

## Features

- **Kanban or List.** Backlog as the first column, your own lanes after it. Drag a card to move
  it; Ctrl+] and Ctrl+[ move it a lane, Ctrl+Enter marks it done.
- **Work items** with ids like `WEB-12`, four types, five priorities, colored labels, due dates,
  modules, and notes. Rename one in place with F2.
- **Task panel** beside the board with Details and **History**: every change to a work item,
  what it was and what it became, with the time.
- **Projects as spaces.** The sidebar shows one project at a time: Overview, Work items, Modules,
  Labels, then pins and folding sections. Switch with Ctrl+1–9 or Ctrl+Alt+← and →.
- **Themes.** Each project tints the window with up to three colors; the sidebar can follow
  Windows or stay light or dark. On Windows 11 it all sits on Mica, like Explorer and Settings;
  Settings › Appearance switches to Mica Alt, Acrylic, or none.
- **Notes in Markdown, formatted as you type:** the line you're on shows its Markdown, the rest
  shows formatted. Headings, lists, checklists you tick in place, quotes, code, links, and a
  small bar to make them without typing the Markdown.
- **Ctrl+K** searches every project and runs any command.
- **Export and import** as JSON, one project or all.
- **Automatic backups** every day and before every import, restore, and upgrade: the last week,
  then one a month for half a year. Restore any of them from All projects (Ctrl+P).
- **Built for AI agents.** `Laneboard.exe` is also a command and an MCP server, so Claude Code and
  other agents can read and change your work items, with every change in the task's history.
  The window shows their changes within a second.

## Install

Download `Laneboard.exe` from the [latest release](https://github.com/illbrain/laneboard/releases/latest) and start it. That's all: put it wherever you like, on a USB stick too.

It needs Microsoft Edge WebView2, which comes with Windows 11 and arrives with Windows Update on
Windows 10. If it is missing, Laneboard says so and offers the download page.

Your data is in `%APPDATA%\Laneboard\Laneboard.sqlite`, its backups in
`%APPDATA%\Laneboard\Backups`. Set `LANEBOARD_STORE` to use another file.

**Updates:** once a day at start, Laneboard asks GitHub for its latest version (nothing else is
sent; turn it off in Settings › General). When there's a new one, *Update and restart* downloads
it, checks it against the release's SHA-256, and replaces the exe where it is. Your data stays,
and is backed up before a new version changes its format.

**Not signed yet:** `Laneboard.exe` has no code signature for now (see
[Code signing](#code-signing)), so Windows may stop it the first time:

- *Windows protected your PC* (SmartScreen): click **More info**, then **Run anyway**. Or before
  starting it, right-click the file › **Properties**, tick **Unblock**, and click **OK**.
- *Smart App Control* blocks apps it doesn't know that have no signature, and it has no exceptions
  for single apps. While it is on, Laneboard can't start; you can turn it off in Windows Security ›
  App & browser control.

Updates through *Update and restart* don't ask again.

## Agents

Started with arguments, `Laneboard.exe` is the `laneboard` command (it prints JSON):

```
Laneboard.exe projects
Laneboard.exe tasks WEB --status doing
Laneboard.exe add WEB "Fix the header" --priority high --label Bug
Laneboard.exe mcp
```

Turn on **Settings › Agents › Use laneboard in terminals** (it adds the app's folder to your
own PATH, no admin rights) and `laneboard tasks WEB` works in any new terminal. To give Claude Code the MCP
server:

```
claude mcp add laneboard -- C:\path\to\Laneboard.exe mcp
```

Agents archive instead of deleting, so you can undo anything they do. The full guide is
`Laneboard.exe help`, or the first part of [AGENTS.md](AGENTS.md).

## Build from source

With [Rust](https://rustup.rs) (MSVC toolchain) on Windows:

```
cd desktop\src-tauri
cargo build --release
```

The app is `desktop\src-tauri\target\release\Laneboard.exe`. Tests: `cd core && cargo test`.

The code: `core/` is the Rust core with all rules and the data, `desktop/src-tauri/` the app,
`desktop/ui/` the window in plain HTML, CSS, and JS. [AGENTS.md](AGENTS.md) maps it all, for
people and agents alike.

## Shortcuts

| | |
| --- | --- |
| Ctrl+K | Search and commands |
| Ctrl+N / Ctrl+Shift+N | New work item / new project |
| Ctrl+P | All projects |
| Ctrl+1–9, Ctrl+Alt+← → | Switch projects |
| Ctrl+\ | Hide the sidebar |
| Ctrl+Shift+L | Kanban or List |
| Ctrl+Enter | Done |
| Ctrl+] / Ctrl+[ | Next or previous lane |
| F2 | Rename |
| Ctrl+Shift+A | Archive |
| Arrow keys | Move the selection |
| Ctrl+B / Ctrl+I | Bold / italic in notes |
| Ctrl+Shift+8 / Ctrl+Shift+9 | List / checklist in notes |

## Code signing

Releases aren't signed yet. Free signing for open source through
[SignPath Foundation](https://signpath.org/) is meant for projects that are already widely used,
so Laneboard will apply again later ([#7](https://github.com/illbrain/laneboard/issues/7)); the
release workflow is ready for it. Until then, each release lists the SHA-256 of `Laneboard.exe`
(`Laneboard.exe.sha256`), and the app checks every update against it.

Who builds, reviews, and will approve what gets signed, and what Laneboard sends over the network
(only the update check, which you can turn off): [CODE_SIGNING.md](CODE_SIGNING.md).

## License

[MIT](LICENSE). Based on OpenBoard by igorsyrbu. The notes editor is
[CodeMirror](https://codemirror.net/) (MIT; licenses in `desktop/ui/vendor/codemirror.LICENSES.txt`).
