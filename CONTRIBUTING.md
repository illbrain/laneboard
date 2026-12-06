# Contributing

Thanks for helping. Laneboard is kept small on purpose: one person's projects, on their PC, with
no accounts or servers. Changes that keep it lean are the easiest to take.

## Before you start

- **Bugs:** open an issue with what you did, what you expected, and what happened. A screenshot
  helps for anything you see.
- **Features:** open an issue first, so we can agree it fits before you write it.
- **Small fixes** (typos, wording, a broken link) can go straight to a pull request.

## How we work

Laneboard follows the usual GitHub flow:

1. **Issue first.** Every change starts as an issue: what and why. Labels say the kind (`bug`,
   `enhancement`) and the area (`area: ui`, `area: core`, …); the milestone says which version it
   is meant for.
2. **A branch per issue**, named after it: `backups-2`, `fix-drag-14`. Never work on `main`.
3. **A pull request** that says `Closes #2`. CI runs on it: the core's tests on Linux and Windows,
   lints, and the Windows build, whose `Laneboard.exe` can be downloaded from the run to try.
4. **Merge into `main`** once CI is green (`main` only takes pull requests with green checks).
   Merging doesn't publish anything: `main` collects finished work.
5. **Release per milestone.** When a milestone's issues are done, tag it (`v0.2.0`); the release
   workflow builds and publishes it, with notes from the merged pull requests. To try a version
   first, tag a pre-release (`v0.2.0-beta.1`); it doesn't become the latest release.

Versions follow [Semantic Versioning](https://semver.org): before 1.0, the middle number counts
releases with new features (0.2.0, 0.3.0), the last one fixes (0.2.1).

## Making a change

1. Build it: `cd desktop/src-tauri && cargo build --release` (see [Build from source](README.md#build-from-source)).
2. Rules and data changes go in the Rust core (`core/`), each with a test: `cd core && cargo test`.
3. A new stored field needs a migration appended to `MIGRATIONS` in `core/src/db.rs`, so existing
   data keeps loading.
4. UI changes: run the preview and `desktop/preview/check.mjs`, and look at the light and dark
   shots (see [AGENTS.md](AGENTS.md#build-and-check)).
5. Every new action is reachable from the keyboard: a shortcut, or a command in the Ctrl+K palette.

The second half of `AGENTS.md` (Working on Laneboard's code) is the map of the code and its rules;
it's written for AI agents, and it's just as useful for people.

Tests and previews use a store in a temporary folder; they never touch your real data.

## Pull requests

- One change per pull request, with a sentence on why.
- `cargo test` passes, `cargo clippy` and `cargo fmt --check` are clean.
- The release notes are written from pull request titles, so make yours read well as a line in a
  changelog: "Add due-date reminders", not "fix stuff".

By contributing you agree that your work is released under the [MIT license](LICENSE).
