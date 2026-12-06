<p align="center">
  <img src="desktop/src-tauri/icons/icon.png" alt="" width="96" height="96">
</p>

<h1 align="center">OpenBoard for Windows</h1>

<p align="center"><b>Plan. Organize. Execute.</b><br>
A small project manager for one person, on your PC, with room for your AI agents.</p>

<p align="center">
  <a href="https://github.com/illbrain/openboard/releases/latest/download/OpenBoard.exe">Download OpenBoard.exe</a> ·
  <a href="#build-from-source">Build from source</a>
</p>

No accounts, no cloud, no installer. One portable file of about 5 MB; your data stays in one file
on your PC, and you can export it as JSON whenever you like.

A Windows version of [OpenBoard for Mac](https://github.com/igorsyrbu/openboard) by igorsyrbu:
the same Rust core and data format, with a new window built on [Tauri](https://tauri.app). Files
exported on a Mac import here, and back.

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
  Windows or stay light or dark.
- **Notes in Markdown:** headings, lists, checklists you tick in place, quotes, code, links.
- **Ctrl+K** searches every project and runs any command.
- **Export and import** as JSON, one project or all.
- **Built for AI agents.** `OpenBoard.exe` is also a command and an MCP server, so Claude Code and
  other agents can read and change your work items, with every change in the task's history.
  The window shows their changes within a second.

## Install

Download `OpenBoard.exe` and start it. That's all: put it wherever you like, on a USB stick too.

It needs Microsoft Edge WebView2, which comes with Windows 11 and arrives with Windows Update on
Windows 10. If it is missing, OpenBoard says so and offers the download page.

Your data is in `%APPDATA%\OpenBoard\OpenBoard.sqlite`. Set `OPENBOARD_STORE` to use another file.

## Agents

Started with arguments, `OpenBoard.exe` is the `openboard` command (it prints JSON):

```
OpenBoard.exe projects
OpenBoard.exe tasks WEB --status doing
OpenBoard.exe add WEB "Fix the header" --priority high --label Bug
OpenBoard.exe mcp
```

Put its folder on your PATH and `openboard tasks WEB` works too. To give Claude Code the MCP
server:

```
claude mcp add openboard -- C:\path\to\OpenBoard.exe mcp
```

Agents archive instead of deleting, so you can undo anything they do. The full guide is
`OpenBoard.exe help`, or the first part of [AGENTS.md](AGENTS.md).

## Build from source

With [Rust](https://rustup.rs) (MSVC toolchain) on Windows:

```
cd desktop\src-tauri
cargo build --release
```

The app is `desktop\src-tauri\target\release\OpenBoard.exe`. Tests: `cd core && cargo test`.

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

## License

[MIT](LICENSE). Based on OpenBoard by igorsyrbu.
